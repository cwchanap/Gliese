# GLIESE-72: the two-squad battle replaces the live battle (plan)

**Ticket:** GLIESE-72
**Design:** [2026-12-25-gliese-72-two-squad-battle-design.md](../specs/2026-12-25-gliese-72-two-squad-battle-design.md)
**Size:** one PR, six phases. Each phase ends green, so a break is found where it was made.

## Before it starts

- PR #105 (GLIESE-71) is merged. Done on 2026-12-25.
- GLIESE-76 is done: the PR copies its rewritten dream scene, join lines and "why alone" line into
  `story/`.
- The art and sound of GLIESE-73, 74, 75 and 77 are not needed. GLIESE-78 puts them in the battle
  after this PR.

## Phases

The old battle stays live until phase 6, so the game and its tests work after every phase.

- [ ] **1. Rules.** Add the four enemies, shield, enrage, finisher, the still opening, up to two allies
      with orders and big moves, Nerve, and the dream's settings.
      _Gate: rule tests._
- [ ] **2. Packs and allies.** Add the table of 22 packs, keyed by encounter, and the ally table. Point the
      simulator and the dev link at them, each fight at its reference point below, and tune until the
      targets hold. The live map still uses its old fields.
      _Gate: simulator targets._
- [ ] **3. Story.** Bring in the GLIESE-76 lines for all three languages (scenes and talks as story files,
      the five lesson labels as HUD text) and regenerate the story catalog.
      _Gate: strict story check._
- [ ] **4. Battle scene.** Turn the playtest scene into the live one: all seven enemies, no, one or two
      allies, shield, enrage and big moves on screen, order and call keys, today's backdrop for each map
      with its light, and the return to the map after a win, fall, flight, faced fight or scripted loss.
      _Gate: scene tests._
- [ ] **5. HUD.** Ally card for one or two allies, Nerve, plate labels and lesson strip, in three
      languages.
      _Gate: component tests and screenshots against the mockup._
- [ ] **6. Swap and delete.** In one step, the map's encounters take their foes from the pack table, the
      field and the dev link open the new battle, and the old rules, scene, simulator, dev fights, HUD
      parts and strings go. Bring back the two-squad dream lines that 5389732 held back, and with them
      `onComplete: [scene('prologue.why-alone')]` on `heed-mott`: Grik's line only fits a dream with his
      family in it. The effect images stay in DVC; only their unused code entries go. Update
      `CLAUDE.md` and the Notion combat page.
      _Gate: nothing refers to the old battle; type check, lint, unit tests and the full E2E suite pass._

**Other readers of the old encounter shape**, which change with the swap: the map's quest pins, the
journal's enemy name, the battle music, the scripted-loss event, the field's list of battle commands, and
the test that counts quest targets. A pack counts for a quest or a pin when any of its foes match. The
first foe gives the name and the music. Enemy ids in packs are typed, so a wrong one fails the type check.

## Simulator targets

Each encounter is played 200 times from its reference point, once for each kind of player. The captain has
his own row. Packs that can be met before the ally joins are run both with and without the ally.

- Every player opens with one step, so the clock always runs. The simulator counts its own frames and
  stops a fight after 3 simulated minutes.
- A target without a result fails the check. So does a fight that runs out of time, except the dream
  row that expects it.
- Nobody drinks a potion.

| Player                         | Target                                                        |
| ------------------------------ | ------------------------------------------------------------- |
| Starts, then stands still      | Never wins                                                    |
| Baits, 250 to 400 ms reactions | Wins every run and is never hit                               |
| Baits, median time             | 10 to 30 s; Boar King 40 to 75 s                              |
| Only dodges, outside the dream | Wins, at least 1.5 times slower than baiting, 1.3 with a toad |
| Only dodges, in the dream      | No win in 3 minutes, and the wolf never drops below 70 health |
| Baits and calls the big move   | Faster than baiting alone with Drogg; never slower with Lirra |
| Anyone against the captain     | Falls within 30 s                                             |
| Baits, in the dream            | Nerve pays for a call before the wolf falls, in 95% of runs   |

**Reference points.** The balance promise covers the first visit along the story road, with the earlier
packs beaten and only the gear from quests. Level, health and attack come from the XP and the gear through the game's
own stat code. Late returns with better gear are outside the promise.

| Encounters                                | Objective                      | XP before each fight | Gear                    |
| ----------------------------------------- | ------------------------------ | -------------------- | ----------------------- |
| Dream wolf                                | `face-the-wolf`                | 0                    | none                    |
| Wildwood: mouth, climb, crossing, cave    | `meet-lirra-forest` alone, `read-boar-signs` with Lirra | 0, 4, 8, 12 | amulet, practice spear |
| Thornback boar                            | `defeat-thornback-boar`        | 16                   | amulet, practice spear  |
| Mistfen: entry, curve, reeds, pool, gate  | `meet-lirra-mistfen` alone, `gather-moonmoss` with Lirra | 28, 32, 36, 42, 46 | amulet, practice spear |
| Silverpine: corridor, bridge, falls, terrace | `meet-drogg-north-gate` alone, `track-the-boar-king` with Drogg | 56, 62, 68, 74 | amulet, practice spear |
| Boar King                                 | `defeat-boar-king`             | 80                   | amulet, practice spear  |
| Raid: lane, street, forge                 | `repel-the-soldiers`           | 110, 120, 130        | amulet, hunter's knife  |
| Captain                                   | `charge-the-captain`           | 140                  | amulet, hunter's knife  |
| Tunnel: threshold, core                   | `climb-to-the-ridge`           | 140, 149             | amulet, hunter's knife  |

## Acceptance (automated)

- [ ] E2E: Grik walks into the dream wolf with the key held down. The board stays still with _Step to
      begin_ and with Borak and Drogg in place. The test then follows only what the screen says: a step,
      the first catch, each lesson step in turn, and a call that spends Nerve.
- [ ] E2E: winning, falling and fleeing in the dream all move the story on.
- [ ] The dev link to the dream wolf gives the same fight as the live one: both allies, 1 Nerve, the lesson,
      the half-health rule and no orders. Restarting it never writes a save slot.
- [ ] E2E: a trial fight with Lirra: change the order, fill Nerve by baiting, spend it, win, and return
      to the field with XP and loot.
- [ ] E2E: a raid pack counts two soldiers, and the captain ends in the scripted loss and its scene.
- [ ] E2E: Potion, Flee and next target work by key, and a fled pack stays off Grik as today.
- [ ] A scripted keyboard player finishes the prologue from the dream to the ridge with only the new
      battle.
- [ ] Screenshots of the six mockup states at 1280×720 and 640×360 match the mockup's layout, and the
      Japanese and Traditional Chinese HUD text fits.
- [ ] The simulator targets above hold for every encounter.
- [ ] A search for the old battle's names finds nothing in `src`, `tools` or `tests`.

One browser platform is enough. Nothing here is specific to macOS or Windows.

## Risks

- **The dream teaches a lot at once.** It has five steps and two helpers. The strip lights one step at a
  time, and the calls stay grey until Nerve can pay for one.
- **Raid without an ally.** Two shielded soldiers against Grik alone is the hardest fight to balance.
  In the trial run a baiting player takes 14 s and one who only dodges 85 to 98 s. If that drags in
  play, soldier health drops first.
- **Tests that win by waiting.** Some E2E tests win a wolf fight by standing still. The new battle never
  allows that, so they need a small helper that plays the bait.
- **Length.** About 20 fights at 10 to 30 s adds up to 5 to 8 minutes of fighting in the prologue.
