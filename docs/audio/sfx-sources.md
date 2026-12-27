# Sound effect sources

Each key maps to `public/game/audio/<key>.mp3` via `src/lib/game/content/audio.ts`.

## Original effects and ambience

The sounds in this table were generated with ElevenLabs Sound Effects
(`eleven_text_to_sound_v2`, prompt influence 0.3 unless noted). The best take was
levelled to I=-16 LUFS for one-shots, trimmed of leading/trailing silence first, and to
I=-20 for loops, left untrimmed so they stay seamless, then encoded as 128 kbps MP3. The
first twenty sounds were levelled with ffmpeg `loudnorm`. `dream-charge`, `title-card` and
`amb-dream` get one static gain instead, aimed with an ffmpeg `ebur128` measurement, so their
level never moves over time; `amb-dream` then passes a peak limiter at -1.5 dBFS (`alimiter`,
sample peak).

A loop must also stay seamless through the MP3 encoder, which otherwise codes each end of
the file as sound starting from silence and leaves a faint tick at the join. `amb-dream` was
encoded with one MP3 frame of the loop's own tail before it and of its head after it, and the
file's gapless (LAME/Info) tag widened to drop those frames again, so ffmpeg and Chromium decode
exactly the 20 s loop. WebKit, the macOS desktop app's webview, is not checked yet: a decoder
that ignores the tag plays those frames as a short stutter at the join (WebKit bug 228215
reported this for older Safari). Every time-varying step on a loop (filter, limiter) runs over three copies
of it and keeps the middle one, so its end still meets its start.

| Key | Prompt | Length | Loop |
| --- | --- | --- | --- |
| `ui-select` | Crisp wooden click, single short tap of a wooden bead on a table, close-mic (prompt influence 0.6, cut to 0.25 s) | 1 s |  |
| `hero-swing` | Quick whoosh of a wooden spear swung through the air | 0.6 s |  |
| `hit` | Meaty blunt impact thud on a beast's hide, punchy | 0.6 s |  |
| `hero-hurt` | Small goblin grunt of pain with a soft body thud | 0.8 s |  |
| `enemy-defeat` | Beast collapsing to the ground with a dull thud and a fading whimper | 1.2 s |  |
| `battle-start` | Tense tribal war drum double hit with a short low brass stab | 1.5 s |  |
| `victory` | Short triumphant tribal jingle, hand drums and wooden flute rising, game victory | 3 s |  |
| `defeat` | Low somber horn note fading out, game over sting | 3 s |  |
| `pickup` | Bright short sparkle chime, item collected | 1 s |  |
| `coins` | Handful of small coins jingling into a leather pouch | 1 s |  |
| `heal` | Gulp of a potion followed by a soft magical shimmer | 1.5 s |  |
| `door` | Old wooden door creaking open with a latch click | 1.2 s |  |
| `save` | Soft warm bell chime, gentle and reassuring | 1.5 s |  |
| `quest-complete` | Rising tribal marimba and chime flourish, quest complete | 2.5 s |  |
| `boss-roar` | Huge wild boar enraged squealing roar, deep and loud | 2 s |  |
| `war-horn` | Distant human war horn blowing over a valley at night | 4 s |  |
| `flee` | Quick light footsteps scurrying away on dirt | 1.2 s |  |
| `dream-charge` | A huge beast charging through dense undergrowth toward the listener, heavy pounding hooves and snapping branches growing louder and closer, then sudden silence | 2.5 s requested, 2.07 s after trimming; the cut to silence starts at about 1.5 s |  |
| `title-card` | One deep low hand-drum hit followed by a soft tribal hunting horn call, warm and hopeful, short, with a gentle tail | 3 s |  |
| `amb-village` | Peaceful forest village daytime ambience, songbirds, light wind in leaves, distant creek | 20 s | yes |
| `amb-raid` | Burning village at night, crackling fire, distant shouting and clashing metal | 20 s | yes |
| `amb-tunnel` | Dark cave tunnel ambience, slow water drips, low hollow wind | 20 s | yes |
| `amb-dream` | Misty forest before dawn ambience, slow hollow wind through tall trees, a faint low drone underneath, sparse distant birdsong, soft and hazy, no voices (generated with Loop on; a 24 dB high-shelf cut at 2 kHz, an RBJ -12 dB shelf run twice, sets the birds under the wind) | 20 s | yes |

## Two-squad battle (GLIESE-75)

OpenAI Sound generated these one-shots. Each prompt ended with the same direction.

> Isolated fantasy battle sound effect, close and dry, clean decay to silence. No music, voices or background ambience.

The edits trim silence and fade the edges. Slowing the snare set to 82%, the shield
glance to 85%, the bow to 66% and the arrow rain to 86% gives those impacts more weight.
Each clip was gain-matched to the battle effects with a peak limiter, aiming for
−16 LUFS, then encoded as a 128 kbps MP3. Durations below are for decoded audio.

| Key | Prompt | Requested | Final |
| --- | --- | --- | --- |
| `snare-set` | A hunter plants a rope trap on dirt. Soft earthy pat immediately followed by a little wooden peg clicking into place and a short fibrous rustle. | 0.8 s | 0.416 s |
| `snare-spring` | A spring pole trap fires! Sharp wooden trigger snap right at the start, rope whipping upward and pulling taut around a heavy animal with a tight twang. | 0.8 s | 0.475 s |
| `snare-break` | A strong beast tears free of a hemp rope. Short strained creak ripping into a loud fraying rope crack and loose ends flapping away. | 0.9 s | 0.610 s |
| `shield-glance` | A spear glances off an iron shield rim. Immediate sharp metallic clang sliding upward into a brief scraping ricochet, quickly damped ring. | 0.8 s | 0.441 s |
| `drogg-bow` | One arrow being shot from a medieval longbow. The elastic vibrating THRUM of the bowstring snapping forward is prominent and resonates in the wooden bow, followed by the soft airy swish of a single arrow in flight. | 1.2 s | 0.444 s |
| `drogg-arrow-rain` | A tight volley of arrows rains down around the listener. A split-second rush of air then six fast staggered woody thunks into packed soil, shafts rattling briefly as they land. | 1.3 s | 0.790 s |
| `borak-axe` | An enormous iron axe slams blade-first into hard ground. Very short downrush then one deep crushing impact with a gritty scatter of pebbles dying away. | 1.1 s | 0.773 s |
| `lirra-heal` | A soothing restorative magic spell, a gentle airy puff releases a glittering cascade of tiny glassy chimes and soft trickling water that fades away. Organic, delicate, warm and enchanted. | 1.4 s | 1.381 s |
| `nerve-ready` | A vivid ability-ready signal. A tight rising pulse of energy bursts into one bright, clear crystalline ping with a short sparkling decay. | 0.9 s | 0.532 s |
