# Sound effect sources

Every file in `public/game/audio/` was generated with ElevenLabs Sound Effects
(`eleven_text_to_sound_v2`, prompt influence 0.3 unless noted). The best take was
levelled to I=-16 LUFS for one-shots, trimmed of leading/trailing silence first, and to
I=-20 for loops, left untrimmed so they stay seamless, then encoded as 128 kbps MP3. The
first twenty sounds were levelled with ffmpeg `loudnorm`. `dream-charge`, `title-card` and
`amb-dream` get one static gain instead, aimed with an ffmpeg `ebur128` measurement, so their
level never moves over time; `amb-dream` then passes a peak limiter at -1.5 dBFS (`alimiter`,
sample peak). Keys and playback hooks live in `src/lib/game/content/audio.ts`.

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
