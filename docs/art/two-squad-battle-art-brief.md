# Two-squad battle art

GLIESE-73, GLIESE-74 and GLIESE-77 supply the art for GLIESE-78.
Restore the three DVC targets under `public/game/assets/` before inspecting the images.
The art is integrated: the ally sheet, the five stage paintings and the eleven
`battle-effects/` strips are wired into the battle. The original `snare-battle/`
pictures remain for their remaining moments (Grik's spear, the rope coils, the hit
sparks and the stun dust), and the three old battle backdrops are removed.

## Ally sheet

`battle-allies.png` is 768 × 1728. Each row has four 192 × 192 cells, starting at
x = 0, 192, 384 and 576. Each fighter faces right. The soles end on pixel row 187,
so the Phaser origin is (0.5, 188/192). Use `battleAlliesAsset.clips` in
`src/lib/game/content/assets.ts` for the rectangles.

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

Each PNG in `battle-effects/` is a single horizontal strip. Measure placement points
in pixels from the top left of each cell. Keep the same point on the battle spot
throughout a clip so the lift, fall and dispersal play as drawn.

| Effect | Place on the battle spot | Placement |
| --- | --- | --- |
| `snare-set` | (124, 84) | Centre of the open loop. The flag extends to the right. |
| `snare-spring` | (124, 180) | Same loop centre at rest, 96 px lower in the taller cell. The loop rises along x = 124. |
| `spit-splash` | (128, 180) | Base of the splash before the droplets disperse. |
| `arrow-strike` | (80, 307) | Point where the falling arrow sticks. |
| `herb-heal` | (128, 242) | Feet of the fighter surrounded by rising leaves. |

Use the centres of the axe and pouch cells as their spin pivots.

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

#### Set snare and spring

Use the original set ring from the projectile sheet below as a palette reference.
The first pose supplies both `snare-set.png` and the first spring cell. Align their
bottom edges. When packing the frames, centre the loop opening on x = 124,
shortening the tether as needed to keep the red pennant planted.

Create a fantasy video game ground effect, an animated goblin hunter's golden rope trap marker for a forest battlefield in an original JRPG. Four standalone sprites in a 2 by 2 grid on a wide 4:3 PNG. Match the painted pixel art style of the supplied reference, warm yellow highlights on golden braided cord, dark outlines, earthy browns, ivory, and a single accent of red. Top down 3/4 camera. Each game token lies flat in perspective, like a broad horizontal oval. Make this a distinct design from the reference: one simple slender rope oval, with the right end trailing to a little wooden stake with one red cloth pennant. Small ivory toggle and a couple tiny wooden guide pegs. Clean transparent background throughout, no text or borders, no shadow, no floor, no characters. Large transparent gutters around all frames, nothing cropped.
Top left frame: an empty flat open ring on the grass (omit grass), three times wider than tall, one tail to the red-flag peg at right.
Top right frame: the ring springs up a little with a burst of small clods of dirt, the right peg with red cloth stays planted.
Bottom left frame: ring hovers, contracts to half as wide, still a horizontal ellipse connected by a length of golden cord to the right peg. A few earth crumbs fall.
Bottom right frame: the ring is now a very small horizontal ellipse hovering above the center with a straight diagonal tether down to the stationary right peg. No extra decorations. Keep the red cloth on the peg and the peg on the ground in all four frames.

#### Snap

Use `rope-coil-boar.png`.

Landscape 16:9 sheet, precisely 4 columns by 2 rows equal cells. Raised three-quarter view looking down. Same honey and tan two-ply twisted plant fibre rope as reference, ONE loop, no metal. Top row 4 frames of snare springing: (1) open flat horizontal elliptical noose 2.6x wider than tall with small wooden stakes and sliding knot, lying still; (2) noose pops up to knee height in a spray of dirt and loose end is taut; (3) tightens to a smaller loop in midair with dirt falling; (4) cinched narrow tight loop hovering above a couple falling earth crumbs. Bottom row 4 frames of rope snapping: (1) that single taut loop stretching nearly to breaking point (2) loop RIPS in middle, the two severed fraying ends burst apart, spraying straw fibres; (3) two separated curling rope pieces recoil away from each other with cut ends (4) a few small flying rope fragments far apart, most of the rope is gone. Keep each frame separate.

