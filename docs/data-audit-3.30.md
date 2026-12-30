# Data audit for patch 3.30, league Covens

Done 30/12/2026. This page says what was checked, how, and the result. Anything not settled is in the last table with what Cortex does until it is.

## Result

- The data is rebuilt from the live 3.30 source, and it agrees with Craft of Exile's 3.30 calculator on every pool and every odds figure read.
- No gear mod's roll chance moved between 3.29 and 3.30. One mod was added.
- The bench locks changed most: each now comes in three sizes, protecting one mod, two mods or all of them.
- Nothing in the hotfixes from 3.30.0b to 3.30.0f changes a version 1 move.
- Abyss jewels are in and switched on.

## 1. Data rebuilt

**Source:** RePoE (https://repoe-fork.github.io), files last changed 28/12/2026 06:44 GMT. **How:** `npm run build-data`, whose own check on the Astral Plate pool passed, then a comparison of every class file with the 3.29 set.

| What | Result |
| --- | --- |
| Class files | 26, including the new `AbyssJewel` |
| Bases | 1,012. Ten Royale copies are left out |
| Roll weights on gear | None changed |
| Mods added | 1: `PlayerIsDeliriousEssence1`, from Essence of Trickery, belts only |
| Mods removed | None |
| Mod wording | 20 changed. Item rarity now reads "+(19-24)% to Item Rarity"; "nearby" now reads "within 6 metres" on some mods |
| Stat ranges | 7 changed: the light radius and accuracy hybrids, and one display-only minion stat |
| Base levels | Stygian Vise and one belt base now start at item level 75, up from 1 |

## 2. Text markup

3.30 wraps some words as `[key|shown]` or `[word]`. The build turns both into the words the game shows. It stops with an error if any published text still holds `[`, `]` or `|`. Tests cover both forms and one nested case.

## 3. Bench locks

**Source:** the bench recipes in the data, and the 3.30.0 patch notes.

| Lock | Cost |
| --- | --- |
| One prefix or suffix cannot be changed | 1 Divine |
| Two prefixes or suffixes cannot be changed | 2 Divine |
| All, on a weapon | 4 Divine, 1 Sacred |
| All, on armour or a quiver | 4 Divine, 4 Blessed |
| All, on jewellery | 4 Divine, 8 Exalted |
| Can have up to 3 crafted modifiers | 2 Divine |
| Cannot roll attack modifiers, cannot roll caster modifiers | 1 Divine each |

All sizes share one name and one mod group, so the parser tells them apart by their stat. If the stat does not say, it stops instead of guessing.

Other bench changes: 18 crafts that cost an Orb of Chance now cost an Orb of Alteration. There are two new rerolls on rare items: three mods for 3 Chaos, one mod for 8 Chaos.

## 4. League and prices

The league name lives in one place, `scripts/snapshot-prices.ts`. The first Covens snapshot was taken on 30/12/2026 at 19:11 (1 Divine is 196.4 Chaos). Prices refresh at each deploy and every Monday at 02:17 Perth time.

## 5. Patch notes

**How:** all 17 official threads were read in full, from 3.30.0 (11/11/2026) to the 3.30.0f hotfix (11/12/2026). The forum does answer a plain download from this PC, so the brief's note that it refuses is out of date.

| Patch | Change that touches a version 1 move |
| --- | --- |
| [3.30.0](https://www.pathofexile.com/forum/view-thread/4013680) | Locks for one, two and all mods, at the costs above |
| 3.30.0 | Bench crafts that cost Chance now cost Alteration |
| 3.30.0 | "Cannot roll attack modifiers" and the caster one no longer stop an Orb of Annulment removing those mods |
| 3.30.0 | Bug fix: some of these bench mods were ignored by the new three-mod and one-mod rerolls. The notes do not say which |
| 3.30.0 | Essence of Trickery added |

Useful for the sourcing guide at milestone 5: the recipes for the locks and other special bench mods moved to Nightmare Maps, recipes no longer come from Unique Maps, Sacred Orbs are more common, and several vendor recipes changed.

**Read, and nothing in them touches a version 1 move:**

- 3.30.0 hotfixes: [1](https://www.pathofexile.com/forum/view-thread/4014378), [2](https://www.pathofexile.com/forum/view-thread/4014442), [3](https://www.pathofexile.com/forum/view-thread/4014475)
- [3.30.0b](https://www.pathofexile.com/forum/view-thread/4014963) and hotfixes [1](https://www.pathofexile.com/forum/view-thread/4015085), [2](https://www.pathofexile.com/forum/view-thread/4015564), [3](https://www.pathofexile.com/forum/view-thread/4015683), [4](https://www.pathofexile.com/forum/view-thread/4016174). Hotfix 4 covers Veiled Chaos Orbs, which are out of scope
- [3.30.0c](https://www.pathofexile.com/forum/view-thread/4017172)
- [3.30.0d](https://www.pathofexile.com/forum/view-thread/4017726) and hotfixes [1](https://www.pathofexile.com/forum/view-thread/4017837), [2](https://www.pathofexile.com/forum/view-thread/4017887), [3](https://www.pathofexile.com/forum/view-thread/4019056)
- [3.30.0e](https://www.pathofexile.com/forum/view-thread/4021247). Covers recombinators, out of scope
- [3.30.0f](https://www.pathofexile.com/forum/view-thread/4023682) and its [hotfix](https://www.pathofexile.com/forum/view-thread/4023814). Covers removing crafted mods from flasks, out of scope

## 6. Orb and essence rules

**Source:** the item descriptions in the 3.30 data.

- Whispering, Muttering, Weeping and Wailing essences work on normal items only.
- Screaming, Shrieking and Deafening ones, and those named "Essence of ...", work on normal or rare items.
- Essences do not work on abyss jewels.
- Transmutation, Alteration, Augmentation, Regal, Alchemy, Chaos, Exalted, Annulment and Scouring all do what the carried rules say.
- Where a description says "random" and the data holds no weights, every candidate has an equal chance. That covers which mod an Orb of Annulment removes. Mods that are added use the roll weights.

## 7. Craft of Exile

**How:** read by hand in a browser on 30/12/2026 from https://www.craftofexile.com, which showed "Current patch Covens 3.30". All at item level 86.

**Pools, ours against theirs, all identical:**

| Base | Prefixes: tiers, weight | Suffixes: tiers, weight |
| --- | --- | --- |
| Astral Plate (theirs: Body Armour, STR) | 46, 45,500 | 63, 58,200 |
| Ghastly Eye Jewel | 66, 39,525 | 53, 22,100 |
| Searching Eye Jewel | 92, 43,346 | 77, 38,875 |

**Odds:**

| Setup | Target | Craft of Exile | Cortex |
| --- | --- | --- | --- |
| Astral Plate, Chaos (spot check) | Life tier 1 | 4.002%, same as the older reading | 4.060% |
| Astral Plate, Chaos (spot check) | Life and fire resistance, tier 1 or 2 | 0.631%, same as the older reading | 0.628% |
| Astral Plate, Alteration | Life tier 1 | 1.581% | At milestone 3 |
| Astral Plate, Alteration | Life and fire resistance, tier 1 or 2 | 1 in 1,325 | At milestone 3 |
| Ghastly Eye, Chaos | Life tier 1 or 2 | 6.295% | 6.535% |
| Ghastly Eye, Chaos | The same, with minion attack and cast speed | 0.350% | 0.351% |
| Searching Eye, Chaos | Life tier 1 or 2 | 5.585% | 5.742% |

The alteration figure of 1.581% is the exact midpoint of the odds with one mod (0.964%) and with two (2.198%). So Craft of Exile gives a magic item one mod or two with equal chance.

The ten older scenarios all still pass on 3.30 data, within 5% of Craft of Exile.

## 8. Abyss jewels

- Five bases and 490 mods that can roll. Another 21 never roll and are only named when one turns up in a paste.
- A rare one gets three mods 65% of the time and four 35%, with at most two prefixes and two suffixes. The split came from one simulator with no source given. The readings above back it: three mods only, four mods only, or three a side each miss at least one reading by more than 5%.
- Craft of Exile lists four of the five. The Assembled Eye is not there, so its odds rest on the shared rule.

## 9. Open items, with what Cortex does until they are settled

| No. | Open | Until then |
| --- | --- | --- |
| 1 | Which of three prefixes does a one-mod lock protect? Needs a look in game (question 3) | One-mod and two-mod locks stay off. The full lock is unaffected |
| 2 | Does the 8 Chaos reroll swap the mod, or reroll its numbers? Needs a look in game (question 4) | Both rerolls stay off |
| 3 | Fresh 3.30 pastes: an item with item rarity, a full lock, a one or two mod lock, a Ghastly Eye (question 5) | The parser is tested on older public pastes, real jewel pastes from before 3.30, and made-up lock text |
| 4 | Transmute and alteration need the magic item roll | Off until milestone 3, where the two readings above become its test |
| 5 | The older unconfirmed list in `STATUS.md` | Each keeps the default written there. Milestone 3 goes through all of them |
