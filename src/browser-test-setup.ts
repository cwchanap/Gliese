// Browser specs render real components but never boot main.ts, and app.css
// only registers the @font-face rules — the woff2 fetch still starts lazily
// on first use. Without preloading, early measurements read fallback-metric
// text that differs between macOS and Linux runners (the HPA-840 layout
// assertions flake on exactly that). Register the faces and force the loads
// once per spec file so every test sees production font metrics.
import '@fontsource/spectral/400.css';
import '@fontsource/spectral/500.css';
import '@fontsource/spectral/600.css';
import '@fontsource/zen-maru-gothic/500.css';
import '@fontsource/zen-maru-gothic/700.css';
import '@fontsource/zen-maru-gothic/900.css';
import '@fontsource-variable/chiron-goround-tc/wght.css';

import { zhHant } from '$lib/game/i18n/messages/zh-Hant';

// Zen Maru Gothic ships as ~120 unicode-range faces, so fonts.load() only
// fetches the faces covering its sample text — the default ' ' loads just the
// space face and CJK specs still measure fallback metrics. The sample is the
// union of the CJK strings the specs render.
const cjkSample =
	'次へ閉じるミラモット爺グリクの家章の進行状況証明の朝の試練第一の試練：足跡藥水戦利品ポーション日本語已完成證明之晨的試煉盾構え気力指示捕縛を優先グリクに合わせる後列を狙う捕らえた敵次に後列それから一番近い狙っている隠れていても矢の雨大地叩き回復教え仲間舉盾氣力指令先打被套住的跟著格里克打後排再打後排最後打最近的目標正在瞄準著躲在掩護後也箭雨震地重擊治療教學同伴';

await Promise.all([
	document.fonts.load('400 16px Spectral'),
	document.fonts.load('500 16px Spectral'),
	document.fonts.load('600 16px Spectral'),
	document.fonts.load('500 16px "Zen Maru Gothic"', cjkSample),
	document.fonts.load('700 16px "Zen Maru Gothic"', cjkSample),
	document.fonts.load('900 16px "Zen Maru Gothic"', cjkSample),
	// zh-Hant renders in its own face; one load covers every weight of the variable font.
	document.fonts.load('500 16px "Chiron GoRound TC Variable"', JSON.stringify(zhHant))
]);
