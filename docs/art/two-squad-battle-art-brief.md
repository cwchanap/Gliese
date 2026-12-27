# Two-squad battle art

GLIESE-73, GLIESE-74 and GLIESE-77 supply the art for GLIESE-78.
Restore the three DVC targets under `public/game/assets/` before inspecting the images.
The original Snare effects and backgrounds stay in place until integration.

## Ally sheet

`battle-allies.png` is 768 × 1728. Each row has four 192 × 192 cells, starting at
x = 0, 192, 384 and 576. Each fighter faces right with the soles at y = 187 within
the cell. Use `battleAlliesAsset.clips` in `src/lib/game/content/assets.ts` for the rectangles.

| Ally | Idle y | Attack y | Big move y | Big move |
| --- | ---: | ---: | ---: | --- |
| Borak | 0 | 192 | 384 | Ground slam |
| Drogg | 576 | 768 | 960 | Arrow rain |
| Lirra | 1152 | 1344 | 1536 | Herb heal |

Launch the separate projectile on the third attack frame (index 2). Borak keeps his
large axe. Drogg also releases his arrow fan on the third big move frame. The fourth
frame shows Borak's impact and Lirra's brightest healing light.

## Stage paintings

The five JPEGs in `battle-stages/` are `wildwood.jpg`, `mistfen.jpg`, `silverpine.jpg`,
`sundrop.jpg` and `tunnel.jpg`. Each is 2560 × 1440. Split at y = 590 (41% rounded)
for the raised view. Keep fighters on the open lower plane and leave the bottom
quarter for the HUD. The night raid and tunnel lighting are baked into the paintings.

## Effects

Each PNG in `battle-effects/` is a single horizontal strip. Use the centre of the
axe and pouch cells as their spin pivots. The snare and falling arrow include vertical
travel within their cells. Keep the cells aligned through playback.

| File | Cell in pixels | Frames |
| --- | --- | ---: |
| `snare-set.png` | 320 × 144 | 1 |
| `snare-spring.png` | 320 × 240 | 4 |
| `snare-snap.png` | 320 × 240 | 4 |
| `toad-spit.png` | 96 × 96 | 1 |
| `spit-splash.png` | 256 × 192 | 4 |
| `arrow.png` | 96 × 24 | 1 |
| `throwing-axe.png` | 96 × 96 | 1 |
| `herb-pouch.png` | 64 × 64 | 1 |
| `arrow-strike.png` | 160 × 320 | 4 |
| `herb-heal.png` | 256 × 256 | 4 |
| `shield-block.png` | 160 × 160 | 4 |

### Codex image generation prompts

Attach the listed references from `snare-battle/`. Use transparent output.
After generation, slice the frames, resize to the dimensions above and threshold
alpha to 0 or 255 for hard pixel edges.

Make a new Gliese JRPG battle effects sprite sheet. Match the provided artwork in detailed chunky pixel art, crisp dark brown outline, warm directional light from upper left, limited palette, strong contrast and hard pixel edges. Fully transparent background, even between particles, no background, text, borders, floor, cast shadow, characters or UI. Each individual frame must fit in its own cell with wide clear transparent gutters separating all silhouettes and no clipping.

#### Spring and snap

Use `rope-coil-boar.png`.

Landscape 16:9 sheet, precisely 4 columns by 2 rows equal cells. Raised three-quarter view looking down. Same honey and tan two-ply twisted plant fibre rope as reference, ONE loop, no metal. Top row 4 frames of snare springing: (1) open flat horizontal elliptical noose 2.6x wider than tall with small wooden stakes and sliding knot, lying still; (2) noose pops up to knee height in a spray of dirt and loose end is taut; (3) tightens to a smaller loop in midair with dirt falling; (4) cinched narrow tight loop hovering above a couple falling earth crumbs. Bottom row 4 frames of rope snapping: (1) that single taut loop stretching nearly to breaking point (2) loop RIPS in middle, the two severed fraying ends burst apart, spraying straw fibres; (3) two separated curling rope pieces recoil away from each other with cut ends (4) a few small flying rope fragments far apart, most of the rope is gone. Keep each frame separate.

#### Set snare and projectiles

Use `rope-coil-boar.png` and `spear.png`.

Square sheet of separate game item sprites, carefully spaced. Top third: ONE large flat oval open snare laid on the ground as in reference, the centre empty and width three times height. One continuous golden tan braided rope loop with sliding knot, small wooden pegs at far left and right. Middle strip: ONE long slim perfectly horizontal arrow, white feather fletching at left, wood shaft, steel broadhead points RIGHT. Bottom third: THREE equally sized separate icons side by side: LEFT a misty bright pale blue magic spit ball with a short vapor tail trailing to its right (flying LEFT); CENTER a little throwing hatchet with a single steel axe head upper right, short leather-wrapped wooden handle lower left; RIGHT a plump tied cinnamon leather herb pouch with green leaves sticking out from drawstring top. Only 5 objects.

#### Spit splash, herb heal and shield block

Use `hit-spark.png`.

Landscape 4:3 sheet, exactly 4 columns by 3 rows of equal square cells. Each row is a smooth 4 frame effect expanding then disappearing. No soft glow or translucent shading. Top row SPIT SPLASH a ball of pale cyan mist bursting on ground: small icy-blue orb hits bottom of cell, bright splash erupts in a crown shape, spreads low into pale blue puffs of mist with droplets, scatter into few tiny bubbles. Middle row HERBAL HEAL: small green leaves sprout at bottom, fresh leaves spiral up in a wide ring around an empty space with bright gold motes, a luminous updraft swirl of more rising leaves with several warm golden star glints, a few drifting leaves and sparkles dissipating high in air. Bottom row STEEL BLOCK: a sharp tiny four-point silver spark in center, an angular starburst of white and bright ice-blue steel blades with electric blue outlines, scattering into a spray of cold metal shards, fading to a few small diamond glints. No actual shield.

#### Arrow strike

Use `spear.png`.

One landscape 2:1 row of exactly FOUR tall narrow equal panels without borders. Same straight wooden arrow pointing almost vertically DOWN in each, a little tilted toward lower right, white feather fletching at top, dark steel arrowhead at bottom. An animation of one arrow falling down from above and sticking in ground. Frame 1 arrow high in cell, frame 2 arrow halfway down with two fine descending speed streaks above, frame 3 arrow sticks point into earth at bottom with burst of a few brown dirt chunks, frame 4 arrow is planted at bottom quivering, small crumbs. Keep arrow shaft length consistent. No ground line or surface.
