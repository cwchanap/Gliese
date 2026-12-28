import { describe, expect, it } from 'vitest';

import { heroHouseMap } from '$lib/game/content/maps';
import { homeBedside } from '$lib/game/content/player';
import { grikDoorstep, mainQuestIds, quests } from '$lib/game/content/quests';
import {
	applyQuestEvent,
	buildHudQuestState,
	cloneQuestState,
	createInitialQuestState,
	createMorningQuestState,
	getCurrentObjective,
	getStagedProgress,
	getStoryProgress,
	isStagingLastQuest,
	questEventAdvanced,
	takeNextQuestEffect,
	type QuestEvent,
	type QuestEventResult,
	type QuestState
} from '$lib/game/core/quests';
import { eventsFor, questStateAt } from '$lib/game/core/quests.fixtures';

function apply(state: QuestState, events: QuestEvent[]): QuestEventResult[] {
	const results: QuestEventResult[] = [];
	for (const event of events) {
		const result = applyQuestEvent({ state, event });
		results.push(result);
		state = result.state;
	}
	return results;
}

function completeCurrentObjective(state: QuestState): QuestEventResult[] {
	const objective = getCurrentObjective(state);
	if (!objective) throw new Error('no current objective');
	return apply(state, eventsFor(objective));
}

function drainEffects(state: QuestState): QuestState {
	let next = takeNextQuestEffect(state);
	while (next.effect) next = takeNextQuestEffect(next.state);
	return next.state;
}

