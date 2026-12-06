import * as Phaser from 'phaser';

import {
	animationPackAsset,
	getActorAnimationAsset,
	getEnemyActorId,
	type ActorAnimationKey
} from '$lib/game/content/assets';
import { enemies, type EnemyCombatDefinition } from '$lib/game/content/enemies';
import type { MapCombatBounds, WorldMapDefinition } from '$lib/game/content/maps';
import { rollBattleEnemyCount, type RecentlyFledEncounter } from '$lib/game/core/battle';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import {
	SnareBattleScene,
	type SnareBattleStartData
} from '$lib/game/phaser/scenes/SnareBattleScene';
import { playEnemyAnimation, setEnemyAnimation, type ActorMarker } from './actors';
import { MAX_FRAME_DELTA_MS } from './constants';
import { PLAYER_RADIUS, clampPointToMapRect, isPointInsideMapRect } from './movement';
import { effectiveStats } from './run-state';

const ATTACK_REACH = 40;
const ENEMY_ATTACK_REACH = 40;
const ENEMY_RADIUS = 10;
const ENEMY_HEALTH_BAR_OFFSET_Y = 34;
/** Window after a fled battle during which that encounter cannot re-trigger. */
const RECENTLY_FLED_GRACE_MS = 4_000;

type EnemyMovementMode = 'idle' | 'chase' | 'return';

type HealthBarMarker = {
	setPosition: (x: number, y: number) => unknown;
	setScale: (x: number, y?: number) => unknown;
	setVisible: (visible: boolean) => unknown;
};

export type EnemyInstance = {
	/** Fixed battle size from the encounter; unset rolls a random pack. */
	count?: number;
	defeated: boolean;
	definition: EnemyCombatDefinition;
	healthBarBg: HealthBarMarker;
	healthBarFill: HealthBarMarker;
	homeX: number;
	homeY: number;
	hp: number;
	id: string;
	marker: ActorMarker;
	maxHp: number;
	movementMode: EnemyMovementMode;
	visualState: ActorAnimationKey;
	x: number;
	y: number;
};

function findCombatBounds(
	map: WorldMapDefinition,
	enemy: EnemyInstance
): MapCombatBounds | undefined {
	return (map.combatBounds ?? []).find((combatBounds) =>
		combatBounds.encounterIds.includes(enemy.id)
	);
}

/**
 * The field's enemies: where they stand, how they chase and leash, the pack the hero
 * just fled, and the moment contact opens the Snare battle. The fight itself is
 * `SnareBattleScene`; nothing here deals damage.
 */
export class FieldEncounters {
	private enemies: EnemyInstance[] = [];
	/** The pack the hero just fled; it stays disengaged until it is cleared (see `isFledPackProtected`). */
	private recentlyFled: RecentlyFledEncounter | null;
	fledPackHasBounds = false;
	/** Progress through entering and leaving the fled pack's acquisition zone. */
	fledPackZone: 'awaiting-entry' | 'inside' | 'exited' = 'awaiting-entry';
	/**
	 * No contact opens a battle before this game time. Game code never sets it; a test raises it
	 * to hold off the contact battle.
	 */
	private playerAttackCooldownUntil = 0;
	private fledGraceRemainingMs: number;

	constructor(
		private readonly scene: WorldScene,
		recentlyFled: RecentlyFledEncounter | null
	) {
		this.recentlyFled = recentlyFled;
		this.fledGraceRemainingMs = recentlyFled ? RECENTLY_FLED_GRACE_MS : 0;
	}

	/** Stands the map's enemies in place, then finds where the hero stands against the pack he fled. */
	setup(map: WorldMapDefinition) {
		const { scene } = this;
		for (const encounter of map.encounters ?? []) {
			const definition = enemies[encounter.enemyId];
			const isCleared =
				scene.run.clearedEncounterIds.has(encounter.id) ||
				scene.run.clearedEncounterIds.has(definition.id);
			const actorId = getEnemyActorId(encounter.enemyId);
			const actorAnimation = getActorAnimationAsset(actorId);
			const marker = scene.add.sprite(
				encounter.x,
				encounter.y,
				animationPackAsset.key,
				actorAnimation.clips.idle.frames[0]
			) as ActorMarker;
			const healthBarBg = scene.add.rectangle(
				encounter.x,
				encounter.y - ENEMY_HEALTH_BAR_OFFSET_Y,
				34,
				4,
				0x0f172a,
				0.92
			) as HealthBarMarker;
			const healthBarFill = scene.add.rectangle(
				encounter.x,
				encounter.y - ENEMY_HEALTH_BAR_OFFSET_Y,
				30,
				2,
				0xff5d8f,
				1
			) as HealthBarMarker;
			const enemy: EnemyInstance = {
				count: encounter.count,
				defeated: isCleared,
				definition,
				healthBarBg,
				healthBarFill,
				homeX: encounter.x,
				homeY: encounter.y,
				hp: isCleared ? 0 : definition.baseHp,
				id: encounter.id,
				marker,
				maxHp: definition.baseHp,
				movementMode: 'idle',
				visualState: 'idle',
				x: encounter.x,
				y: encounter.y
			};

			marker.setDisplaySize(actorAnimation.displaySize.width, actorAnimation.displaySize.height);
			marker.x = encounter.x;
			marker.y = encounter.y;
			this.enemies.push(enemy);
			this.updateEnemyHealthBar(enemy);

			if (isCleared) {
				marker.setVisible(false);
				healthBarBg.setVisible(false);
				healthBarFill.setVisible(false);
			} else {
				playEnemyAnimation(enemy, 'idle');
			}
		}

		const fledEnemy = this.enemies.find((enemy) => enemy.id === this.recentlyFled?.encounterId);
		const fledBounds = fledEnemy && findCombatBounds(map, fledEnemy);
		this.fledPackHasBounds = Boolean(fledBounds);
		if (fledEnemy && fledBounds && scene.player) {
			const { playerWithinLeash, canAcquire } = this.getEnemyAcquisition(
				scene.player,
				fledEnemy,
				fledBounds
			);
			if (playerWithinLeash && canAcquire) this.fledPackZone = 'inside';
		}
	}

