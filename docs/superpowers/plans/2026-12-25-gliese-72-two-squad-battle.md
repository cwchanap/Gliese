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
      simulator at them, with Grik's level and the gear the quests give him, and tune until the targets
      below hold. The live map still uses its old fields.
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
      parts and strings go. The effect images stay in DVC; only their unused code entries go. Update
      `CLAUDE.md` and the Notion combat page.
      _Gate: nothing refers to the old battle; type check, lint, unit tests and the full E2E suite pass._

**Other readers of the old encounter shape**, which change with the swap: the map's quest pins, the
journal's enemy name, the battle music, the scripted-loss event, the field's list of battle commands, and
the test that counts quest targets. A pack counts for a quest or a pin when any of its foes match. The
first foe gives the name and the music. Enemy ids in packs are typed, so a wrong one fails the type check.

## Simulator targets

200 runs for each encounter but the captain's, which has its own row, at the level and with the quest
gear the player has there. Packs that can be met before the ally joins are run both with and without
the ally.

| Player                         | Target                                                        |
| ------------------------------ | ------------------------------------------------------------- |
| Starts, then stands still      | Never wins                                                    |
| Baits, 250 to 400 ms reactions | Wins every run and is never hit                               |
| Baits, median time             | 10 to 30 s; Boar King 40 to 75 s                              |
| Only dodges                    | At least 1.5 times slower than baiting, 1.3 with a toad       |
| Baits and calls the big move   | Faster than baiting alone with Drogg; never slower with Lirra |
| Anyone against the captain     | Falls within 30 s                                             |
| Baits, in the dream            | Nerve pays for a call before the wolf falls, in 95% of runs   |

## Acceptance (automated)

- [ ] E2E: the dream wolf opens with Borak and Drogg in place and the lesson strip, each step lights in
      turn, a call spends Nerve, and winning, falling and fleeing all move the story on.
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