describe('the dream hunt', () => {
	it('stays on screen until its closing white-out is taken', () => {
		let state = completeCurrentObjective(questStateAt('follow-the-fog')).at(-1)!.state;
		const dream = { questId: 'prologue-dream-hunt', objectiveId: 'follow-the-fog' };

		// Three scenes, then the move that whites the screen out.
		while (state.pendingEffects.some((effect) => effect.type === 'move-player')) {
			expect(getStagedProgress(state)).toEqual(dream);
			state = takeNextQuestEffect(state).state;
		}

		expect(getStagedProgress(state)).toEqual(getStoryProgress(state));
		expect(getStoryProgress(state).questId).toBe('prologue-proving-morning');
	});

	it('stages nothing for the white-out inside the dream', () => {
		const state = completeCurrentObjective(questStateAt('wake-drogg')).at(-1)!.state;

		expect(getStagedProgress(state)).toEqual(getStoryProgress(state));
	});

	it('opens a new run on the trail with nothing queued', () => {
		const state = createInitialQuestState();

		expect(getStoryProgress(state)).toEqual({
			questId: 'prologue-dream-hunt',
			objectiveId: 'catch-up-with-father'
		});
		expect(state.pendingEffects).toEqual([]);
	});

	it('walks the objectives in order, queueing the wolf, fog and ending presentation', () => {
		let state = createInitialQuestState();
		const steps: { objectiveId: string | null; queued: string[] }[] = [];

		while (getStoryProgress(state).questId === 'prologue-dream-hunt') {
			const { objectiveId } = getStoryProgress(state);
			state = completeCurrentObjective(state).at(-1)!.state;
			steps.push({
				objectiveId,
				queued: state.pendingEffects.map((effect) =>
					effect.type === 'play-scene' ? effect.sceneId : effect.type
				)
			});
			state = drainEffects(state);
		}

		expect(steps).toEqual([
			{ objectiveId: 'catch-up-with-father', queued: [] },
			{ objectiveId: 'read-the-land', queued: [] },
			{ objectiveId: 'learn-the-snare', queued: [] },
			{ objectiveId: 'face-the-wolf', queued: ['prologue.dream-after-wolf'] },
			{ objectiveId: 'rest-on-the-rise', queued: [] },
			{ objectiveId: 'wake-drogg', queued: ['prologue.dream-into-the-fog', 'move-player'] },
			{ objectiveId: 'find-father-and-drogg', queued: [] },
			{
				objectiveId: 'follow-the-fog',
				queued: [
					'prologue.dream-silence',
					'prologue.dream-horn',
					'prologue.dream-charge',
					'move-player',
					'prologue.opening'
				]
			}
		]);
	});

	it('wakes Grik beside his bed through a white fade', () => {
		let state = createInitialQuestState();
		while (getStoryProgress(state).objectiveId !== 'follow-the-fog') {
			state = drainEffects(completeCurrentObjective(state).at(-1)!.state);
		}

		const [result] = completeCurrentObjective(state);

		expect(result!.completedQuestIds).toEqual(['prologue-dream-hunt']);
		expect(result!.state.pendingEffects).toContainEqual({
			type: 'move-player',
			...homeBedside,
			fade: 'white',
			forgetMap: true
		});
	});

	it('completes the wolf objective on any end of that fight, and no other', () => {
		const state = questStateAt('face-the-wolf');

		const other = applyQuestEvent({
			state,
			event: { type: 'face-enemy', encounterId: 'wildwood-wolves', won: true }
		});
		const faced = applyQuestEvent({
			state,
			event: { type: 'face-enemy', encounterId: 'dream-wolf', won: false }
		});

		expect(other.state).toBe(state);
		expect(getStoryProgress(faced.state).objectiveId).toBe('rest-on-the-rise');
	});

	it.each([
		[true, 'prologue.dream-after-wolf-won'],
		[false, 'prologue.dream-after-wolf']
	])('plays the scene for how the wolf fight ended (won: %s)', (won, sceneId) => {
		const faced = applyQuestEvent({
			state: questStateAt('face-the-wolf'),
			event: { type: 'face-enemy', encounterId: 'dream-wolf', won }
		});

		expect(faced.state.pendingEffects).toEqual([{ type: 'play-scene', sceneId }]);
	});

	it('plays the why-alone scene once Mott has sent Grik out', () => {
		const heeded = completeCurrentObjective(questStateAt('heed-mott')).at(-1)!.state;

		expect(getStoryProgress(heeded).objectiveId).toBe('repel-the-soldiers');
		expect(heeded.pendingEffects).toContainEqual({
			type: 'play-scene',
			sceneId: 'prologue.why-alone'
		});
	});

	it('records the dream as done for a run that starts at the morning', () => {
		const state = createMorningQuestState();

		expect(getStoryProgress(state)).toEqual({
			questId: 'prologue-proving-morning',
			objectiveId: 'put-on-hunting-gear'
		});
		expect(state.completedObjectives['prologue-dream-hunt']).toEqual(
			quests['prologue-dream-hunt'].objectives.map((objective) => objective.id)
		);
		expect(state.pendingEffects).toEqual([{ type: 'play-scene', sceneId: 'prologue.opening' }]);
	});

	it('knows that the dream is still on stage only while its white-out is owed', () => {
		const ending = applyQuestEvent({
			state: questStateAt('follow-the-fog'),
			event: { type: 'inspect', discoveryId: 'dream-ending' }
		}).state;

		expect(isStagingLastQuest(ending)).toBe(true);
		// The bedroom's opening scene, and anything else that plays before the gear hooks, is not held.
		expect(isStagingLastQuest(createMorningQuestState())).toBe(false);
		expect(isStagingLastQuest(createInitialQuestState())).toBe(false);
	});
});