	hasLivingEnemies() {
		return this.enemies.some((enemy) => !enemy.defeated);
	}

	/** Runs down the fled pack's grace window; the pack is released once it is spent and the hero has left. */
	updateFledGrace(delta: number) {
		this.fledGraceRemainingMs = Math.max(
			0,
			this.fledGraceRemainingMs - Math.min(Math.max(delta, 0), MAX_FRAME_DELTA_MS)
		);
		if (
			this.fledGraceRemainingMs === 0 &&
			(!this.fledPackHasBounds || this.fledPackZone === 'exited')
		) {
			this.recentlyFled = null;
		}
	}

	/** The nearest enemy the hero has touched, once the battle cooldown has run out. */
	findContactTarget(time: number) {
		const { player } = this.scene;
		if (!player || time < this.playerAttackCooldownUntil) {
			return undefined;
		}

		return this.enemies
			.filter((enemy) => !enemy.defeated && !this.isFledPackProtected(enemy))
			.map((enemy) => ({
				enemy,
				distance: Phaser.Math.Distance.Between(player.x, player.y, enemy.x, enemy.y)
			}))
			.filter(({ distance }) => distance <= PLAYER_RADIUS + ENEMY_RADIUS + ATTACK_REACH)
			.sort((left, right) => left.distance - right.distance)[0]?.enemy;
	}

	/** Hands the fight to `SnareBattleScene`; Grik returns to where he stood when it broke out. */
	startBattle(enemy: EnemyInstance) {
		const { scene } = this;
		if (!scene.player) {
			return;
		}

		const stats = effectiveStats(scene.run);
		// An enemy-home offset can land inside blocking terrain (Mistfen pond, cliff
		// bands), so the save carries the hero's own position.
		const saveState = scene.saves.buildSaveState();

		scene.scene.start(SnareBattleScene.key, {
			payload: {
				saveState,
				sourceMapId: scene.mapId,
				sourceEncounterId: enemy.id,
				sourceEnemyId: enemy.definition.id,
				enemyCount: enemy.definition.boss ? 1 : (enemy.count ?? rollBattleEnemyCount()),
				hero: {
					hp: scene.run.playerProgress.hp,
					...stats
				}
			}
		} satisfies SnareBattleStartData);
	}

	/** Moves every living enemy one frame and opens a battle on the first one that reaches the hero. */
	update(delta: number) {
		const { scene } = this;
		if (!scene.player) {
			return;
		}

		for (const enemy of this.enemies) {
			if (enemy.defeated) {
				continue;
			}

			let chaseDistance = 0;
			const movementTarget = this.resolveEnemyMovementTarget(enemy);

			if (movementTarget) {
				const distanceToTarget = Phaser.Math.Distance.Between(
					movementTarget.x,
					movementTarget.y,
					enemy.x,
					enemy.y
				);

				if (distanceToTarget > 0) {
					const chaseStep =
						enemy.definition.moveSpeed * (Math.min(delta, MAX_FRAME_DELTA_MS) / 1000);
					chaseDistance = Math.min(
						chaseStep,
						enemy.movementMode === 'chase'
							? Math.max(0, distanceToTarget - ENEMY_ATTACK_REACH)
							: distanceToTarget
					);
					const directionX = (movementTarget.x - enemy.x) / distanceToTarget;
					const directionY = (movementTarget.y - enemy.y) / distanceToTarget;
					let nextX = enemy.x + directionX * chaseDistance;
					let nextY = enemy.y + directionY * chaseDistance;
					const combatBounds = findCombatBounds(scene.currentMap(), enemy);

					if (combatBounds) {
						const clamped = clampPointToMapRect(nextX, nextY, combatBounds, ENEMY_RADIUS);
						nextX = clamped.x;
						nextY = clamped.y;
					}

					enemy.x = nextX;
					enemy.y = nextY;
					enemy.marker.x = enemy.x;
					enemy.marker.y = enemy.y;
					this.updateEnemyHealthBar(enemy);
				}
			}
			setEnemyAnimation(enemy, chaseDistance > 0 ? 'walk' : 'idle');

			if (
				chaseDistance > 0 &&
				this.canEnemyAttackPlayer(enemy) &&
				this.isEnemyInBattleRange(enemy)
			) {
				this.startBattle(enemy);
				return;
			}
		}
	}