The snap uses only the lower row. The upper row was superseded by the spring above.

#### Projectiles and initial ring reference

Use `rope-coil-boar.png` and `spear.png`.

Square sheet of separate game item sprites, carefully spaced. Top third: ONE large flat oval open snare laid on the ground as in reference, the centre empty and width three times height. One continuous golden tan braided rope loop with sliding knot, small wooden pegs at far left and right. Middle strip: ONE long slim perfectly horizontal arrow, white feather fletching at left, wood shaft, steel broadhead points RIGHT. Bottom third: THREE equally sized separate icons side by side: LEFT a misty bright pale blue magic spit ball with a short vapor tail trailing to its right (flying LEFT); CENTER a little throwing hatchet with a single steel axe head upper right, short leather-wrapped wooden handle lower left; RIGHT a plump tied cinnamon leather herb pouch with green leaves sticking out from drawstring top. Only 5 objects.

#### Spit splash, herb heal and shield block

Use `hit-spark.png`.

Landscape 4:3 sheet, exactly 4 columns by 3 rows of equal square cells. Each row is a smooth 4 frame effect expanding then disappearing. No soft glow or translucent shading. Top row SPIT SPLASH a ball of pale cyan mist bursting on ground: small icy-blue orb hits bottom of cell, bright splash erupts in a crown shape, spreads low into pale blue puffs of mist with droplets, scatter into few tiny bubbles. Middle row HERBAL HEAL: small green leaves sprout at bottom, fresh leaves spiral up in a wide ring around an empty space with bright gold motes, a luminous updraft swirl of more rising leaves with several warm golden star glints, a few drifting leaves and sparkles dissipating high in air. Bottom row STEEL BLOCK: a sharp tiny four-point silver spark in center, an angular starburst of white and bright ice-blue steel blades with electric blue outlines, scattering into a spray of cold metal shards, fading to a few small diamond glints. No actual shield.

For the final splash, use the top row as a reference and regenerate the four poses
with the following prompt. Pack them left to right in reading order.

Edit the four video game pixel art effect sprites in the supplied reference. Keep the same sequence, pale cyan ball of magical mist, crown burst, expanding mist puffs, and a few dissipating droplets, in exactly four separate cells. Correct the bottoms: completely REMOVE the straight brown ground lines or floor below the first three effects. The art must be isolated with fully transparent background all around it. Give each blue form a softly rounded scalloped silhouette on the underside, irregular and organic, a few lobes like the billows of a cloud, outlined with a thin dark pixel contour closely following each curve. No straight horizontal baselines, no dark streaks, no cast shadow, no floor marks, no text. Thick pixel clusters; limited cream, ice blue, medium cyan and steel blue palette. Bright ivory highlights at upper left. Exactly four separate sprites on an invisible 2 by 2 grid in landscape 4:3 format with equal wide transparent gaps and lots of margin. Top left small round ball splatting, top right large tall spiky burst, bottom left wide low cloud of blue puffs and flying droplets, bottom right four scattered small fading droplets.

#### Arrow strike

Use `spear.png`.

One landscape 2:1 row of exactly FOUR tall narrow equal panels without borders. Same straight wooden arrow pointing almost vertically DOWN in each, a little tilted toward lower right, white feather fletching at top, dark steel arrowhead at bottom. An animation of one arrow falling down from above and sticking in ground. Frame 1 arrow high in cell, frame 2 arrow halfway down with two fine descending speed streaks above, frame 3 arrow sticks point into earth at bottom with burst of a few brown dirt chunks, frame 4 arrow is planted at bottom quivering, small crumbs. Keep arrow shaft length consistent. No ground line or surface.
