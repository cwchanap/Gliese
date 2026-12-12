# Grik facings art brief (HPA-1079)

On the overworld Grik only has right-facing art: his block in
`public/game/assets/animation-pack.png` (top-left 768 × 768, 4 × 4 cells of 192 px; rows idle,
walk, attack, dead) faces the viewer's right. The field mirrors it for left; this brief adds the
frames for walking up and down. Generated with Codex image generation on the owner's Mac, with the
hero block as the reference image.

## Deliverable

`public/game/assets/hero-facings.png`, 768 × 576: a 4 × 3 grid of 192 px cells on a transparent
background (a DVC file target, like the other top-level sheets).

| Row | Frames | Pose |
| --- | --- | --- |
| 0 | 0..3 | Walk down, toward the viewer: legs alternating, spear upright at his side as in the idle |
| 1 | 0..3 | Walk up, back to the viewer: the same loop from behind; hair tie, feather, satchel strap and spear visible |
| 2 | 0..3 | Idle up, back to the viewer: gentle breathing, like the idle row |

## Style

- The same Grik as the reference: young goblin hunter, green skin, long pointed ears, messy dark
  hair tied back with a single feather, fur-trimmed leather vest, wrapped forearms, small satchel,
  bone-tipped spear.
- Chunky SNES-era pixel art, 3/4 top-down JRPG view, dark 1 px outline, soft drop shadow under
  the feet, the reference's palette and pixel density.
- Same size as the reference (about 115 px wide, 148 px tall in a 192 px cell), centred, feet
  on the foot line (y 184 to 187) in every cell.
- Raw generations are drawn on a flat pure magenta (#FF00FF) background, no grid lines, labels,
  text or ground plane; nothing touches the image edge.

## Processing

Key on magentaness (min(r, b) − g), slice the raw sheet by connected blob (sprites overhang the
raw grid), scale every frame by one factor so Grik matches the idle's height, then bottom-align
each frame on the foot line and centre it horizontally, so the loops do not jitter.
