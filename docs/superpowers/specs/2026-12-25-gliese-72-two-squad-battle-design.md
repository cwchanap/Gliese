# GLIESE-72: the two-squad battle replaces the live battle

**Ticket:** GLIESE-72, "Replace the live battle with the 2.5D two-squad battle"
**Builds on:** GLIESE-71 (PR #105), the playable test the owner approved on 2026-12-25
**Plan:** [2026-12-25-gliese-72-two-squad-battle.md](../plans/2026-12-25-gliese-72-two-squad-battle.md)

## Goal

Every fight in the prologue is the two-squad battle. The rope-loop battle is deleted, so the game has
one battle to maintain and tune.

## In scope

- All 22 prologue encounters, with their packs laid out in ranks.
- The four enemies the test did not have: human soldier, Boar King, Sun Crest captain, tunnel crawler.
- Allies beside Grik where the story gives him some: Borak and Drogg in the dream, then one at a time.
  Each has a big move paid for with Nerve, and allies take one order.
- The dream wolf fight as the lesson for the new battle.
- The battle HUD for all of the above, in English, Japanese and Traditional Chinese.
- Deleting the old battle: rules, scene, simulator, HUD parts, dev fights.

## Out of scope

- New art and sound. The swap ships with the ally's field picture, today's backdrop with the map's
  light on it, and today's sounds. GLIESE-73, 74, 75 and 77 make the new ones, and GLIESE-78 puts
  them in the battle.
- Allies being hurt or falling, more than two allies, more than 4 foes.
- Moving Grik with a gamepad. He cannot be moved with one today either.
- Save changes and old-save support. No save field changes.

## Two facts that shape the design

1. **The dream is the only fight with two allies.** The owner chose on 2026-12-25 to have Borak and
   Drogg fight beside Grik there, so the raid feels lonelier later. Today's scene says the opposite
   ("The wolf, you do yourself", "This one's yours"), so GLIESE-76 rewrites it. Every other fight has
   one ally or none.
2. **Drogg's lesson teaches the old battle.** He tells Grik to run a loop round the beast. The new
   words come from GLIESE-76, so that ticket finishes first.

## Rules added to the test's rules

The test's rules stay: 3 lanes by 2 ranks, lit spots, snares, ×3 from another lane.

**Opening.** Every fight opens still, and the player can read the ranks first. This is the "before the
fight" moment; there is no extra screen. Grik's first step starts the clock, and so does fleeing. Until
then nobody throws or attacks, only the order, the target and a potion can be used, and a _Step to
begin_ sign shows under the foe plates. Snares wait for the clock: one set before the first attack lights
up would be gone before the beast lands. A movement key still held from the field does not count as the
first step.

**Enemies.** Starting numbers. They come from a trial run of the simulator, 200 runs a pack, with the
gear Grik really carries on his first visit: Mott's amulet and the practice spear in the trials, the
hunter's knife in the raid and the tunnel (13 to 14 attack). The plan lists his XP and gear for each pack.
The simulator settles the numbers once the real rules are in.

| Enemy                              | HP   | Attack                                  | Damage | Snare                          |
| ---------------------------------- | ---- | --------------------------------------- | ------ | ------------------------------ |
| Forest wolf, Wildwood              | 120  | Lunges at one spot                      | 5      | Holds it 3.5 s                 |
| Forest wolf, Mistfen and Silverpine | 200  | Lunges at one spot                      | 8      | Holds it 3.5 s                 |
| Mist toad                          | 50   | Spits at one spot, never leaves         | 10     | Cannot                         |
| Thornback boar                     | 180  | Charges a whole lane                    | 9      | Holds it 3 s                   |
| Tunnel crawler                     | 210  | Lunges at one spot, quicker than a wolf | 12     | Holds it 3 s                   |
| Human soldier                      | 220  | Rushes one spot behind a shield         | 11     | Holds him 2.5 s                |
| Boar King                          | 1200 | Charges a whole lane                    | 14     | Holds him 3 s, 2 s once enraged |
| Captain                            | 999  | Rushes one spot                         | 30     | He tears through it            |

- **Shield.** A soldier's shield stops every throw, from any lane, while he is in his rank or running.
  It is down while he stands on Grik's side: a moment after a miss, or as long as a snare holds him. A
  stopped throw shows "Blocked".
- **Boar King.** At half health he enrages. From then on he charges twice in a row: he goes home, then
  at once lights the lane Grik is in and charges again. A snare that catches the first charge cancels
  the second.
- **Captain.** He cannot drop below 1 HP. After 25 s on the fight's clock he lights all six spots at
  once, and that blow takes all the health Grik has left, so the scripted loss always comes.

**Allies.** An ally stands in the far back corner, is never hurt, and acts every 1.2 s for 3 damage.
In the dream Drogg has that corner and Borak has the near back corner, so the whole front rank is
Grik's to step along.

| Who             | When                                                              | Big move                                                                       |
| --------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Drogg and Borak | The dream                                                         | Drogg: arrow rain. Borak: ground slam, 40 damage to the beast Grik is fighting |
| Lirra           | Trials one and two, from meeting her until the boar falls or the rest at the pond is over | Heals Grik for 40% of his health                                               |
| Drogg           | Trial three, from the north gate until the Boar King falls        | Arrow rain: 40 damage to every foe, covered or not                             |
| –               | Any pack met before the ally, the raid, the tunnel                |                                                                                |

**Orders.** The same three for every ally: _Held first_ (default), _With Grik_ (his target), _Back
rank_ (even behind cover). A fight always opens on the default. The dream has no order control: with
one wolf every order picks the same target, so orders are taught with Lirra.

**Nerve.** 5 pips, empty at the start of a fight. A snare that catches a foe gives 1, and Grik's first
flank on each held foe gives 1. The big move costs 3. The gauge shows only beside an ally.
Key 1 calls the first ally on the card and key 2 the second, so Drogg is on 1 in both his fights.

**The dream lesson.** After Grik's first step the _Step to begin_ sign gives way to five steps, which
light up in turn: see where it lands, leave a snare, step aside,
strike from another lane, call your family. The wolf stays at half health until a snare has held it.
The fight can end without the last step, and it still counts as done however it ends, as today.

**The dream has its own numbers.** At normal strength Borak and Drogg would kill the wolf during
Grik's first catch, after about 5 s, and he would never get to call them. So there they hit for 1, the
wolf has 140 health and hits for 4, and Nerve starts at 1, which makes the first good bait pay for a call. In a quick
simulation (200 runs, big moves not played) the wolf then has 56 health left after the first catch, and
the fight takes a median of 12 s.

## Packs

F is the front rank, B the back; 1 is the near lane. Every pack but the captain has at least one foe a
snare can hold, so baiting always pays. Packs keep today's size except the two marked +1, which take the XP on offer
in the trials from 106 to 110.

| Encounter                   | Pack                           |
| --------------------------- | ------------------------------ |
| Dream wolf (140 HP, hits 4) | wolf F2                        |
| Wildwood, mouth             | wolf F1, wolf F3               |
| Wildwood, climb             | wolf F2, wolf B2               |
| Wildwood, crossing          | wolf F3, wolf B1               |
| Wildwood, cave              | wolf F1, wolf F2               |
| Thornback boar (+1)         | boar F2, wolf F3               |
| Mistfen, entry              | toad B2, wolf F2               |
| Mistfen, curve              | toad B3, wolf F1               |
| Mistfen, reeds (+1)         | toad B2, toad B3, wolf F2      |
| Mistfen, pool               | toad B1, wolf F3               |
| Mistfen, gate               | toad B2, wolf F1               |
| Silverpine, corridor        | wolf F1, wolf F2, wolf F3      |
| Silverpine, bridge          | wolf F1, wolf F3, wolf B2      |
| Silverpine, falls           | wolf F2, wolf F3, toad B2      |
| Silverpine, terrace         | wolf F1, wolf F3, toad B2      |
| Boar King                   | Boar King F2                   |
| Raid, lane / street / forge | soldiers F1 F3 / F2 B2 / F1 F2 |
| Captain                     | captain F2                     |
| Tunnel, threshold / core    | crawlers F1 F3 B2 / F1 F2 F3   |

A quest target stays in its own fight: no boar or soldier joins another pack, so no objective is
counted early.

## Architecture

- **`core/rank-battle/` becomes the only battle rules.** Enemy behaviour is data in `tuning.ts`: a
  shield, a second phase, a finisher and "tears through snares" are optional parts of a profile, not
  special cases by enemy name.
- **An encounter says who stands where.** It lists its foes with lane and rank in place of one enemy
  type and a count. The field shows the first one, so a pack is listed with its trail's beast first:
  a Mistfen pack shows a toad. Random pack sizes go.
- **One table says who fights beside Grik and how hard they hit**, keyed by quest objective like the
  other story windows.
- **A pack can set its foes' health and damage.** The grown wolves and the dream wolf use this, so a
  foe's own numbers stay in `tuning.ts`.
- **The dream is an ordinary fight with settings.** Its setup carries starting Nerve, no orders, the
  lesson, and the wolf's half-health rule. The existing check for a faced fight turns them on.
- **Facts about an enemy keep one home.** The half-health trigger, the captain's 1 HP floor and the
  enraged colour are reused from the game's enemy data. Fields that only the old battle read go.
- **The field contract keeps its shape.** `WorldScene` still hands over a fight and takes a result, so
  loot, XP, quests, fleeing, potions and the scripted loss carry on. The payload carries the foes and
  the allies in place of a type and a count.
- **The HUD loses its two modes.** `BattleHud` and the bridge types drop rings, focus and the line, and
  gain the allies, Nerve and the lesson step. Orders and calls are two new HUD commands, so keys and
  clicks take the same path.
- **Dev link and simulator use the real encounters.** `?battleTest=<encounter id>` opens any live fight
  and the hand-made test fights go. Both build a fight from the encounter's reference point in the story
  (objective, XP and gear) through the same setup code as the field, so a dev fight has the live allies,
  lesson and settings. The encounter keeps its real id, and a separate mark says the fight is a throwaway
  that never writes a save slot.

## Trade-offs

- **One PR, not a switch-over by region.** Two battles side by side would need both HUDs, both tunings
  and mixed teaching. The PR is large, and about 4,500 of its lines are deletions.
- **Orders are not remembered between fights.** Remembering them needs a save field, and the default is
  the right order in most fights.
- **Shared orders instead of three per ally.** One rule to learn and tune. The big move makes the
  allies different.
- **Borak's big move is a plain hit.** A taunt that redirects the beast would need its own targeting and
  hold rules for one 12-second fight.
- **Wolves grow between trials.** Grik's attack goes from 4 to 9 over the trials. With one wolf for all of
  them, a player who stands still wins every Mistfen and Silverpine pack.

- **Late returns are easy.** Wolf and toad packs stay on the map until bedtime. A Grik who comes back with
  the hunter's knife can win some of them standing still. That is his reward for growing, so packs do not
  scale with him.

## UI

Mockup: `battle-hud-mockup.html` and six screenshots, attached to the ticket.

- Bottom band: Grik, the ally card (order on Z, big move on 1), Nerve, the control hint, Potion, Flee.
- Foe plates show _Shield up_, _Can't be snared_, _Snared_ and _Enraged_.
- In the dream the ally card holds two rows, Drogg on 1 and Borak on 2, in the space of one card.
- _Step to begin_ sits under the plates in every fight until the first step. It is HUD text in all three
  languages.
- The lesson strip takes the same place and shows in the dream only. At 640×360 it shows just the
  current step and its number.
- At 640×360 the ally card keeps its two keys and drops portraits, names and pip cost.
