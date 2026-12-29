# GLIESE-78: the finished art and sound in the two-squad battle (plan)

**Ticket:** [GLIESE-78](https://app.plane.so/cwchanap/browse/GLIESE-78/)
**Design:** [2026-12-29-gliese-78-battle-art-and-sound-design.md](../specs/2026-12-29-gliese-78-battle-art-and-sound-design.md)
**Size:** one PR, five steps. The game works after every step.

## Before it starts

- Everything that blocked the ticket is merged.
- Pull the DVC assets. The new images and sounds are already published, so the PR uploads nothing to DVC.
- Save the simulator's full output from `main`. Its runs are seeded, so the last step can compare it
  line for line.

## Steps

- [ ] **1. Stages.** Add the stage table for the 22 encounters, load the five paintings, and move the
      painting code out of the scene into `battle-backdrop.ts` with the new cut and the dream-only light.
      Give the tile outlines their dark edge and the Nerve label its shadow. Remove the three old backdrops: their
      code, DVC pointers, ignore entries, and the check in `tools/validate-heroic-ui-art.ts`.
      _Gate: a test of the whole stage table; nothing refers to the old backdrops._
- [ ] **2. Fight events.** Add the broken-snare event for both cases and the ally's name on shots.
      _Gate: rule tests; the simulator's output is unchanged._
- [ ] **3. Allies.** Add the ally module with idle, wind-up and release, the hand points, and the big move
      that lands on its blow.
      _Gate: scene tests that a shot appears on the release frame, and that a big move that wins the fight
      still plays out._
- [ ] **4. Effects.** Add the eleven images to the effects table, and the effects module that draws them.
      _Gate: scene tests that each moment in the design's table shows its own image._
- [ ] **5. Sounds and docs.** Add the function from events to sounds and use it for the whole battle. Update
      `CLAUDE.md` (assets, battle, light) and the art brief's line about integration.
      _Gate: a test of every action's sound, including one sound for several foes._

## Starting sizes

These come from the mockup, which uses the battle's real projection. Each is multiplied by the depth scale
of its spot.

| Picture                                         | Size                                           |
| ----------------------------------------------- | ---------------------------------------------- |
| Allies                                          | 200 px cell, the same as Grik                  |
| Set snare, spring, splash, arrow strike, heal   | 0.75 of the file                               |
| Shield spark                                    | 0.6 of the file                                |
| Snap                                            | The held beast's coil width                    |
| Arrow, spit                                     | 0.75 of the file                               |
| Axe, pouch                                      | 0.5 and 0.6 of the file                        |
| Hand on the release frame, in cell pixels       | Borak (176, 105), Drogg (150, 100), Lirra (161, 106) |

## Acceptance (automated, run by an agent)

The browser checks use the browser MCP or a Playwright script on the `?battleTest=<encounter id>` link.
One browser platform is enough, because nothing here is specific to macOS or Windows.

- [ ] **Stages:** a unit test checks all 22 encounters against the ticket's table. In the browser, one fight
      per stage shows that stage's painting. Only the dream wolf has a colour grade.
- [ ] **Visual parity:** screenshots of one fight on each stage at 1280×720 match the mockup in stage,
      horizon, ally size and effect placement. Foes, lanes and HUD sit where they sit on `main`.
- [ ] **Small window:** the same five fights at 640×360 show every lane, fighter and lit spot, with nothing
      hidden by the HUD.
- [ ] **Feet:** on every stage, each fighter's contact line is on its spot, checked from the sprites'
      positions as well as in the screenshots.
- [ ] **Allies:** screenshots show each ally in the attack and in the big move. The first frame with an ally's
      shot in the air shows the release frame, and the shot starts at the hand.
- [ ] **Effects:** screenshots show each of the eleven effects in a running fight, matching the mockup.
- [ ] **Sounds:** a unit test checks that each action asks for its own sound, that an action on several foes
      asks once, and that `nerve-ready` needs an ally. In the browser, all nine sound files load.
- [ ] **Rules unchanged:** the simulator meets all its targets, and its output is identical to the one saved
      from `main`.
- [ ] **End to end:** the full Playwright suite passes, including the dream wolf, the Lirra trial, the raid
      count and the captain's loss. The new checks (stage, big move clip, effect and sound) go into fights
      those tests already open.
- [ ] **Clean removal:** a search for the three old backdrops finds nothing in `src`, `tools`, `tests` or
      `public`. Type check, lint, unit tests, the build and `dvc status` are clean.

The Playwright suite does not run on pull requests, so the agent runs it locally or starts the CI job by hand
on the branch. In CI it last took up to 26 of its 30 minutes, so this PR adds no new long journeys.

## Risks

- **Effects can crowd the far lane.** An arrow rain on three foes plus numbers is the busiest moment. If it
  hides the lit spots, draw fewer arrows per foe before shrinking them.
- **Slow frames.** The release is started by the shot itself, not by a timer, so a slow machine shortens the
  wind-up and never shows an arrow before the release.
- **Existing scene tests expect a big move's numbers at once.** They change with step 3.