describe('quest core', () => {
	it('starts the morning at the gear hooks with the opening scene queued', () => {
		const state = createMorningQuestState();

		expect(getStoryProgress(state)).toEqual({
			questId: 'prologue-proving-morning',
			objectiveId: 'put-on-hunting-gear'
		});
		expect(state.pendingEffects).toEqual([{ type: 'play-scene', sceneId: 'prologue.opening' }]);
	});

	it('takes queued effects in order without mutating the source state', () => {
		const state = createMorningQuestState();
		const next = takeNextQuestEffect(state);

		expect(next.effect).toEqual({ type: 'play-scene', sceneId: 'prologue.opening' });
		expect(next.state.pendingEffects).toEqual([]);
		expect(state.pendingEffects).toHaveLength(1);
		expect(takeNextQuestEffect(next.state)).toEqual({ effect: null, state: next.state });
	});

	it('advances objective by objective and grants objective rewards', () => {
		const inspectionScenes = [
			{ objectiveId: 'put-on-hunting-gear', sceneId: 'prologue.home-gear-hooks' },
			{ objectiveId: 'read-father-desk', sceneId: 'prologue.home-father-desk' },
			{ objectiveId: 'eat-breakfast', sceneId: 'prologue.home-breakfast-table' }
		];
		let state = drainEffects(createMorningQuestState());

		// Each morning inspection: readDiscovery unshifts the discovery's own
		// scene ahead of whatever the completion queues — mirror the world so
		// the step's queue is asserted exactly as the runtime drains it. A
		// missing sceneId wiring or a spurious completion effect fails here.
		for (const { objectiveId, sceneId } of inspectionScenes) {
			expect(getStoryProgress(state).objectiveId).toBe(objectiveId);
			const objective = getCurrentObjective(state);
			const discovery = heroHouseMap.discoveries?.find(
				(candidate) => objective?.kind === 'inspect' && candidate.id === objective.discoveryIds[0]
			);
			expect(discovery?.sceneId).toBe(sceneId);
			state.pendingEffects.unshift({ type: 'play-scene', sceneId });

			const [result] = completeCurrentObjective(state);

			state = result!.state;
			expect(result!.rewards).toEqual([]);
			expect(state.pendingEffects).toEqual([{ type: 'play-scene', sceneId }]);
			state = drainEffects(state);
		}

		// Mott queues no effect; his reward is the amulet.
		const [mottResult] = completeCurrentObjective(state);

		expect(getStoryProgress(mottResult!.state).objectiveId).toBe('talk-to-drogg-door');
		expect(mottResult!.rewards).toEqual([
			{
				questId: 'prologue-proving-morning',
				title: quests['prologue-proving-morning'].title,
				reward: { items: [{ itemId: 'ancestral-amulet', quantity: 1 }] }
			}
		]);
		expect(mottResult!.state.pendingEffects).toEqual([]);
		expect(mottResult!.state.completedObjectives['prologue-proving-morning']).toEqual([
			'put-on-hunting-gear',
			'read-father-desk',
			'eat-breakfast',
			'talk-to-mott'
		]);

		// Closing the door talk stages the doorstep move ahead of the narration
		// and the chapter title card, so Drogg is gone before they play.
		const [doorResult] = completeCurrentObjective(mottResult!.state);

		expect(getStoryProgress(doorResult!.state).objectiveId).toBe('collect-practice-spear');
		expect(doorResult!.state.pendingEffects).toEqual([
			{ type: 'move-player', ...grikDoorstep },
			{ type: 'play-scene', sceneId: 'prologue.morning-narration' },
			{ type: 'show-chapter-title' }
		]);
		state = drainEffects(doorResult!.state);

		// The proving-day errands complete in order to quest completion, none
		// of them queueing presentation of its own.
		const [spearResult] = completeCurrentObjective(state);
		expect(getStoryProgress(spearResult!.state).objectiveId).toBe('collect-herb-pouch');
		expect(spearResult!.state.pendingEffects).toEqual([]);

		const [herbResult] = completeCurrentObjective(spearResult!.state);
		expect(getStoryProgress(herbResult!.state).objectiveId).toBe('report-to-borak');
		expect(herbResult!.state.pendingEffects).toEqual([]);

		const [borakResult] = completeCurrentObjective(herbResult!.state);
		expect(borakResult!.completedQuestIds).toEqual(['prologue-proving-morning']);
		expect(borakResult!.rewards.at(-1)?.reward).toEqual({ coins: 10 });
		expect(getStoryProgress(borakResult!.state)).toEqual({
			questId: 'prologue-trial-tracks',
			objectiveId: 'meet-lirra-forest'
		});
		expect(borakResult!.state.pendingEffects).toEqual([]);
	});

	it('ignores events for anything but the current objective', () => {
		const state = drainEffects(createInitialQuestState());

		for (const event of [
			{ type: 'talk-to-npc', npcId: 'borak' },
			{ type: 'inspect', discoveryId: 'boar-sign-sapling' },
			{ type: 'lose-battle', enemyId: 'sun-crest-captain' }
		] satisfies QuestEvent[]) {
			const result = applyQuestEvent({ state, event });
			expect(result.state).toBe(state);
			expect(result.rewards).toEqual([]);
			expect(result.progressUpdates).toEqual([]);
		}
	});

	it('counts each talk target once and reports partial progress', () => {
		let state = createInitialQuestState();
		while (getStoryProgress(state).objectiveId !== 'share-the-dinner') {
			state = completeCurrentObjective(state).at(-1)!.state;
		}

		const [first, repeat, second] = apply(state, [
			{ type: 'talk-to-npc', npcId: 'tikka-home' },
			{ type: 'talk-to-npc', npcId: 'tikka-home' },
			{ type: 'talk-to-npc', npcId: 'drogg-home' }
		]);

		expect(first!.progressUpdates[0]).toMatchObject({
			objectiveId: 'share-the-dinner',
			previousProgress: 0,
			currentProgress: 1,
			target: 3
		});
		expect(repeat!.progressUpdates).toEqual([]);
		expect(second!.progressUpdates[0]).toMatchObject({ currentProgress: 2, target: 3 });
	});

	it('counts separate battle units in one encounter but not the same unit twice', () => {
		let state = createInitialQuestState();
		while (getStoryProgress(state).objectiveId !== 'repel-the-soldiers') {
			state = completeCurrentObjective(state).at(-1)!.state;
		}
		const soldier = (sourceId: string): QuestEvent => ({
			type: 'defeat-enemy',
			mapId: 'overworld',
			encounterId: 'raid-soldiers-lane',
			enemyId: 'human-soldier',
			sourceId
		});

		const results = apply(state, [soldier('a'), soldier('a'), soldier('b')]);

		expect(results.map((result) => result.progressUpdates[0]?.currentProgress)).toEqual([
			1,
			undefined,
			2
		]);
	});

	it('completes a quest, grants its reward, and starts the next with its opening effects', () => {
		let state = drainEffects(createInitialQuestState());
		while (getStoryProgress(state).objectiveId !== 'report-to-borak') {
			state = completeCurrentObjective(state).at(-1)!.state;
		}

		const [result] = completeCurrentObjective(state);

		expect(result!.completedQuestIds).toEqual(['prologue-proving-morning']);
		expect(result!.rewards.at(-1)?.reward).toEqual({ coins: 10 });
		expect(getStoryProgress(result!.state)).toEqual({
			questId: 'prologue-trial-tracks',
			objectiveId: 'meet-lirra-forest'
		});
	});

	it('plays the whole prologue chain to the end, queueing every effect in story order', () => {
		let state = createInitialQuestState();
		const completed: string[] = [];

		while (getCurrentObjective(state)) {
			for (const result of completeCurrentObjective(state)) {
				completed.push(...result.completedQuestIds);
				state = result.state;
			}
		}

		expect(completed).toEqual([...mainQuestIds]);
		expect(getStoryProgress(state)).toEqual({ questId: 'prologue-escape', objectiveId: null });
		expect(state.pendingEffects).toEqual(
			mainQuestIds.flatMap((questId) => [
				...(quests[questId].onStart ?? []),
				...quests[questId].objectives.flatMap((objective) => objective.onComplete ?? [])
			])
		);
		expect(state.pendingEffects).toContainEqual({ type: 'move-player', ...homeBedside });
	});

	it('queues the end card after the final ridge scenes; completing the quest alone is not the trigger', () => {
		let state = createInitialQuestState();
		while (getStoryProgress(state).objectiveId !== 'climb-to-the-ridge') {
			state = drainEffects(completeCurrentObjective(state).at(-1)!.state);
		}

		const [result] = completeCurrentObjective(state);

		expect(result!.completedQuestIds).toEqual(['prologue-escape']);
		expect(getStoryProgress(result!.state)).toEqual({
			questId: 'prologue-escape',
			objectiveId: null
		});
		// The card fires only from the queued terminal effect, after both scenes.
		expect(result!.state.pendingEffects).toEqual([
			{ type: 'play-scene', sceneId: 'prologue.the-vow' },
			{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
			{ type: 'show-prologue-end' }
		]);
	});

	it('deep-clones state so later events never touch an earlier snapshot', () => {
		const state = createMorningQuestState();
		const clone = cloneQuestState(state);
		clone.pendingEffects.pop();
		clone.entries['prologue-proving-morning']!.countedSourceIds.push('npc:x');

		expect(state.pendingEffects).toHaveLength(1);
		expect(state.entries['prologue-proving-morning']!.countedSourceIds).toEqual([]);
	});

	it('builds HUD state with the active quest and completed quests', () => {
		let state = createMorningQuestState();
		while (getStoryProgress(state).questId !== 'prologue-trial-tracks') {
			state = completeCurrentObjective(state).at(-1)!.state;
		}

		const hud = buildHudQuestState({ state, locale: 'en' });

		expect(hud.main).toMatchObject({
			questId: 'prologue-trial-tracks',
			status: 'active',
			objectiveId: 'meet-lirra-forest',
			progress: { current: 0, target: 1 }
		});
		expect(hud.completed.map((entry) => entry.questId)).toEqual([
			'prologue-dream-hunt',
			'prologue-proving-morning'
		]);
		expect(hud.completed[1]?.progress.current).toBe(hud.completed[1]?.progress.target);
	});

	it('reports the main-quest total so the HUD derives completion from one field', () => {
		const initial = buildHudQuestState({ state: createInitialQuestState(), locale: 'en' });
		expect(initial.total).toBe(mainQuestIds.length);
		expect(initial.completed).toHaveLength(0);

		const finished = buildHudQuestState({ state: questStateAt(null), locale: 'en' });
		expect(finished.total).toBe(mainQuestIds.length);
		expect(finished.main).toBeNull();
		expect(finished.completed).toHaveLength(finished.total);
		expect(finished.completed.map((entry) => entry.questId)).toEqual(mainQuestIds);
	});

	it('localizes quest HUD text for Japanese', () => {
		const hud = buildHudQuestState({ state: createMorningQuestState(), locale: 'ja' });

		expect(hud.main).toMatchObject({
			title: '試練の朝',
			objective: '狩りの装備を身につける。',
			progress: { label: '装備を身につけた' }
		});
	});

	it('reports via questEventAdvanced whether an event progressed or completed a quest', () => {
		const initial = createInitialQuestState();
		const noMatch = applyQuestEvent({
			state: initial,
			event: { type: 'talk-to-npc', npcId: 'borak' }
		});
		expect(questEventAdvanced(noMatch)).toBe(false);

		const progressOnly = applyQuestEvent({
			state: questStateAt('repel-the-soldiers'),
			event: {
				type: 'defeat-enemy',
				mapId: 'overworld',
				encounterId: 'raid-soldiers-lane',
				enemyId: 'human-soldier',
				sourceId: 'unit:0'
			}
		});
		expect(questEventAdvanced(progressOnly)).toBe(true);

		const completed = applyQuestEvent({
			state: questStateAt('charge-the-captain'),
			event: { type: 'lose-battle', enemyId: 'sun-crest-captain' }
		});
		expect(completed.completedQuestIds).toEqual(['prologue-raid']);
		expect(questEventAdvanced(completed)).toBe(true);
	});
});
