import { vi } from 'vitest';

/** Shared state behind the module mocks. One instance per test file. */
export const localeState = {
	activeLocale: 'en' as 'en' | 'ja' | 'zh-Hant',
	motionReduced: false,
	preferenceListeners: new Set<(value: unknown) => void>()
};

export const registryDrivenBackgroundRegistryMock = {
	packageDefinition: {
		id: 'scene-support-registry-default',
		mapId: 'scene-registry-default-test',
		coverage: 'full-map' as const,
		assets: [
			{
				key: 'two-plane-base',
				path: '/game/assets/scene-support-registry/base.png'
			},
			{
				key: 'two-plane-foreground',
				path: '/game/assets/scene-support-registry/foreground.png'
			}
		],
		backgrounds: [
			{
				id: 'two-plane-base-image',
				x: 320,
				y: 160,
				width: 640,
				height: 320,
				textureKey: 'two-plane-base',
				plane: 'base' as const,
				drawOrder: 10
			},
			{
				id: 'two-plane-foreground-image',
				x: 352,
				y: 192,
				width: 640,
				height: 320,
				textureKey: 'two-plane-foreground',
				plane: 'foreground' as const,
				drawOrder: 20
			}
		],
		visualOwners: []
	},
	defaultSelection: {
		packageId: 'scene-support-registry-default',
		mode: 'production' as const
	}
};

export const storyClientMock = {
	getNpcStoryDialogue: vi.fn(),
	getStoryScene: vi.fn()
};

// The factories below are delegated to from each test file's own `vi.mock(...)` calls: vitest
// hoists `vi.mock` only inside the file that calls it, so the factory bodies live here and
// each file imports this module lazily, which makes the state above the same instance the
// tests see.

// The world reads the real story catalog through the browser runtime; tests
// override single responses with mockImplementationOnce.
export async function storyClientModule(
	importOriginal: () => Promise<typeof import('$lib/game/story/client')>
) {
	const actual = await importOriginal();
	const fixture = await import('$lib/game/story/browser-fixture');
	const runtime = { mode: 'browser' as const, fixture };
	storyClientMock.getNpcStoryDialogue.mockImplementation(
		(request: Parameters<typeof actual.getNpcStoryDialogue>[0]) =>
			actual.getNpcStoryDialogueWithRuntime(request, runtime)
	);
	storyClientMock.getStoryScene.mockImplementation(
		(request: Parameters<typeof actual.getStoryScene>[0]) =>
			actual.getStorySceneWithRuntime(request, runtime)
	);
	return {
		...actual,
		getNpcStoryDialogue: storyClientMock.getNpcStoryDialogue,
		getStoryScene: storyClientMock.getStoryScene
	};
}

// Filesystem calls only ever run through the real Tauri adapter in the
// prologue-end ordering test; every other scene test stays on its own
// storage double. Same factory shape as save/tauri-storage.test.ts.
export const tauriFsModule = () => ({
	BaseDirectory: { AppData: 'AppData' },
	exists: vi.fn(),
	mkdir: vi.fn(),
	readTextFile: vi.fn(),
	writeTextFile: vi.fn(),
	rename: vi.fn()
});

export const i18nStoreModule = () => ({
	getActiveLocale: () => localeState.activeLocale,
	motionReduced: {
		subscribe: (listener: (value: boolean) => void) => {
			listener(localeState.motionReduced);
			return () => {};
		}
	},
	preferences: {
		subscribe: (listener: (value: unknown) => void) => {
			// Svelte readable stores emit the current value on subscribe;
			// WorldScene consumes that first call as its initialization guard.
			listener({});
			localeState.preferenceListeners.add(listener);
			return () => {
				localeState.preferenceListeners.delete(listener);
			};
		}
	}
});

export async function i18nTranslateModule() {
	const actual = await vi.importActual<typeof import('$lib/game/i18n/translate')>(
		'$lib/game/i18n/translate'
	);

	return {
		...actual,
		t: vi.fn((locale, key, params) => {
			if (locale === 'ja' && key === 'content.dialogue.speakers.traveler') {
				return 'JP Traveler';
			}

			return actual.t(locale, key, params);
		})
	};
}

export async function i18nContentModule() {
	const actual =
		await vi.importActual<typeof import('$lib/game/i18n/content')>('$lib/game/i18n/content');

	return {
		...actual,
		getItemText: vi.fn((locale: 'en' | 'ja' | 'zh-Hant', itemId: string) => {
			if (locale === 'ja') {
				if (itemId === 'sunleaf-salve') {
					return { name: 'JP Sunleaf Salve', description: 'JP salve description.' };
				}

				if (itemId === 'field-potion') {
					return { name: 'Field Potion', description: 'Restores 8 HP.' };
				}
			}

			return actual.getItemText(locale, itemId);
		}),
		getShopText: vi.fn((locale: 'en' | 'ja' | 'zh-Hant', shopId: string) => {
			if (locale === 'ja' && shopId === 'miras-item-shop') {
				return {
					name: 'JP Mira Shop',
					merchantName: 'JP Mira',
					description: 'JP reliable field supplies.'
				};
			}

			return actual.getShopText(locale, shopId);
		}),
		// Japanese quest text is stubbed as "JP <English>" so tests can tell the
		// localized path from the English fallback.
		getQuestText: vi.fn((locale: 'en' | 'ja' | 'zh-Hant', questId: string) => {
			const english = actual.getQuestText('en', questId);
			if (locale === 'ja' && english) {
				return { title: `JP ${english.title}`, description: `JP ${english.description}` };
			}

			return actual.getQuestText(locale, questId);
		}),
		getQuestObjectiveText: vi.fn(
			(locale: 'en' | 'ja' | 'zh-Hant', questId: string, objectiveId: string) => {
				const english = actual.getQuestObjectiveText('en', questId, objectiveId);
				if (locale === 'ja' && english) {
					return {
						description: `JP ${english.description}`,
						progressLabel: `JP ${english.progressLabel}`
					};
				}

				return actual.getQuestObjectiveText(locale, questId, objectiveId);
			}
		),
		getNpcText: vi.fn((locale: 'en' | 'ja' | 'zh-Hant', npcId: string) => {
			if (locale === 'ja') {
				if (npcId === 'mira') return { name: 'JP Mira' };
				if (npcId === 'borak') return { name: 'JP Borak' };
			}

			return actual.getNpcText(locale, npcId);
		})
	};
}

export async function mapBackgroundRegistryModule() {
	const actual = await vi.importActual<
		typeof import('$lib/game/content/backgrounds/map-background-registry')
	>('$lib/game/content/backgrounds/map-background-registry');

	return {
		...actual,
		MAP_BACKGROUND_PACKAGE_REGISTRY: Object.freeze([
			...actual.MAP_BACKGROUND_PACKAGE_REGISTRY,
			registryDrivenBackgroundRegistryMock.packageDefinition
		]),
		MAP_BACKGROUND_DEFAULT_SELECTIONS: Object.freeze({
			...actual.MAP_BACKGROUND_DEFAULT_SELECTIONS,
			'scene-registry-default-test': registryDrivenBackgroundRegistryMock.defaultSelection
		})
	};
}