	private canEnemyAttackPlayer(enemy: EnemyInstance): boolean {
		if (this.isFledPackProtected(enemy)) {
			return false;
		}

		const combatBounds = findCombatBounds(this.scene.currentMap(), enemy);

		if (!combatBounds) {
			return true;
		}

		return enemy.movementMode === 'chase';
	}

	private resolveEnemyMovementTarget(enemy: EnemyInstance): { x: number; y: number } | undefined {
		const { player } = this.scene;
		if (!player) {
			return undefined;
		}

		const combatBounds = findCombatBounds(this.scene.currentMap(), enemy);

		if (!combatBounds) {
			if (this.isFledPackProtected(enemy)) {
				enemy.movementMode = 'idle';
				return undefined;
			}

			enemy.movementMode = 'chase';
			return { x: player.x, y: player.y };
		}

		const { playerWithinLeash, canAcquire } = this.getEnemyAcquisition(player, enemy, combatBounds);
		const canContinueChase = enemy.movementMode === 'chase' && playerWithinLeash;

		// The fled pack only re-engages after the player deliberately leaves its
		// acquisition zone; observe the exit before protection skips the chase.
		if (this.recentlyFled?.encounterId === enemy.id) {
			if (playerWithinLeash && canAcquire && this.fledPackZone !== 'exited') {
				this.fledPackZone = 'inside';
			} else if (!(playerWithinLeash && canAcquire) && this.fledPackZone === 'inside') {
				this.fledPackZone = 'exited';
			}
		}

		if (playerWithinLeash && (canAcquire || canContinueChase) && !this.isFledPackProtected(enemy)) {
			enemy.movementMode = 'chase';
			return { x: player.x, y: player.y };
		}

		if (Phaser.Math.Distance.Between(enemy.x, enemy.y, enemy.homeX, enemy.homeY) > 2) {
			enemy.movementMode = 'return';
			return { x: enemy.homeX, y: enemy.homeY };
		}

		enemy.movementMode = 'idle';
		return undefined;
	}

	private getEnemyAcquisition(
		player: { x: number; y: number },
		enemy: EnemyInstance,
		combatBounds: MapCombatBounds
	) {
		const playerDistanceFromHome = Phaser.Math.Distance.Between(
			player.x,
			player.y,
			enemy.homeX,
			enemy.homeY
		);
		const playerInsideForest = isPointInsideMapRect(
			player.x,
			player.y,
			combatBounds,
			PLAYER_RADIUS
		);
		return {
			playerWithinLeash: playerInsideForest && playerDistanceFromHome <= combatBounds.leashRadius,
			canAcquire:
				Phaser.Math.Distance.Between(player.x, player.y, enemy.x, enemy.y) <=
				combatBounds.aggroRadius
		};
	}

	/**
	 * A pack the player just fled stays disengaged: every pack gets the grace
	 * window, and a bounded pack also stays protected until the player has
	 * left its acquisition zone (`fledPackZone === 'exited'`, observed in
	 * `resolveEnemyMovementTarget`). Packs without bounds have no finite
	 * pocket to observe, so they re-engage once grace expires.
	 */
	private isFledPackProtected(enemy: EnemyInstance): boolean {
		if (!this.recentlyFled || enemy.id !== this.recentlyFled.encounterId) {
			return false;
		}

		if (this.fledGraceRemainingMs > 0) {
			return true;
		}

		return this.fledPackHasBounds && this.fledPackZone !== 'exited';
	}

	private isEnemyInBattleRange(enemy: EnemyInstance): boolean {
		const { player } = this.scene;
		if (!player) {
			return false;
		}

		const distance = Phaser.Math.Distance.Between(player.x, player.y, enemy.x, enemy.y);
		return distance <= PLAYER_RADIUS + ENEMY_RADIUS + ATTACK_REACH;
	}

	private updateEnemyHealthBar(enemy: EnemyInstance) {
		if (enemy.defeated) {
			enemy.healthBarBg.setVisible(false);
			enemy.healthBarFill.setVisible(false);
			return;
		}

		const hpRatio = Math.max(0, enemy.hp / Math.max(enemy.maxHp, 1));
		const x = enemy.x;
		const y = enemy.y - ENEMY_HEALTH_BAR_OFFSET_Y;
		enemy.healthBarBg.setPosition(x, y);
		enemy.healthBarFill.setPosition(x - 15 + (30 * hpRatio) / 2, y);
		enemy.healthBarFill.setScale(hpRatio, 1);
		enemy.healthBarBg.setVisible(true);
		enemy.healthBarFill.setVisible(true);
	}
}
