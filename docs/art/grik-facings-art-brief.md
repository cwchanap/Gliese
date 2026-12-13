# Grik facings art brief (HPA-1079)

On the overworld Grik only has right-facing art: his block in
`public/game/assets/animation-pack.png` (top-left 768 × 768, 4 × 4 cells of 192 px; rows idle,
walk, attack, dead) faces the viewer's right. The field mirrors it for left; this brief adds the
frames for walking up and down. Generated with Codex image generation on the owner's Mac, with the
hero block as the reference image.

## Deliverable

`public/game/assets/hero-facings.png`, 768 × 576: a 4 × 3 grid of 192 px cells on a transparent
background (a DVC file target, like the other top-level sheets).

| Row | Pose                                                                                        |
| --- | ------------------------------------------------------------------------------------------- |
| 0   | Walk down, toward the viewer, spear upright at his side as in the idle                      |
| 1   | Walk up, back to the viewer: hair tie, feather, satchel strap and spear visible            |
| 2   | Idle up, back to the viewer: gentle breathing, like the idle row                            |

There is no idle-down row on purpose: standing facing down reuses the side view's `hero-idle` row
in `animation-pack.png`, which already faces the viewer (`heroClipForFacing` in
`src/lib/game/content/assets.ts`).

The walk rows are real walk cycles: the legs swap between frames 0 and 2, like the side view's
walk row. "Left" and "right" below are the viewer's.

| Frame | Walk down (row 0)                                         | Walk up (row 1)                                                 |
| ----- | --------------------------------------------------------- | --------------------------------------------------------------- |
| 0     | Contact: left foot forward, planted, lower; right foot back | Contact: left foot back, nearest the viewer, sole showing; right foot forward |
| 1     | Passing: feet together, right leg swinging forward, body 1–2 px up | Passing: feet together, left leg swinging forward, body 1–2 px up |
| 2     | Contact: right foot forward, planted, lower; left foot back | Contact: right foot back, sole showing; left foot forward       |
| 3     | Passing: feet together, left leg swinging forward, body 1–2 px up | Passing: feet together, right leg swinging forward, body 1–2 px up |

## Style

- The same Grik as the reference: young goblin hunter, green skin, long pointed ears, messy dark
  hair tied back with a single feather, fur-trimmed leather vest, wrapped forearms, small satchel,
  bone-tipped spear.
- Chunky SNES-era pixel art, 3/4 top-down JRPG view, dark 1 px outline, the reference's palette
  and pixel density.
- The same height as the side view's idle in a 192 px cell, feet on its foot line: the lowest
  opaque row is y 187, so each frame's bounding box ends at y 188 (exclusive, the packing's
  `foot_y`). Feet are centred on x 89, the side view's feet centre and the field sprite's x origin
  (a mirrored side-view frame uses x 103, 192 - 89, since Phaser flips across the frame centre).
- The drop shadow is the side view's own, copied from its first idle frame into every cell, so the
  shadow does not change when Grik turns.
- Raw generations are drawn on a flat pure magenta (#FF00FF) background, no grid lines, labels,
  text or ground plane; nothing touches the image edge.

## Processing

Two raw Codex sheets feed the result. The walk rows come from a 4 × 2 sheet (walk down, walk up)
generated in the second round. The idle-up row is the third row of the first round's 4 × 3 sheet
(walk down, walk up, idle up; candidate A of three, made for the superseded #94), whose walk rows
were dropped because their legs did not alternate.

Key hard on magentaness (min(r, b) − g above 40 is background): Codex paints its own shadow in
dark magenta, and a soft key turns it into a heavy reddish smear, so it is dropped and replaced by
the side view's. Slice each raw sheet by connected blob (sprites overhang the raw grid). Scale
each raw sheet by one factor: the side idle's height divided by the median height of all that
sheet's frames (all 8 frames of the 4 × 2 sheet, all 12 of the 4 × 3 sheet, even though only its
idle-up row is used). Then bottom-align every frame on the foot line and centre its feet on x 89,
so the loops do not jitter.
