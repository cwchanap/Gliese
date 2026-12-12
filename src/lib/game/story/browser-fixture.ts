// Browser-only fixture for Vite dev and Playwright. Tauri release builds use
// VITE_STORY_RUNTIME=tauri and must tree-shake this module, because the catalog
// below is the compiled story prose (written by `bun run story:check`).
import catalogsJson from '$lib/game/story/browser-catalog.generated.json';
import type {
	StoryAction,
	StoryDialogueRequest,
	StoryDialogueResponse,
	StoryLine,
	StorySceneRequest,
	StorySceneResponse
} from '$lib/game/story/client';

type StoryBranchCondition =
	| { type: 'always' }
	| { type: 'quest'; id: string }
	| { type: 'objective'; id: string };

export type BrowserStoryCatalog = {
	packageId: string;
	/** The locale the prose is written in. */
	locale: string;
	npcDialogues: Array<{
		npcId: string;
		mapId: string;
		branches: Array<{
			beatId: string;
			condition: StoryBranchCondition;
			lines: StoryLine[];
			actions: StoryAction[];
		}>;
	}>;
	scenes: Array<{ id: string; beatId: string; lines: StoryLine[] }>;
};

/** The default locale's catalog first, then each translation (written by `bun run story:check`). */
export type BrowserStoryCatalogs = [BrowserStoryCatalog, ...BrowserStoryCatalog[]];

export const browserStoryCatalogs = catalogsJson as BrowserStoryCatalogs;

/** The default (first) catalog: the one game content is checked against. */
export const browserStoryCatalog = browserStoryCatalogs[0];

// Mirrors `select_branch` in src-tauri/src/story/commands.rs: the current
// objective wins over the current quest, which wins over `always`.
export function getBrowserNpcDialogue(
	request: StoryDialogueRequest,
	catalogs: BrowserStoryCatalogs = browserStoryCatalogs
): StoryDialogueResponse {
	const catalog = selectCatalog(catalogs, request.locale);
	const dialogue = catalog.npcDialogues.find((candidate) => candidate.npcId === request.npcId);
	if (!dialogue) throw new Error(`unknown story npc: ${request.npcId}`);
	if (dialogue.mapId !== request.mapId) {
		throw new Error(`story npc ${request.npcId} is not available on map ${request.mapId}`);
	}

	const { questId, objectiveId } = request.progress;
	const find = (matches: (condition: StoryBranchCondition) => boolean) =>
		dialogue.branches.find((branch) => matches(branch.condition));
	const branch =
		(objectiveId !== null
			? find((condition) => condition.type === 'objective' && condition.id === objectiveId)
			: undefined) ??
		(questId !== null
			? find((condition) => condition.type === 'quest' && condition.id === questId)
			: undefined) ??
		find((condition) => condition.type === 'always');
	if (!branch) throw new Error(`no story dialogue branch for npc: ${request.npcId}`);

	return {
		sessionId: `npc:${request.npcId}:${conditionKey(branch.condition)}`,
		lines: branch.lines,
		actions: branch.actions
	};
}

export function getBrowserStoryScene(
	request: StorySceneRequest,
	catalogs: BrowserStoryCatalogs = browserStoryCatalogs
): StorySceneResponse {
	const catalog = selectCatalog(catalogs, request.locale);
	const scene = catalog.scenes.find((candidate) => candidate.id === request.sceneId);
	if (!scene) throw new Error(`unknown story scene: ${request.sceneId}`);

	return { sessionId: `scene:${scene.id}`, lines: scene.lines };
}

// Mirrors `select_catalog` in src-tauri/src/story/commands.rs: the catalog written in the
// request's locale, else the first (default) one, so a locale without a translation reads English.
function selectCatalog(catalogs: BrowserStoryCatalogs, locale: string): BrowserStoryCatalog {
	return catalogs.find((catalog) => catalog.locale === locale) ?? catalogs[0];
}

function conditionKey(condition: StoryBranchCondition): string {
	return condition.type === 'always' ? 'always' : `${condition.type}:${condition.id}`;
}
