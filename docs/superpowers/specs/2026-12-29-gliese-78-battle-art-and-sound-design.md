# GLIESE-78: the finished art and sound in the two-squad battle

**Ticket:** [GLIESE-78](https://app.plane.so/cwchanap/browse/GLIESE-78/), "Put the new stages, ally animations, effects and sounds into the two-squad battle"
**Builds on:** GLIESE-72 (the live battle), GLIESE-73, 74 and 77 (art, PR #109), GLIESE-75 (sound, PR #108). All are merged.
**Plan:** [2026-12-29-gliese-78-battle-art-and-sound.md](../plans/2026-12-29-gliese-78-battle-art-and-sound.md)
**Mockup:** seven screenshots, attached to the ticket

## Goal

The battle stops using stand-ins. Each fight opens on the painting of its place, allies move, and every
action has its own picture and sound. The rules, numbers and controls stay as they are.

## In scope

- The five stage paintings, one per place, and the removal of the three old backdrops.
- Idle, attack and big move clips for Borak, Drogg and Lirra.
- The eleven effect images and the nine sounds.

## Out of scope

- New or retouched art, sound or battle music.
- Damage, timing, controls, save data and Rust code.
- The unused images left in the `snare-battle` folder, and loading each stage only when it is needed.
- Gamepad, renderer fallbacks and other hardening.

## Stages

A typed table in `content/rank-battle.ts`, next to the packs, gives each of the 22 encounters its stage.
Today the stage comes from the map, and the overworld is one map, so the map cannot tell the marsh from
the ridge.

| Stage              | Encounters                                      |
| ------------------ | ----------------------------------------------- |
| Wildwood clearing  | Dream wolf, four Wildwood packs, Thornback boar |
| Mistfen marsh      | Five Mistfen packs                              |
| Silverpine ridge   | Four Silverpine packs, Boar King                |
| Sundrop on fire    | Three raid packs, captain                       |
| Old tunnel         | Two tunnel packs                                |

- The painting is cut once, at row 590 of 1440, into scenery and ground. That line sits where today's
  horizon sits, so the lanes do not move.
- Only the encounter `dream-wolf` gets a colour grade, the existing dream light. The battle no longer asks
  the field's lighting, so the raid's red grade comes off: the fire is already in the painting. The field
  keeps its lighting.
- The battle accepts only the 22 known encounter ids. An unknown id is an error when the fight starts, never
  a default stage.

## Allies

An ally's clip has two halves: a wind-up (frames 1 and 2) and a release (frames 3 and 4).

- **Attack.** The rules already know when an ally shoots next, so the scene starts the wind-up 200 ms
  before that moment. The shot itself starts the release half and leaves from the hand. The picture
  follows the rules, so no timing changes.
- **Big move.** The rules apply it at the key press, as today. The ally winds up in 100 ms, and the blow
  lands under 200 ms after the press. Everything the press caused lands with the blow: numbers, hit flashes,
  falls, the Boar King's rage and their sounds. The section "A big move that lands late" says how.
- A big move replaces an attack clip that is playing. A shot can still fall due during it. Then the ally
  shows the attack's release pose on the frame that launches the shot, and the big move's clip goes on from
  where it would have been. The shot leaves from the hand with its own sound, and the blow lands on time.
- The old kick-back of the still picture goes.

## Effects

Each effect's file, frame size and placement point live in one table with the other battle effects.
The placement points come from the art brief.

| Moment                                 | Picture                                                              |
| -------------------------------------- | -------------------------------------------------------------------- |
| Snare set                              | Set snare, flat on its tile until it springs or fades                |
| Snare catches a beast                  | Spring on the snare's spot, then today's rope coil round the beast   |
| Beast breaks free                      | Snap round the beast, as wide as the coil it replaces                |
| Captain tears a set snare              | Snap on the snare's own spot, at the snare's size                    |
| Toad attacks                           | The spit flies during the last 200 ms of the wind-up, then splashes. If the toad dies first, the spit goes too |
| Ally attacks                           | Drogg's arrow points along its flight; Borak's axe and Lirra's pouch spin |
| Arrow rain                             | Three arrows on every living foe, a moment apart                     |
| Lirra's big move                       | Leaves and light round Grik                                          |
| Shield stops a throw                   | Cold steel spark                                                     |

Grik's spear, the rope coil, the hit sparks and the dust stay. The dust still marks the ground slam, the
Boar King's rage and the captain's last blow.

## Sounds

| Sound              | Plays when                                                         |
| ------------------ | ------------------------------------------------------------------ |
| `snare-set`        | Grik sets a snare                                                  |
| `snare-spring`     | A snare catches a beast                                            |
| `snare-break`      | A held beast breaks free, or the captain tears through             |
| `shield-glance`    | A shield stops a throw                                             |
| `drogg-bow`        | Drogg's normal shot leaves the bow                                 |
| `drogg-arrow-rain` | Drogg's big move is called; its thuds land with the arrows         |
| `borak-axe`        | Borak's axe hits the ground, when the blow lands                   |
| `lirra-heal`       | Lirra's big move is called                                         |
| `nerve-ready`      | Nerve rises to 3, the price of a big move, with an ally in the fight |

- One batch of events plays each sound once, so an arrow rain on four foes is one sound. A big move's own
  sound stands in for the normal hit sound. A foe that falls to it still plays the fall sound, on the blow.
- Borak's and Lirra's normal throws stay silent, as today. GLIESE-75 made no sound for them.
- The other battle sounds stay, including the roar on the captain's last blow. The start, victory, defeat,
  flee and potion sounds do not come from fight events, so they stay where they are.

## A big move that lands late

The rules can end the fight at the key press, and today the scene stops drawing in that same frame. So the
scene needs these rules of its own:

- The press starts the clip, and `drogg-arrow-rain` or `lirra-heal`. The rest of that batch of events waits
  as one landing.
- Landings run on the scene's own frame clock, not the fight clock, which stops when the fight is won. They
  do not use Phaser's delayed calls, because the test double runs those at once and would hide a timing bug.
- A landing knows which foes it hits. Until it lands, any later hit, rage or fall on those foes waits behind
  it and then shows in the rules' order, with its own usual sound. An arrow already in the air can kill a foe
  one frame after the press, and its fall must not come before the blow. Everything else goes on as usual.
- Those foes look as they did before the press until the blow. One that is dead still stands, and the Boar
  King does not take his rage colour early.
- If the fight is over while a landing waits, the scene keeps drawing but takes no more steps, orders,
  potions or flee.
- The blow and the end of the fight are two moments. After the landing, the number and the fall stay on
  screen for the existing 500 ms impact hold, with the battle HUD still up. Then comes the summary, the
  return to the field, or the restart of a test fight, once. A fight that already has this hold on its way
  back to the field does not get a second one.
- The HUD's plates and health bars change at the press. The bars already take 220 ms to slide, so they arrive
  with the blow.

## Architecture

- **The rules report more, and decide nothing new.** No number or decision reads these additions, so the
  simulator's results stay the same:
  - a broken-snare event with the foe, the snare's spot, and whether it held a beast or was only set;
  - the ally's name on each shot and on the event that announces it;
  - a mark on the strike that is the captain's last blow, which the scene guesses today from six lit spots.
- **`RankBattleScene` hands its drawing out.** It is almost 1,300 lines and would keep growing. Three
  small modules in `phaser/` take a concern each: the stage painting (the existing `battle-backdrop.ts`),
  the allies, and the effects. The scene keeps the input, the fight loop, foes, Grik and the HUD.
- **Sounds are a plain function.** It takes a batch of fight events and a little context: Nerve before and
  after, whether an ally is in the fight, and whether the batch is a big move's landing. It returns the sounds
  to play. It has no Phaser in it, so a unit test can check every action.
- **Data stays with data, in one place.** The stage table sits with the encounters. Hand points join the
  allies' existing sheet entry. Effects join the existing battle effects table with their placement point and
  speed, and the loader and the animations both read that table. The nine sounds are already registered and
  loaded.
- **The cut stays plain math.** The existing slicing helper in `battle-stage.ts` changes to the single cut,
  and the painting module uses it.

## Two small changes the bright stage needs

The old backdrop was dark. The Wildwood ground is bright, and there the foes' lane lines have a contrast of
only 1.4 to 1 and the Nerve label 2.9 to 1.

- Tile outlines get a thin dark edge, like the other marks in the battle.
- The Nerve label gets the text shadow that the control hint beside it already has. This is the only HUD
  change, and nothing moves.

## Trade-offs

- **All five stages load at the start,** as the ticket asks. The download is about 0.7 MB smaller than
  today's three backdrops, but the paintings take about 74 MB of graphics memory, up from about 13 MB.
  That is fine on a desktop. Later chapters will need loading per place.
- **The snare springs on its own spot, and the beast stands about 40 px to its right.** Moving the snare
  to the beast would push its flag onto the foes' side.
- **The big move lands a moment after its key.** Showing the number at once would put it before the axe.
