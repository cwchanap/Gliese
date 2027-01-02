# GLIESE-78: the finished art and sound in the two-squad battle (plan)

**Ticket:** [GLIESE-78](https://app.plane.so/cwchanap/browse/GLIESE-78/)
**Design:** [2026-12-29-gliese-78-battle-art-and-sound-design.md](../specs/2026-12-29-gliese-78-battle-art-and-sound-design.md)
**Size:** one PR, five steps. The game works after every step, and the full unit suite passes at every gate.

## Before it starts

- Everything that blocked the ticket is merged.
- Pull the DVC assets. The new images and sounds are already published, so the PR uploads nothing to DVC.
- Save the simulator's full output from `main`. Its runs are seeded, so the last step can compare it
  line for line.

## Steps

- [ ] **1. Stages.** Add the stage table for the 22 encounters, load the five paintings, and move the
      painting code out of the scene into `battle-backdrop.ts`. Change the slicing helper in `battle-stage.ts`
      to the single cut, and allow only known encounter ids into the battle. Give the tile outlines their dark
      edge and the Nerve label its shadow. Remove the three old backdrops: their code, DVC pointers, ignore
      entries, their sizes in the Phaser test double, the check in `tools/validate-heroic-ui-art.ts`, and
      their names in the DVC list in `CLAUDE.md`.
      _Gate: a scene test opens all 22 encounters and checks both halves of the painting and the dream-only
      light against the ticket's groups, written out in the test. It replaces today's test by map. Also tests
      of the cut on a 2560×1440 painting and of an unknown id. Nothing refers to the old backdrops._
- [ ] **2. Fight events.** Add the broken-snare event, the ally's name on shots and their event, and the mark
      on the captain's last blow.
      _Gate: rule tests, with the broken snare in both cases; the simulator's output is unchanged._
- [ ] **3. Allies.** Load the ally sheet. Add the ally module with idle, wind-up and release, the hand points,
      and the late landing of a big move.
      _Gate: scene tests, frame by frame:_
      - _A shot appears on the release frame, and nothing of a big move shows before the blow._
      - _Arrow rain leaves a wolf at 2 HP and an arrow in the air kills it one frame later: the rain's number
        comes first, then the arrow's number and one fall. Other foes are not delayed._
      - _Arrow rain takes the Boar King past half health: his colour, roar and shake wait for the blow._
      - _Drogg's shot falls due one frame after his big move is called: one arrow from the hand on the release
        pose, one bow sound, and the rain still lands on time._
      - _A big move that wins has a frame with the number and the fall while the battle HUD is still up, and
        then exactly one exit. Input in between does nothing. This runs on a Silverpine win and on
        `dream-wolf` as a test fight._
- [ ] **4. Effects.** Add the eleven images to the effects table with their placement points and speeds, and
      the effects module that draws them.
      _Gate: scene tests that each moment in the design's table shows its own image at its own placement
      point. They include both snaps, the spit's flight, and a toad that dies during it. The art check reads
      stage and effect names and sizes from the runtime tables._
- [ ] **5. Sounds and docs.** Add the function from events to sounds and use it for every fight event. Update
      `CLAUDE.md` (assets, battle, light) and the art brief's line about integration.
      _Gate: a test of every action's sound. It includes one sound for several foes, a big move's landing
      without the hit sound, Drogg's bow when two allies shoot in the same frame, and the captain's roar._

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
| Hand on the release frame, in the sheet's 192 px cell | Borak (176, 105), Drogg (150, 100), Lirra (161, 106) |

## Acceptance (automated, run by an agent)

The browser checks use the browser MCP or a Playwright script on the `?battleTest=<encounter id>` link.
One browser platform is enough, because nothing here is specific to macOS or Windows.

- [ ] **Stages:** the scene test of all 22 encounters passes. In the browser, one fight per stage shows that
      stage's painting. Only the dream wolf has a colour grade.
- [ ] **Visual parity:** screenshots of one fight on each stage at 1280×720 match the mockup in stage,
      horizon, ally size and effect placement. Foes, lanes and HUD sit where they sit on `main`.
- [ ] **Small window:** the same five fights at 640×360 show every lane, fighter and lit spot, with nothing
      hidden by the HUD.
- [ ] **Feet:** on every stage, each fighter's contact line is on its spot, checked from the sprites'
      positions as well as in the screenshots.
- [ ] **Allies:** screenshots show each ally in the attack and in the big move. The first frame with an ally's
      shot in the air shows the release frame, and the shot starts at the hand.
- [ ] **Winning big move:** in the browser, a big move that kills the last foe shows its blow, number and fall
      before the summary.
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

- **A winning big move can be cut short.** The rules end the fight at the press, and today the scene stops
  drawing in the same frame. Step 3 holds the end until the blow has landed and been seen.
- **Other hits overlap a big move.** Shots in the air and shots that fall due keep coming while a blow is on
  its way. Step 3's gate tests both cases.
- **The Phaser test double runs delayed calls at once.** A timing test built on them passes without proving
  anything, so the landing runs on the scene's frame clock and the tests step it.
- **Effects can crowd the far lane.** An arrow rain on three foes plus numbers is the busiest moment. If it
  hides the lit spots, draw fewer arrows per foe before shrinking them.
- **Slow frames.** The release is started by the shot itself, not by a timer, so a slow machine shortens the
  wind-up and never shows an arrow before the release.
- **Existing scene tests expect a big move's numbers at once.** They change with step 3.
