# The moves, and how each rule is confirmed for 3.30

Written 30/12/2026 at milestone 3. A rule counts as confirmed when the game data states it (an item's own description counts), the patch notes state it, a Craft of Exile scenario that depends on it passes within 5%, or Cameron has seen it in game. Anything else is VERIFY and its move is left out of the solve.

Where the code is: `src/engine/craft.ts` does each move to a real item, one random draw at a time. `src/solver/model.ts` works out the odds of the same moves exactly. `test/solver/tables.test.ts` holds the two against each other.

## On

| Move | Rule | Confirmed by |
| --- | --- | --- |
| Transmutation, alteration | A normal or magic item gets new mods: one or two with equal chance, at most one a side | Item text. The count: two Craft of Exile scenarios, ours 1.569% against 1.581% and 0.0723% against 0.0755% |
| Augmentation | Adds a mod to a magic item with room | Item text |
| Regal | Magic becomes rare, mods stay, one is added | Item text |
| Alchemy, chaos | Four, five or six mods at 8, 3 and 1. Abyss jewels: three or four at 65 and 35 | Item text. The counts: ten Craft of Exile scenarios for gear, three for jewels |
| Essences, Screaming and up | Normal or rare item; the named mod plus random ones, inside the same count | Item text. The count: four Craft of Exile scenarios |
| Essences, Whispering to Wailing | Normal items only; other mods come from item level 35, 45, 60 or 75 and below | Item text ("Properties restricted to level 35 and below") and the same numbers in the data. It does not name the random mods outright, but they are the only properties it could limit |
| Exalted | Adds a mod to a rare item with room, up to six | Item text |
| Annulment | Removes one mod, each with equal chance. Crafted mods can go. Fractured and locked ones cannot | Item text says a random mod; a fractured mod is "locked in place" in the Fracturing Orb's text; locks from Craft of Exile's Metamods page |
| Scouring | Back to a normal item | Item text |
| Scouring under a full lock | The locked side stays, the other goes. Only offered with two or more mods on the locked side | Craft of Exile's Metamods page. Two mods on one side can only be a rare item, so its rarity is not in doubt |
| Bench craft on a rare | One crafted mod. Its groups must not be on the item already, and its side needs room | The bench recipes; Craft of Exile's Advanced page for groups |
| Bench: up to three crafted mods | Counts as one of the three, and takes a suffix | The mod's own text and side in the data |
| Bench: cannot roll attack or caster mods | Applies to augmentation, regal and exalted. A chaos orb or alteration removes it first | Craft of Exile's Metamods page. The 3.30.0 notes took away its protection from annulment |
| Bench: remove crafted mods | All of them, for one Orb of Scouring | The bench recipes |
| Fossils, one to three in a Chaotic Resonator | A rare item gets new mods, four to six (three or four on a jewel), from weights the fossils change. "Fossils" below | Item text; six Craft of Exile readings |
| Start again on a spare base | A normal copy of the base at the same item level | Not a game rule |

A crafted or essence mod counts as the tier its value reaches on the normal ladder (VERIFY 3, 17). That is how Cortex reads "tier 2 or better"; the game prints no tier for these.

## Fossils

Written 31/12/2026 for version 1.1. The code is `src/engine/fossil.ts`.

**The weight of a mod.** Each fossil has a list of tags with a multiplier. For one mod, take the multipliers whose tag it carries, over every fossil in the resonator. Boosts (above 1) add together. Cuts (below 1) multiply. A zero always wins. So Prismatic and Scorched turn Fire Resistance tier 1 from 1,000 into 16,000, which is what Craft of Exile's page shows. A cut from one fossil meeting a boost from another on the same mod is worked out from that rule, not read anywhere.

**Checked against Craft of Exile, 3.30.** Three jewel readings and one plate reading from its Calculator are within 5%. Two plate readings from its Simulator are inside its own noise: 7.65% against 7.79%, and 11.65% against 11.50%.

**Where its Calculator reads low.** Pristine blocks armour mods, and this plate then has too few prefixes to fill the item about one time in twelve. The Calculator gives 6.92% there where its own Simulator gives 7.79%, so it is not used as the yardstick for that case. The four readings that miss 5%, and one more that misses by a hair (Scorched alone, 5.2%), are kept in `test/parity/scenarios-3.30.json` under `fossils_note`.

**Resonators.** Primitive holds one fossil, Potent two, Powerful three. Rare items only. Not offered on an item with a lock or another steering bench mod, and on a fractured item only with switch 21 on. Four sockets are left out: the solver looks at one to three.

**A disagreement.** Craft of Exile boosts life regeneration with Pristine by ten; one wiki page says it is cut to a tenth, and the game data does not list it. Cortex follows Craft of Exile.

**Left out, 9 of 25:** Opulent, Faceted, Bloodstained, Hollow, Fractured, Glyphic, Tangled, Sanctified and Gilded. Each does something besides change weights, such as adding a corrupted mod, a socketed-gem mod or a split, and none of that is confirmed here. The other 16 are on.

**Which mixes the solver tries.** Every allowed set of one, two or three fossils is scored for the target by the chance that one roll finishes it. The best few of each size go into the solve. For fossils in the stash, so do the best mix with each one in it and a set of mixes that share none, because fossils run out.

## Off, and what each waits on

| No. | Left out | Waits on |
| --- | --- | --- |
| Q3 | Locks for one or two mods | In game: which of three prefixes does the one-mod lock protect? |
| Q4 | Bench rerolls of three mods and one mod | In game: does the 8 Chaos reroll swap the mod or its numbers? |
| 5 | Essences whose mod the base or item level cannot normally hold | In game, or a Craft of Exile reading |
| 6 | Essences on rune daggers and warstaves | The data lists none |
| 21 | Chaos or alteration on an item with a full lock or a fractured mod; essences on a fractured item | Do kept mods count inside the four, five or six? |
| 22 | Scouring a fractured item; scouring under a lock with one mod kept | What rarity is the item left with? |
| 23 | Exalted or regal when a locked side still has room | Can a new mod land on a locked side? |
| 24 | Bench crafts on magic items | No source found. The wiki refuses automated reading |
| - | Essences on an item with a lock or another steering bench mod | Not waiting: Craft of Exile's Metamods page says the game does not allow it |

Leaving a move out can make a route look dearer than it is. It never makes one look cheaper.

### Moves with a switch

Five of these can be switched on in the profile, because each has one plain reading that can be played out. All are off to begin with. A route that uses one is flagged by the Reviewer, with the reading it rests on. The list the code reads is `src/solver/unconfirmed.ts`.

| No. | Switch | What it is taken to mean |
| --- | --- | --- |
| 5 | Essences whose mod the base or item level cannot roll | The essence puts its mod on anyway |
| 21 | Rerolls on a fractured item | The fractured mod counts as one of the mods the reroll gives |
| 22 | Scouring that leaves a mod behind | The item keeps the rarity it had |
| 23 | Adding a mod to a locked item with room on the locked side | The new mod can land on either side |
| 24 | Bench crafts on magic items | The craft goes on if its side is free, and the item stays magic |

The rest have no switch: rerolls on a locked item, Q3, Q4 and 6. Two readings give different odds there, or there is no data, so there is nothing sensible to switch on.

Items refused outright, with the reason shown: unique, corrupted, mirrored, influenced (the exarch and eater implicits are fine), and bases whose own text changes how many mods they hold, such as the Helical Ring.

## The old VERIFY list

| No. | Now |
| --- | --- |
| 1, 2, 7, 8, 10, 11, 18 | Closed earlier, by the Craft of Exile scenarios and the tier ladder work, or never a game rule |
| 3, 17 | Open, and only about how Cortex names a tier. Above |
| 4 | Narrowed. On gear, no added tag changes a later weight, so it does not matter. It touches four abyss jewels: Murderous, Searching, Hypnotic and Assembled. The Ghastly Eye has none |
| 5, 6 | Open, moves off. Above |
| 9 | Open. The top five ward tiers cannot roll on runic bases in the data |
| 12 | Closed. Annulment: above |
| 13 | Open. One amulet spell damage tier disagrees with the game; the mod itself is read correctly |
| 14, 15, 16, 19 | Open, reading a paste only. No odds depend on them |
| 20 | Open. Essence odds are up to 3.3% off Craft of Exile's calculator and inside the noise of its simulator |

## One approximation

A state remembers how much junk is on each side, not which mods it is. Junk blocks its own group from coming again, so the odds of the next single mod are averaged over what the junk is likely to be. It does not show from a fresh base. From a part-built or fractured item the adversarial review found the solved average up to 1.7% off what real items cost, well inside the 5% allowed against Craft of Exile. Fossils stretch it further, because the junk they leave is not the usual junk and the state does not remember which roll it came from: on a Crystal Belt rolled with three fossils and then exalted, 1.047% against 0.989% on real rolls.
