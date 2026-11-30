# Overworld art pass brief (batch `overworld-art-pass`)

Art for the findings of the overworld visual review of 2026-11-27 that no code change can fix
(Linear HPA-1371): walls drawn only from the front, canopy that does not wrap, busy mountains, a sea
drawn as a creek, biomes that change without a transition, fire and water that do not move, and
pickups that all look alike. Everything here is source art. It lands in `art/overworld/` and
`art/overworld/objects/`; the game does not use the new files until HPA-1372.

Everything must match the approved overworld art (`tex-grass.png`, `tex-water.png`,
`objects/gate.png`, `objects/palisade-*.png`, `cliff-face.png`): same view, palette, outline and pixel
density.

## Shared style (all images)

- **HD pixel-art JRPG style**: crisp pixel clusters, rich warm palette, soft shading, flat 2D. Think
  Octopath Traveler / Sea of Stars overworld tiles and props.
- **3/4 top-down view** (the camera looks at the ground from above and a little from the south), **light
  from the upper left**, short soft shadows falling to the lower right.
- Sprites have a **dark brown outline** like the references and are drawn at the same pixel density:
  one pixel cluster is about 1/200 of the image width on a 1024 px image.
- **No text, no labels, no frames, no UI, no characters, no animals.**
- Sprites go on a single flat pure magenta (#FF00FF) background, no gradient, no ground plane and no
  cast shadow on the background. Textures fill the whole image edge to edge.

## A. Side views (sprites on magenta)

Walls seen from the side, for the wall pieces that run north to south. The camera is the same, so the
logs are the same logs (sharpened, rope-lashed, with the same bone and feather charms), but the wall
now runs up the picture, away from the viewer, instead of across it.

Re-runs: the first `gate-side` tries (`a/b`) came out only 36% as wide as tall instead of the 55% of the
final box, so `c/d` redraw them wider (more logs across, same log thickness). The first palisade bands
(`palisade-side-strip-a/b`, `palisade-broken-side-strip-a/b`) were about 1/9 as wide as the image is tall;
a band is cut to 1/14, so `c/d` redraw them narrower (two logs across) to keep the logs from being stretched.

| File | Final size | Content |
| --- | --- | --- |
| `gate-side-a/b` (re-run as `c/d`) | 72 × 132 | The sealed gate of `gate.png` **turned 90°**, set in a north to south wall: the same bound logs, iron straps, locking beam, rope, bone charm and horned skull, with the two gate posts at the north and south ends of the picture. It fills the image height; the wall ends on its top and bottom edges in plain palisade logs at full height so it joins the plain side wall. |
| `palisade-side-strip-a/b` | 32 × 448 | A **north to south palisade** drawn as one vertical band, the width of one tile. Upright sharpened logs in two staggered rows so the band reads as a thick wall, rope lashings, a few charms. **Seamless top to bottom**: the bottom edge continues into the top edge, with no seam, no log cut in half at the wrap, and no feature that marks the join. The 14 slices are cut from it later, so no single feature may repeat more often than once per slice. Drawn as a single band that fills the image height; draw 4 such bands side by side with wide magenta gaps, each a different variant of the same wall. |
| `palisade-broken-side-strip-a/b` | 32 × 448 | The same wall **after the raid** (matches `palisade-broken-*.png`): charred, snapped stakes at different heights, a few leaning, some fallen across the foot of the wall, torn lashings, embers and ash. Still a barrier, never an open gap. **Seamless top to bottom** as above, a band the width of one tile that fills the image height, 4 bands side by side with wide magenta gaps. |
| `cliff-end-a/b` | 32 × 32 each end | A short length of `cliff-face.png` whose **two ends are rounded**: the rock face tapers and curls back into the ground, as a ledge does when it stops, with a little rubble and grass at the foot. Same rock, moss and brown earth as `cliff-face.png`. Draw one piece about 6 tiles long, level, centred, with room on both sides. |

## B. Ground textures (opaque, full-bleed)

Square, fills the whole image, **seamless on all four edges** (nothing is cut off at an edge, and the
left edge continues into the right edge, the top into the bottom). A flat top-down ground texture, no
horizon, no perspective, no single focal object. Light from the upper left, soft.

| File | Content |
| --- | --- |
| `tex-mountain-a/b` | Replaces today's `tex-mountain.png`, which is many small high-contrast peaks. **Two or three large ridges** running across the image at a slant, each with a long shadowed face on the lower right and a lit slope on the upper left, with a few scree slopes between them. **Lower contrast** than the reference: grey-brown rock, soft shadow, so a whole band of mountain reads as one mass. It is also sampled mirrored, so it must still read well flipped. |
| `tex-deep-sea-a/b` | Open sea: **dark blue water** with soft, broad wave crests in a slightly lighter blue, a few fine white foam flecks, and no ground, pebbles or stones showing through. Calm and deep, darker and bigger-scale than `tex-water.png` (the shallow river). |
| `tex-highland-grass-a/b` | Silverpine's ground: **cooler, shorter grass** than `tex-grass.png`, blue-green with grey-green moss patches, a few small grey stones and pine needles. Same drawing style as `tex-grass.png`. |
| `tex-wet-meadow-a/b` | The Mistfen basin's ground: **damp, dark green grass** with small shallow puddles that reflect the sky, a few reed tufts, and darker mud patches. Same drawing style as `tex-grass.png`. |

The ground textures `tex-forest.png`, `tex-pines.png` and `tex-grass.png` are not redrawn: they have a
flat seam on their middle cross (row and column 128, left by the old half-offset blend), so only the 16 px
around those two lines are repainted (`tools/overworld-canopy-seam-repair.py`).

## C. Animation frames (sprites on magenta)

Each loop is drawn as **one sheet**: all frames side by side in a single row on one magenta canvas, on a
common baseline, the same size, evenly spaced with magenta gaps, so they can be cut apart. The last
frame must lead smoothly back into the first.

| File | Final size | Content |
| --- | --- | --- |
| `fire-tall-sheet-a/b` | 44 × 55 each, 4 frames | A flame loop in the look of `fire-a` and `fire-b` (orange body, yellow core, red tips, a few sparks): the flame licks upward, leans, shrinks and flares across the four frames. |
| `fire-low-sheet-a/b` | 44 × 47 each, 4 frames | The same in the look of `fire-c` and `fire-d`: a lower, wider bed of flame. |
| `waterfall-frame-1..3` | 144 × 132 each | Edit the reference `waterfall.png`: **identical rocks, trees, outline and framing**, only the falling water, foam and splash move. One image per frame. |
| `tex-water-frame-1..3` | 256 × 256 each | Edit the reference `tex-water.png`: **identical stones and colours**, with the ripples moved downstream by a quarter of the way to the next ripple. One image per frame. Seamless. |

## D. Markers (sprites on magenta)

| File | Final size | Content |
| --- | --- | --- |
| `cache-a/b` | 28 × 24 | A **supply cache**: a leaf-wrapped bundle tied with cord, plain and quick to read at a glance, with a warm tan and green palette. |
| `offering-a/b` | 30 × 26 | The Silverpine offering: **a small carved stone bowl** holding a few red berries, with a pale feather laid across it. |
| `glint-sheet-a/b` | 24 × 24 each, 4 frames | A discovery spot: a **soft gold glint** that blooms and fades, a small four-point sparkle with a faint glow, growing from a pinprick to full size and back to nothing across the four frames, centred in each cell. |

## Cutting and sizing

`tools/overworld-art-pass-process.py` keys the magenta (min(r, b) − g) with the edge
decontamination used by the earlier batches, cuts each sprite by connected blob, trims to its box and
resizes it with Lanczos to the final size above. A texture is the whole generation scaled to the 256 px
period (the generations come out seamless; the `tex-water-frame-*` wraps are healed with a 10 px mirror
blend). The palisade side bands become 14 slices of 32 × 66 (intact) and
32 × 78 (broken); slice `i` is the band's rows `32 i` to `32 i + 66` (or `+ 78`) with the band wrapping,
so slice `i + 1` placed one tile row lower lines up exactly with slice `i`.
