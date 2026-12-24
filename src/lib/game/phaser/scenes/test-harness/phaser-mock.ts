import { vi } from 'vitest';

/** The fake Phaser runtime the scene tests drive: markers, cameras, input keys, and the
 *  recorded draw calls. One instance per test file; `phaser` itself is mocked to hand out
 *  `SceneMock`, so WorldScene and BootScene build against this state. */
export const phaserState = (() => {
	const regionalBackgroundTextureKey = 'sundrop-village-base';
	const gl = {
		MAX_TEXTURE_SIZE: 0x0d33,
		getParameter: vi.fn(() => 4096)
	};
	const renderer = {
		type: 2,
		gl
	};
	const cursorKeys = {
		left: { isDown: false },
		right: { isDown: false },
		up: { isDown: false },
		down: { isDown: false }
	};
	const wasdKeys = {
		left: { isDown: false },
		right: { isDown: false },
		up: { isDown: false },
		down: { isDown: false }
	};
	const interactKeys = {
		e: { isDown: false, justDown: false },
		space: { isDown: false, justDown: false },
		enter: { isDown: false, justDown: false }
	};

	function getInteractKey(code: string) {
		if (code === 'E') return interactKeys.e;
		if (code === 'SPACE') return interactKeys.space;
		if (code === 'ENTER') return interactKeys.enter;

		throw new Error(`Unexpected key code ${code}`);
	}

	function createAnimatedMarker() {
		const marker: {
			x: number;
			y: number;
			depth: number;
			displayWidth: number;
			displayHeight: number;
			frame: { name: string } | undefined;
			visible: boolean;
			flipX: boolean;
			originX: number;
			clearTint: ReturnType<typeof vi.fn>;
			setDepth: ReturnType<typeof vi.fn>;
			setDisplaySize: ReturnType<typeof vi.fn>;
			setFlipX: ReturnType<typeof vi.fn>;
			setOrigin: ReturnType<typeof vi.fn>;
			setTint: ReturnType<typeof vi.fn>;
			setVisible: ReturnType<typeof vi.fn>;
			play: ReturnType<typeof vi.fn>;
			once: ReturnType<typeof vi.fn>;
		} = {
			x: 0,
			y: 0,
			depth: 0,
			displayWidth: 0,
			displayHeight: 0,
			frame: undefined as { name: string } | undefined,
			visible: true,
			flipX: false,
			originX: 0.5,
			clearTint: vi.fn(() => marker),
			setDepth: vi.fn((depth: number) => {
				marker.depth = depth;
				return marker;
			}),
			setDisplaySize: vi.fn((width: number, height: number) => {
				marker.displayWidth = width;
				marker.displayHeight = height;
				return marker;
			}),
			setFlipX: vi.fn((flip: boolean) => {
				marker.flipX = flip;
				return marker;
			}),
			setOrigin: vi.fn((x: number) => {
				marker.originX = x;
				return marker;
			}),
			setTint: vi.fn(() => marker),
			setVisible: vi.fn((visible: boolean) => {
				marker.visible = visible;
				return marker;
			}),
			play: vi.fn((key: string) => {
				const match = /^([a-zA-Z]+)-(idle|walk|attack|dead)$/.exec(key);
				if (match) {
					const clip = match[2]!;
					marker.frame = { name: `${match[1]}${clip[0]!.toUpperCase()}${clip.slice(1)}0` };
				}
				return marker;
			}),
			once: vi.fn((_event: string, _callback: () => void) => {
				void _event;
				void _callback;
				return marker;
			})
		};

		return marker;
	}

	const playerMarker = createAnimatedMarker();
	const enemyMarker = createAnimatedMarker();
	const enemyMarkers: ReturnType<typeof createAnimatedMarker>[] = [];
	const victoryText = { setOrigin: vi.fn() };
	const textureMock = {
		has: vi.fn(() => false),
		add: vi.fn()
	};
	const regionalBackgroundTextureMock = {
		key: regionalBackgroundTextureKey,
		source: [{ width: 1792, height: 1536 }],
		get: vi.fn(() => ({ cutWidth: 1792, cutHeight: 1536 }))
	};
	const regionalBackgroundTextureMocks = new Map<string, typeof regionalBackgroundTextureMock>();
	const imageCreationFailureKeys = new Set<string>();
	const postCreationFailureKeys = new Set<string>();
	const missingTextureKeys = new Set<string>();
	const tilemapLayer = {
		setDepth: vi.fn(() => tilemapLayer)
	};
	const tilemap = {
		addTilesetImage: vi.fn(() => ({ name: 'starter-ground-tiles' })),
		createLayer: vi.fn((layerId: number | string) => (layerId === 0 ? tilemapLayer : null))
	};
	const cameraAccessorKeys = ['x', 'y', 'width', 'height', 'zoomX', 'zoomY'] as const;
	const cameraAccessors = Object.create(null) as Record<
		(typeof cameraAccessorKeys)[number],
		number
	>;
	for (const key of cameraAccessorKeys) {
		Object.defineProperty(cameraAccessors, key, {
			get(this: Record<string, number>) {
				return this[`_${key}`];
			},
			set(this: Record<string, number>, value: number) {
				this[`_${key}`] = value;
			},
			enumerable: true,
			configurable: true
		});
	}
	const mainCamera = Object.assign(Object.create(cameraAccessors) as typeof cameraAccessors, {
		_x: 0,
		_y: 0,
		_width: 640,
		_height: 360,
		_zoomX: 1,
		_zoomY: 1,
		scrollX: 0,
		scrollY: 0,
		shake: vi.fn(),
		setBackgroundColor: vi.fn(),
		setBounds: vi.fn(),
		setZoom: vi.fn(function (this: typeof mainCamera, value: number) {
			this.zoomX = value;
			this.zoomY = value;
		}),
		startFollow: vi.fn(),
		setFollowOffset: vi.fn()
	});
	const imageMarkers: Array<{
		x: number;
		y: number;
		texture: string;
		frame?: string;
		visible: boolean;
		setDepth: ReturnType<typeof vi.fn>;
		setDisplaySize: ReturnType<typeof vi.fn>;
		setOrigin: ReturnType<typeof vi.fn>;
		setAngle: ReturnType<typeof vi.fn>;
		setCrop: ReturnType<typeof vi.fn>;
		setVisible: ReturnType<typeof vi.fn>;
		alpha: number;
		setAlpha: ReturnType<typeof vi.fn>;
		setFrame: ReturnType<typeof vi.fn>;
		destroy: ReturnType<typeof vi.fn>;
	}> = [];
	const tileSpriteMarkers: Array<{
		x: number;
		y: number;
		width: number;
		height: number;
		frame?: string;
		alpha?: number;
		setAlpha?: ReturnType<typeof vi.fn>;
		tilePositionX?: number;
	}> = [];
	type RecordedGraphicsCommand =
		| {
				kind: 'fillRect';
				x: number;
				y: number;
				width: number;
				height: number;
				color: number;
				alpha: number;
		  }
		| {
				kind: 'strokeCircle';
				x: number;
				y: number;
				radius: number;
				color: number;
				alpha: number;
				lineWidth: number;
		  }
		| {
				kind: 'strokeRect';
				x: number;
				y: number;
				width: number;
				height: number;
				color: number;
				alpha: number;
				lineWidth: number;
		  };
	const graphicsMarkers: Array<{
		commands: RecordedGraphicsCommand[];
		clear: ReturnType<typeof vi.fn>;
		destroy: ReturnType<typeof vi.fn>;
		fillRect: ReturnType<typeof vi.fn>;
		fillStyle: ReturnType<typeof vi.fn>;
		lineStyle: ReturnType<typeof vi.fn>;
		setDepth: ReturnType<typeof vi.fn>;
		strokeCircle: ReturnType<typeof vi.fn>;
		strokeRect: ReturnType<typeof vi.fn>;
	}> = [];

	function createGraphics() {
		let fillColor = 0;
		let fillAlpha = 1;
		let lineColor = 0;
		let lineAlpha = 1;
		let lineWidth = 1;
		const commands: RecordedGraphicsCommand[] = [];
		const marker = {
			commands,
			clear: vi.fn(() => marker),
			destroy: vi.fn(() => marker),
			fillStyle: vi.fn((color: number, alpha = 1) => {
				fillColor = color;
				fillAlpha = alpha;
				return marker;
			}),
			fillRect: vi.fn((x: number, y: number, width: number, height: number) => {
				commands.push({
					kind: 'fillRect',
					x,
					y,
					width,
					height,
					color: fillColor,
					alpha: fillAlpha
				});
				return marker;
			}),
			lineStyle: vi.fn((width: number, color: number, alpha = 1) => {
				lineWidth = width;
				lineColor = color;
				lineAlpha = alpha;
				return marker;
			}),
			setDepth: vi.fn(() => marker),
			strokeCircle: vi.fn((x: number, y: number, radius: number) => {
				commands.push({
					kind: 'strokeCircle',
					x,
					y,
					radius,
					color: lineColor,
					alpha: lineAlpha,
					lineWidth
				});
				return marker;
			}),
			strokeRect: vi.fn((x: number, y: number, width: number, height: number) => {
				commands.push({
					kind: 'strokeRect',
					x,
					y,
					width,
					height,
					color: lineColor,
					alpha: lineAlpha,
					lineWidth
				});
				return marker;
			})
		};
		graphicsMarkers.push(marker);
		return marker;
	}

	function createOverlayMarker() {
		const marker = {
			x: 0,
			y: 0,
			depth: 0,
			alpha: 1,
			scaleX: 1,
			scaleY: 1,
			visible: true,
			setDepth: vi.fn((depth: number) => {
				marker.depth = depth;
				return marker;
			}),
			setPosition: vi.fn((x: number, y: number) => {
				marker.x = x;
				marker.y = y;
				return marker;
			}),
			setScale: vi.fn((x: number, y?: number) => {
				marker.scaleX = x;
				marker.scaleY = y ?? x;
				return marker;
			}),
			setOrigin: vi.fn((_x: number, _y?: number) => {
				void _x;
				void _y;
				return marker;
			}),
			setAlpha: vi.fn((alpha: number) => {
				marker.alpha = alpha;
				return marker;
			}),
			setVisible: vi.fn((visible: boolean) => {
				marker.visible = visible;
				return marker;
			}),
			destroy: vi.fn(() => marker)
		};

		return marker;
	}

	const enemyHealthBarBg = createOverlayMarker();
	const enemyHealthBarFill = createOverlayMarker();
	const enemyHealthBarBgs: ReturnType<typeof createOverlayMarker>[] = [];
	const enemyHealthBarFills: ReturnType<typeof createOverlayMarker>[] = [];
	const attackFlash = createOverlayMarker();
	const victoryOverlay = createOverlayMarker();

	function createImage(x: number, y: number, texture: string, frame?: string) {
		if (imageCreationFailureKeys.has(texture)) {
			throw new Error(`Image creation failed for ${texture}`);
		}
		if (
			frame === 'hero' ||
			frame?.startsWith('heroIdle') ||
			frame?.startsWith('heroWalk') ||
			frame?.startsWith('heroAttack') ||
			frame?.startsWith('heroDead')
		) {
			playerMarker.x = x;
			playerMarker.y = y;
			playerMarker.frame = frame === undefined ? undefined : { name: frame };
			return playerMarker;
		}

		if (
			frame !== undefined &&
			/^(forestWolf|mistToad|thornbackBoar|boarKing|tunnelCrawler|humanSoldier|sunCrestCaptain)/.test(
				frame
			)
		) {
			const marker = enemyMarkers.length === 0 ? enemyMarker : createAnimatedMarker();
			marker.x = x;
			marker.y = y;
			marker.frame = { name: frame };
			marker.visible = true;
			enemyMarkers.push(marker);
			return marker;
		}

		const marker = {
			x,
			y,
			texture,
			frame,
			visible: true,
			setDepth: vi.fn(() => {
				if (postCreationFailureKeys.has(texture)) {
					throw new Error(`Post-creation failure for ${texture}`);
				}
				return marker;
			}),
			setDisplaySize: vi.fn(() => marker),
			setOrigin: vi.fn(() => marker),
			setAngle: vi.fn(() => marker),
			setCrop: vi.fn(() => marker),
			setVisible: vi.fn((visible: boolean) => {
				marker.visible = visible;
				return marker;
			}),
			alpha: 1,
			setAlpha: vi.fn((alpha: number) => {
				marker.alpha = alpha;
				return marker;
			}),
			setFrame: vi.fn((name: string) => {
				marker.frame = name;
				return marker;
			}),
			setPosition: vi.fn((x: number, y: number) => {
				marker.x = x;
				marker.y = y;
				return marker;
			}),
			destroy: vi.fn(() => marker)
		};
		imageMarkers.push(marker);
		return marker;
	}

	function createTileSprite(
		x: number,
		y: number,
		width: number,
		height: number,
		_texture: string,
		frame?: string
	) {
		const marker = {
			x,
			y,
			width,
			height,
			frame,
			alpha: 1,
			tilePositionX: 0,
			setAlpha: vi.fn((alpha: number) => {
				marker.alpha = alpha;
				return marker;
			}),
			setDepth: vi.fn(() => marker),
			setPosition: vi.fn(() => marker),
			setScrollFactor: vi.fn(() => marker),
			setSize: vi.fn((width: number, height: number) => {
				Object.assign(marker, { width, height });
				return marker;
			}),
			setTilePosition: vi.fn((x: number) => {
				marker.tilePositionX = x;
				return marker;
			}),
			setTileScale: vi.fn(() => marker),
			destroy: vi.fn(() => marker)
		};
		tileSpriteMarkers.push(marker);
		return marker;
	}

	function createRectangle(
		x: number,
		y: number,
		width: number,
		height: number,
		color?: number,
		_alpha?: number
	) {
		void _alpha;

		if (width === 34 && height === 4) {
			const marker = enemyHealthBarBgs.length === 0 ? enemyHealthBarBg : createOverlayMarker();
			Object.assign(marker, { x, y, scaleX: 1, scaleY: 1, visible: true });
			enemyHealthBarBgs.push(marker);
			return marker;
		}

		if (width === 30 && height === 2) {
			const marker = enemyHealthBarFills.length === 0 ? enemyHealthBarFill : createOverlayMarker();
			Object.assign(marker, { x, y, scaleX: 1, scaleY: 1, visible: true });
			enemyHealthBarFills.push(marker);
			return marker;
		}

		if (width === 18 && height === 18 && color === 0xfff0a8) {
			Object.assign(attackFlash, { x, y, scaleX: 1, scaleY: 1, visible: true });
			return attackFlash;
		}

		Object.assign(victoryOverlay, { x, y, scaleX: 1, scaleY: 1, visible: true });
		return victoryOverlay;
	}

	class SceneMock {
		scene = { start: vi.fn(), restart: vi.fn() };
		private sceneEventListeners = new Map<
			string,
			Set<{ callback: (...args: unknown[]) => void; context?: unknown; once: boolean }>
		>();
		private loadListeners = new Map<
			string,
			Set<{ callback: (...args: unknown[]) => void; once: boolean }>
		>();
		load = {
			image: vi.fn(),
			spritesheet: vi.fn(),
			audio: vi.fn(),
			on: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
				const listeners = this.loadListeners.get(event) ?? new Set();
				listeners.add({ callback, once: false });
				this.loadListeners.set(event, listeners);
			}),
			once: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
				const listeners = this.loadListeners.get(event) ?? new Set();
				listeners.add({ callback, once: true });
				this.loadListeners.set(event, listeners);
			}),
			off: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
				const listeners = this.loadListeners.get(event);
				for (const listener of listeners ?? []) {
					if (listener.callback === callback) {
						listeners!.delete(listener);
					}
				}
			}),
			emit: (event: string, ...args: unknown[]) => {
				const listeners = this.loadListeners.get(event);
				for (const listener of [...(listeners ?? [])]) {
					listener.callback(...args);
					if (listener.once) {
						listeners!.delete(listener);
					}
				}
			},
			listenerCount: (event: string) => this.loadListeners.get(event)?.size ?? 0
		};
		game = { renderer };
		events = {
			on: vi.fn((event: string, callback: (...args: unknown[]) => void, context?: unknown) => {
				const listeners = this.sceneEventListeners.get(event) ?? new Set();
				listeners.add({ callback, context, once: false });
				this.sceneEventListeners.set(event, listeners);
			}),
			once: vi.fn((event: string, callback: (...args: unknown[]) => void, context?: unknown) => {
				const listeners = this.sceneEventListeners.get(event) ?? new Set();
				listeners.add({ callback, context, once: true });
				this.sceneEventListeners.set(event, listeners);
			}),
			off: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
				const listeners = this.sceneEventListeners.get(event);
				for (const listener of listeners ?? []) {
					if (listener.callback === callback) {
						listeners!.delete(listener);
					}
				}
			}),
			emit: (event: string, ...args: unknown[]) => {
				const listeners = this.sceneEventListeners.get(event);
				for (const listener of [...(listeners ?? [])]) {
					listener.callback.apply(listener.context, args);
					if (listener.once) {
						listeners!.delete(listener);
					}
				}
			},
			listenerCount: (event: string) => this.sceneEventListeners.get(event)?.size ?? 0
		};
		anims = {
			exists: vi.fn(() => false),
			create: vi.fn(),
			generateFrameNames: vi.fn((_key: string, config: { frames: string[] }) => config.frames)
		};
		scale = {
			width: 640,
			height: 360,
			on: vi.fn(),
			off: vi.fn()
		};
		add = {
			// The world scene draws no arcs; tests assert this stays uncalled.
			arc: vi.fn(),
			circle: vi.fn((x: number, y: number) => {
				const marker = createOverlayMarker();
				Object.assign(marker, { x, y, alpha: 1, scaleX: 1, scaleY: 1, visible: true });
				(marker as unknown as { setStrokeStyle: ReturnType<typeof vi.fn> }).setStrokeStyle = vi.fn(
					() => marker
				);
				(marker as unknown as { setDepth: ReturnType<typeof vi.fn> }).setDepth = vi.fn(
					() => marker
				);
				return marker;
			}),
			graphics: vi.fn(createGraphics),
			image: vi.fn(createImage),
			tileSprite: vi.fn(createTileSprite),
			sprite: vi.fn(createImage),
			rectangle: vi.fn(createRectangle),
			text: vi.fn(() => victoryText)
		};
		tweens = {
			add: vi.fn((config: { onComplete?: () => void }) => {
				config.onComplete?.();
				// Return a Tween-like stub with pause/resume so discovery-marker pulse tweens
				// can be paused/resumed alongside visibility in updateDiscoveryMarkers().
				return { pause: vi.fn(), resume: vi.fn() };
			})
		};
		time = {
			delayedCall: vi.fn((_delay: number, callback: () => void) => callback())
		};
		cameras = {
			main: mainCamera
		};
		make = {
			tilemap: vi.fn(() => tilemap)
		};
		input = {
			keyboard: {
				createCursorKeys: vi.fn(() => cursorKeys),
				addKeys: vi.fn(() => wasdKeys),
				addKey: vi.fn((code: string) => getInteractKey(code))
			}
		};
		textures = {
			exists: vi.fn((key: string) => !missingTextureKeys.has(key)),
			get: vi.fn(
				(key: string) =>
					regionalBackgroundTextureMocks.get(key) ??
					(key === regionalBackgroundTextureKey ? regionalBackgroundTextureMock : textureMock)
			)
		};

		constructor(...args: unknown[]) {
			void args;
		}
	}

	return {
		SceneMock,
		gl,
		renderer,
		cursorKeys,
		wasdKeys,
		interactKeys,
		playerMarker,
		enemyMarker,
		enemyMarkers,
		enemyHealthBarBg,
		enemyHealthBarFill,
		enemyHealthBarBgs,
		enemyHealthBarFills,
		attackFlash,
		victoryText,
		textureMock,
		regionalBackgroundTextureMock,
		regionalBackgroundTextureMocks,
		imageCreationFailureKeys,
		postCreationFailureKeys,
		missingTextureKeys,
		tilemap,
		tilemapLayer,
		mainCamera,
		graphicsMarkers,
		imageMarkers,
		tileSpriteMarkers,
		reset() {
			Object.assign(mainCamera, {
				width: 640,
				height: 360,
				scrollX: 0,
				scrollY: 0,
				x: 0,
				y: 0,
				zoomX: 1,
				zoomY: 1
			});
			mainCamera.shake.mockClear();
			mainCamera.setBackgroundColor.mockClear();
			mainCamera.setBounds.mockClear();
			mainCamera.setZoom.mockClear();
			mainCamera.startFollow.mockClear();
			mainCamera.setFollowOffset.mockClear();
			Object.assign(playerMarker, {
				x: 0,
				y: 0,
				depth: 0,
				displayWidth: 0,
				displayHeight: 0,
				frame: undefined,
				visible: true,
				flipX: false,
				originX: 0.5
			});
			Object.assign(enemyMarker, {
				x: 0,
				y: 0,
				depth: 0,
				displayWidth: 0,
				displayHeight: 0,
				frame: undefined,
				visible: true
			});
			enemyMarkers.splice(0, enemyMarkers.length);
			enemyHealthBarBgs.splice(0, enemyHealthBarBgs.length);
			enemyHealthBarFills.splice(0, enemyHealthBarFills.length);
			imageMarkers.splice(0, imageMarkers.length);
			tileSpriteMarkers.splice(0, tileSpriteMarkers.length);
			graphicsMarkers.splice(0, graphicsMarkers.length);
			playerMarker.setDisplaySize.mockClear();
			playerMarker.setFlipX.mockClear();
			playerMarker.setOrigin.mockClear();
			playerMarker.setDepth.mockClear();
			playerMarker.clearTint.mockClear();
			playerMarker.setTint.mockClear();
			playerMarker.setVisible.mockReset();
			playerMarker.play.mockReset();
			playerMarker.once.mockReset();
			enemyMarker.setDisplaySize.mockClear();
			enemyMarker.setDepth.mockClear();
			enemyMarker.clearTint.mockClear();
			enemyMarker.setVisible.mockReset();
			enemyMarker.setTint.mockReset();
			enemyMarker.play.mockReset();
			enemyMarker.once.mockReset();
			Object.assign(enemyHealthBarBg, { x: 0, y: 0, scaleX: 1, scaleY: 1, visible: true });
			Object.assign(enemyHealthBarFill, { x: 0, y: 0, scaleX: 1, scaleY: 1, visible: true });
			Object.assign(attackFlash, { x: 0, y: 0, scaleX: 1, scaleY: 1, visible: true });
			enemyHealthBarBg.setPosition.mockReset();
			enemyHealthBarBg.setScale.mockReset();
			enemyHealthBarBg.setOrigin.mockReset();
			enemyHealthBarBg.setDepth.mockClear();
			enemyHealthBarBg.setVisible.mockReset();
			enemyHealthBarFill.setPosition.mockReset();
			enemyHealthBarFill.setScale.mockReset();
			enemyHealthBarFill.setOrigin.mockReset();
			enemyHealthBarFill.setDepth.mockClear();
			enemyHealthBarFill.setVisible.mockReset();
			attackFlash.setPosition.mockReset();
			attackFlash.setScale.mockReset();
			attackFlash.setOrigin.mockReset();
			attackFlash.setVisible.mockReset();
			textureMock.has.mockClear();
			textureMock.add.mockClear();
			regionalBackgroundTextureMock.key = regionalBackgroundTextureKey;
			regionalBackgroundTextureMock.source[0] = { width: 1792, height: 1536 };
			regionalBackgroundTextureMock.get.mockClear();
			regionalBackgroundTextureMocks.clear();
			regionalBackgroundTextureMocks.set('sundrop-village-foreground', {
				key: 'sundrop-village-foreground',
				source: [{ width: 1792, height: 1536 }],
				get: vi.fn(() => ({ cutWidth: 1792, cutHeight: 1536 }))
			});
			imageCreationFailureKeys.clear();
			postCreationFailureKeys.clear();
			missingTextureKeys.clear();
			tilemap.addTilesetImage.mockClear();
			tilemap.createLayer.mockClear();
			tilemapLayer.setDepth.mockClear();
			victoryText.setOrigin.mockReset();
			renderer.type = 2;
			gl.getParameter.mockReset();
			gl.getParameter.mockReturnValue(4096);
		}
	};
})();

/** Factory for `vi.mock('phaser', ...)`. */
export function phaserModule() {
	const runtime = {
		Scene: phaserState.SceneMock,
		AUTO: 0,
		CANVAS: 1,
		WEBGL: 2,
		Math: {
			Distance: {
				Between: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1)
			}
		},
		Renderer: {
			Events: {
				POST_RENDER: 'postrender'
			}
		},
		Input: {
			Keyboard: {
				KeyCodes: {
					A: 'A',
					D: 'D',
					W: 'W',
					S: 'S',
					E: 'E',
					SPACE: 'SPACE',
					ENTER: 'ENTER'
				},
				JustDown: vi.fn((key: { justDown?: boolean }) => {
					const result = Boolean(key.justDown);
					key.justDown = false;
					return result;
				})
			}
		}
	};

	return {
		...runtime,
		default: runtime
	};
}
