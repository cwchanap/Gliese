# GLIESE-78: the finished art and sound in the two-squad battle

**Ticket:** [GLIESE-78](https://app.plane.so/cwchanap/browse/GLIESE-78/), "Put the new stages, ally animations, effects and sounds into the two-squad battle"
**Builds on:** GLIESE-72 (the live battle), GLIESE-73, 74 and 77 (art, PR #109), GLIESE-75 (sound, PR #108). All are merged.
**Plan:** [2026-12-29-gliese-78-battle-art-and-sound.md](../plans/2026-12-29-gliese-78-battle-art-and-sound.md)
**Mockup:** `battle-art-mockup.html` and seven screenshots, attached to the ticket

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
- Only the dream wolf gets a colour grade, the existing dream light. The raid's red grade comes off the
  battle because the fire is already in the painting. The field keeps its lighting.

## Allies

An ally's clip has two halves: a wind-up (frames 1 and 2) and a release (frames 3 and 4).

- **Attack.** The rules already know when an ally shoots next, so the scene starts the wind-up 200 ms
  before that moment. The shot itself starts the release half and leaves from the hand. The picture
  follows the rules, so no timing changes.
- **Big move.** The rules apply it at the key press, as today. The ally winds up in 100 ms. The damage
  numbers, hit flashes and falls wait for the blow to land, under 200 ms after the press.
- A big move replaces an attack clip that is playing. A shot due in that moment still flies.
- The old kick-back of the still picture goes.

## Effects

Each effect's file, frame size and placement point live in one table with the other battle effects.
The placement points come from the art brief.

| Moment                                 | Picture                                                              |
| -------------------------------------- | -------------------------------------------------------------------- |
| Snare set                              | Set snare, flat on its tile until it springs or fades                |
| Snare catches a beast                  | Spring on the snare's spot, then today's rope coil round the beast   |
| Beast breaks free, or captain tears it | Snap, as wide as the coil it replaces                                |
| Toad attacks                           | The spit flies during the last 200 ms of the wind-up, then splashes  |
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
| `borak-axe`        | Borak's axe hits the ground                                        |
| `lirra-heal`       | Lirra's big move is called                                         |
| `nerve-ready`      | Nerve rises to 3, the price of a big move, with an ally in the fight |

- One batch of events plays each sound once, so an arrow rain on four foes is one sound. A big move's own
  sound stands in for the normal hit sound.
- Borak's and Lirra's normal throws stay silent, as today. GLIESE-75 made no sound for them.
- The other battle sounds stay.

## Architecture

- **The rules report more, and decide nothing new.** The fight adds one event for a broken snare, and its
  shots name the ally who fired. No number or decision reads them, so the simulator's results stay the same.
- **`RankBattleScene` hands its drawing out.** It is almost 1,300 lines and would keep growing. Three
  small modules in `phaser/` take a concern each: the stage painting (the existing `battle-backdrop.ts`),
  the allies, and the effects. The scene keeps the input, the fight loop, foes, Grik and the HUD.
- **Sounds are a plain function** from a batch of fight events to the sounds to play. It has no Phaser in
  it, so a unit test can check every action.
- **Data stays with data.** The stage table sits with the encounters. The clips, hand points and effect
  placements sit with the other assets.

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
