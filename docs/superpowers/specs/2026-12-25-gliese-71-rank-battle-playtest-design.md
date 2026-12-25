# GLIESE-71: playable test of the 2.5D two-squad battle

## Why

Today's battle ("Snare, Flank, Loose") is a flat rectangle over a landscape painting. The owner wants
a 2.5D battle that borrows from Unicorn Overlord and picked "Bait the ranks": two squads in ranks on a
tilted stage, real time, with the player controlling Grik. This PR builds a playable test behind the
`?battleTest=` dev link so the feel can be judged before anything live changes.

**Not in this PR:** live encounters, `SnareBattleScene`, saves, Nerve and big moves, order picking,
damage to allies, shields, new art, new sounds, story text. GLIESE-72 to GLIESE-76 cover them and wait
for the owner's verdict on this test.

## Approaches considered

1. **New rules module and scene beside the old ones (chosen).** The test cannot disturb the live fight,
   and the full swap later deletes one folder and one scene.
2. Extending `core/snare-battle` and `SnareBattleScene` with a mode. Free running and rope loops share
   almost nothing with fixed spots, so every function would branch.
3. A 3D renderer. A fixed camera over a painted stage does not need one.

## Shape

- `core/rank-battle/`: pure rules, tuning, and the test fights. No Phaser, no pixels, no camera: a
  position is a side, a lane and a rank, and an attack in flight is a 0–1 progress.
- `phaser/battle-stage.ts`: the pure floor-to-screen projection (floor x −1..1, depth 0..1 → screen
  x, y, scale), with no Phaser import so it can be tested in node.
- `phaser/scenes/RankBattleScene.ts`: draws the state, reads keys, plays sounds, publishes the HUD.
- `tools/rank-battle-sim.ts`: scripted players over the pure rules.
- Dev link: the `?battleTest=` parser accepts the new ids and `BootScene` opens the matching scene.
- HUD: the existing `BattleHud`. `HudBattleActive` gets one optional field for this battle (snares
  carried, snare slots, refill progress); when present the HUD shows snare pips and this battle's
  control hint. Without it the HUD is unchanged. New strings in en, ja and zh-Hant.

## Rules and starting numbers

Each side has 3 lanes (near, middle, far) × 2 ranks (front, back).

**Grik**

- Steps one spot per press, with one press buffered. A direction held for 300 ms then repeats every
  160 ms, so a tap moves one spot. He counts as standing on the new spot at once; only the picture
  glides. He cannot enter a spot held by an ally or a beast.
- Standing still for 300 ms starts throwing, then one spear every 600 ms. A step puts the next spear
  at least 300 ms off and never brings it sooner.
- Space leaves a snare on his spot. He carries 3; one returns every 4 s. A snare lasts 2 s, so it has
  to be timed to an attack. One snare per spot.
- Being hit staggers him for 500 ms: no steps, snares or throws.
- Potion (Q) and flee (Esc) work as in the live battle.

**Who can be hit.** A foe is open when it is in the front rank, or when no living foe stands at home in
front of it in its lane. A foe that is held, or out on the hunters' side, is open and does not cover
its lane.

**Grik's target**, in order: the foe the player pinned (E or a click on its plate); a held foe in
another lane; the first open foe in his own lane; the open foe in the nearest lane. Only an open foe
can be pinned: a click on a covered one does nothing. The pin clears when its foe is no longer open,
and when a snare catches a beast, so spears go to the held one by themselves.

**Damage.** A spear does Grik's attack. A hit on a held foe from any lane other than the one it is held
in is a flank and does ×3.

**Foes**

- An attack picks Grik's spot when its wind-up starts and lights up every spot it will hit until it
  lands. Wind-ups start at least 700 ms apart, and only one beast is out of its rank at a time.
- Lunge (wolf) hits that spot. Charge (thornback boar) hits both spots of that lane.
- The beast then runs over. Grik is hit if he still stands on a lit spot when it arrives. If he does
  not, and an unsprung snare lies on a lit spot, the beast is held on that spot. Otherwise it stands
  there for its recovery and runs home. A beast that hits him springs straight back, so the two never
  share a spot.
- Held: it does nothing until the hold ends, then runs home and starts its normal wait.
- Spit (mist toad, back rank) lands on the spot after the wind-up. The toad never leaves its rank and
  never triggers a snare. It waits to wind up unless Grik has a neighbouring spot that is neither
  taken nor lit, so a spit can always be stepped off.
- The foe that has been ready longest winds up first.

| Foe            | HP  | Attack | Wind-up | Damage | Interval | Recovery | Held  |
| -------------- | --- | ------ | ------- | ------ | -------- | -------- | ----- |
| forest-wolf    | 100 | lunge  | 900 ms  | 4      | 2800 ms  | 700 ms   | 3.5 s |
| thornback-boar | 150 | charge | 1100 ms | 9      | 3800 ms  | 1000 ms  | 3.0 s |
| mist-toad      | 40  | spit   | 1000 ms | 4      | 3000 ms  | –        | –     |

**Drogg** stands in the back rank of the far lane, is never targeted, and shoots every 1200 ms for 3:
the held foe first (×3, as for Grik, when his lane differs), otherwise a back-rank foe even if it is
covered, otherwise the nearest open foe. He uses his existing field picture with a small recoil.

**Fights**

- `ranks-wolves`: wolves in front near and front far; Drogg; Grik 24 HP, attack 4.
- `ranks-mixed`: boar front middle, wolf front near, toads back middle and back far; Drogg; Grik 28 HP,
  attack 5, 3 potions.
- `ranks-alone`: wolves in front near and front far; no ally; Grik 24 HP, attack 4.

The simulator settled the numbers. Only the wolf's HP moved, from 60: at 60 a player who stood still
won `ranks-wolves`, and a baiting player finished it in under 10 s.

## Stage

- The backdrop is the existing battle backdrop, sky and ground placed so the horizon sits 41% down.
- Twelve floor tiles are drawn as projected quads: ours green, theirs red, lit spots pulsing amber
  that fills over the wind-up, a set snare in gold.
- The floor is deep enough to keep the lanes apart; fighters shrink less than the floor does, so the
  far lane stays readable.
- Fighters stand on their spot, scaled and layered by depth, with a ground shadow. The near lane is in
  front. A held beast must read clearly among the hunters: a rope coil and a time ring, no tint. A
  beast standing one lane in front of Grik, in his rank, turns faint.
- A foe winding up crouches and shivers (no shiver with reduced motion) under an amber "!".
- Damage numbers rise steadily, and one popped while the last still shows starts under it.
- The camera eases in about 6% on a sprung snare and back out when the hold ends. It respects the
  reduced-motion preference.
- The summary ignores Continue for 500 ms after the fight ends, so a late Space does not skip it.
- The stage fits between the HUD bands at 1280×720 and at the 640×360 minimum.

## Done when

- The simulator, at least 200 runs per fight: a player who stands still loses every run; one who baits
  with 250–400 ms reactions wins every run with a median of 10 to 30 s and is never hit; baiting is at
  least 1.5 times faster than stepping away without snares.
- Unit tests cover the rules above, the projection and the dev-link ids. One e2e test opens a fight.
- Lint, type check and the existing suites stay green, and no live battle file changes behaviour.
