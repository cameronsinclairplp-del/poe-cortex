# Handoff — PoE 1 Craft Advisor

_Last updated: 30/12/2026. This file is the starting point. It replaces `HANDOVER.md` as "the one place to look"; `HANDOVER.md` is kept because its Step C holds the full solver rules._

> **Parked 30/12/2026.** Cameron is taking the idea in a new direction: an SSF-only planner called Cortex, in its own folder at `C:\Projects\poe-cortex` (start from its `BRIEF.md`). Cortex copies this repo's engine, parser, data build and tests. Nothing here changes, and this repo stays as it is to be finished another day. The rethink below stopped after fork 1. Fork 2 was put to Cameron and not answered.

## Goal

A web page for Path of Exile 1. You paste an item, say what you want it to become, and it tells you the best next crafting step, what finishing will cost, and the odds. All maths runs in the browser.

What makes it different: Craft of Exile (the standard odds site) tells you the odds of one method you pick. It does not choose between methods or tell you what to do with the item in your hand. That gap is the whole product.

## What this session is for

Cameron wants to finish the build, but first a **full rethink of the design and features**. So:

1. Read this file, then `BRIEF.md` §1, §3, §5 and §8. Read `STATUS.md` only when a detail is needed: it is 50 KB.
2. Run the rethink with Cameron (section "The rethink" below). Agree the design before writing any solver or page code.
3. Write the agreed design into a new `BRIEF.md` version, update `CLAUDE.md`, then build.

Do not restart from nothing. The engine, data build and parser are finished, tested and correct on the numbers. The rethink is about what sits on top of them.

## Current state (checked 30/12/2026)

| Part | State |
|---|---|
| Data build (game data into per-item-class files) | Done. Runs on live 3.30 data with no code change, about 3 seconds. |
| Roll engine (simulates crafting) | Done. Matches Craft of Exile on 10 of 10 test scenarios, all within 3.3%. |
| Item parser (reads a Ctrl+Alt+C paste) | Done for 3.29. **Three tests fail on 3.30 data**, causes below. |
| Price snapshot (poe.ninja) | Done. `--league Covens` works: 194 prices, 10,439 base prices, Divine = 197.6c. |
| Actions, abstract state, solver | **Not started.** Specified in `BRIEF.md` §3 and `HANDOVER.md` Step C. |
| Page (UI) | **Not started.** The live site shows a heading and one sentence. |

- `main` is at `be54877`, tag `m2-parity`. PRs #1, #2 and #3 are merged. Nothing is open.
- On a fresh clone of `main` with its committed 3.29 data: 140 tests pass, 1 skips (it needs the raw download cache), typecheck and build are clean.
- Last work was 05/09/2026. Everything committed is 3.29 / Allflame. The game is now on **3.30, league "Covens"**.
- The live site's 6-hourly refresh is off. GitHub disabled the deploy workflow for inactivity; its last run was 04/11/2026.

## What patch 3.30 changed

Found by rebuilding the data from live sources and comparing it with the committed files.

**Good news:** no mod weights moved on the four test bases, only one mod was added, none were removed, and all 10 parity scenarios still pass on 3.30 data.

**Needs work, in this order:**

1. **Mod text now carries markup.** The data source writes `+(19-24)% to [PlayerItemRarity|Item Rarity]`. In 3.29 three mod texts had this; now 424 do. The parser matches on text, so items with those mods fail to parse. Fix: in `scripts/build-data.ts`, turn `[key|shown]` into `shown` and `[word]` into `word`. The wording of the item rarity mods also changed, so get a real 3.30 paste to check against.
2. **A one-mod lock would be read as a full lock. No test catches this.** 3.30 added bench crafts "1 Prefix Modifier cannot be changed" and "2 Prefix Modifiers cannot be changed", and the same for suffixes. They share a group with the full lock, and `METAMOD_GROUPS` (`src/parse/itemText.ts:424`) maps by group. The `Metamod` type needs a count: 1, 2 or all.
3. **The full lock's wording and cost changed.** It now reads "Prefix Modifiers cannot be changed". Two synthetic tests in `test/parse/itemText.test.ts` use the old wording.

| Lock | Cost in 3.30 |
|---|---|
| 1 mod | 1 Divine |
| 2 mods | 2 Divine |
| All, weapons | 4 Divine + 1 Sacred Orb |
| All, armour and quivers | 4 Divine + 4 Blessed Orbs |
| All, jewellery | 4 Divine + 8 Exalted Orbs |

In 3.29 the full lock cost 2 Divine on everything.

**Rule changes that affect the solver**, from the 3.30.0 patch notes:

- "Cannot roll Attack/Caster Modifiers" no longer stops an Annulment from removing those mods.
- The bench "reroll 3 mods" (3c) and "reroll 1 mod" (8c) options now respect some metamods. The notes do not say which.
- Bench crafts that cost Orbs of Chance now cost Orbs of Alteration.
- Recombinators exist in 3.30 and were changed. `BRIEF.md` §9 asked whether they were in the core game.
- New essence: Essence of Trickery. Already in the data after a rebuild.

The 3.30.0d, e and f hotfix notes were not read.

**Hard-coded league and patch names to change:** `.github/workflows/deploy.yml` (snapshot step), `scripts/snapshot-prices.ts` (default league), `package.json` description, `CLAUDE.md`. Leave `poc/` and `test/parity/scenarios.json` alone; they are records of the 3.29 run.

## The rethink

### Forks to settle with Cameron, biggest first

Suggested answers are the previous session's opinion, not Cameron's decisions, unless marked **Decided**.

1. **What does "cost" mean?** **Decided 30/12/2026: stash only.** The headline is the chance of finishing with the currency the player is willing to spend. Selling, profit and craft-or-buy leave version 1.
   - The player never sets prices. poe.ninja prices stay in the background as a starting guess at how rare each currency is.
   - The tool finds a route first, then asks "how many will you spend?" for only the currencies in that route. Spare bases count as a currency.
   - It raises the price of whatever runs out first and solves again, then simulates the plan for the chance of finishing. Stash counts stay out of the solver state.
   - Not known yet: how long the repeat solves take. Measure it as soon as the solver runs.
   - Trade mode can be added later, because the solver still works on a price per currency.
2. **Which crafting systems are in version 1?** The brief has currency orbs, essences and the bench. Fossils, Harvest, eldritch currency, beasts, recombinators and influence are all out. Ask Cameron which ones they use now. If fossils or Harvest are how they really craft, version 1 without them will not get used.
   _Put to Cameron 30/12/2026, not answered. Claude's pick:_ orbs, essences, the bench and abyss jewels. His Animate Weapon build wears 16 rares. Those methods can make every mod on 9 of them bar one unveiled ring mod, 6 are Ghastly Eye jewels, and 1 is a cluster jewel. None is influenced or fractured; three have eldritch implicits. Jewels need their own data file, parser support, and a check of how many mods a rare jewel rolls.
   _Known:_ fossil data is already in the files. Harvest and beast recipes are not in the data source and must be typed in from the wiki.
3. **What does the answer look like?** One next step, the whole plan, or the next step with the reason and the runner-up.
   _Suggestion:_ next step large, runner-up and the cost gap beside it, whole plan one click away.
4. **How do you say what you want?** The brief uses mod tiers ("T2 life or better", "any 2 of 3 resistances"). Alternatives: pick from the item's mod list, start from a preset per slot, or let Path of Building say which mods matter.
5. **Where does it live?** A static web page as planned, or inside one of Cameron's other PoE tools.
   _Suggestion:_ stay a web page. The engine is plain TypeScript with no page code in it, so another tool can import it later.

### Feature inventory

| Feature | Status |
|---|---|
| Paste an item | Built, needs the 3.30 fixes |
| Next step, expected cost, odds | Core of the product, not started |
| Cost spread (typical, 1-in-10 bad, worst) and chance within a budget | Designed, not started |
| "Sell now" as a move | Out of version 1 (fork 1) |
| "Give up, start on a spare base" as a move | In. Spare bases are a counted currency (fork 1) |
| Alternative targets ("also accept these") | Designed, not started. Free once the solver exists |
| Craft or buy comparison | Out of version 1 (fork 1) |
| Fossils, Harvest, influence, eldritch, beasts, veiled mods | Listed as version 2 |
| Automatic pricing of finished items | Listed as version 3, a project of its own |
| SSF stash mode | In. It is the only mode in version 1 (fork 1) |
| "Is this item worth finishing?" for something just found | New idea, not in the brief |

### Prior art to look at (pages read 30/12/2026)

- **Dboire9/POE2_HTC** (https://github.com/Dboire9/POE2_HTC, site https://poe2htc.com). PoE 2 only. The closest thing to this product, and open source. Same method, and nearly the same stack: TypeScript, React, Vite, solver in a Web Worker. Has a from-item planner, a budget mode, sell-it profit and share links, and checks its odds against simulated crafts every night. Half its solves finish in under 2 seconds, 9 in 10 under 25. **Licence is AGPL-3.0:** learn from it, but copying its code would put this project under the same licence.
- **CraftGaz** (https://craftgaz.com). PoE 2 only, on patch 1.0.1. The original inspiration. Now has a next-step advisor, a drag-together craft simulator, a calculator and a weights page.
- **Craft of Exile** (https://www.craftofexile.com). Updated for 3.30. Still the source of truth for odds. No next-step advice found. The main page points to https://beta.craftofexile.com, not looked at.
- **Denny Britz's write-up** (https://dennybritz.com/posts/poe-crafting, 13/07/2024). The PoE 1 method this design descends from. Read before touching the solver.
- **kalandralang** (https://github.com/doomeer/kalandralang, MIT). A crafting language with good mechanics notes.
- **poestash craft simulator** (https://poestash.com/poe1/craft-simulator). Could not be checked, it returned 429.

Two web searches on 30/12/2026 found no PoE 1 tool that gives next-step advice. That is a quick look, not proof. A proper check belongs early in the rethink.

## The solver, already designed

Short version, so the rethink can judge it. Full rules are in `HANDOVER.md` Step C.

- **Idea:** treat the item as a state and each craft as a move with known odds. Work out the cheapest expected route from every state. This is a Markov decision process solved by value iteration.
- **State:** not the exact item, which would be millions. Only what the target cares about: rarity, status of each wanted mod, count of junk prefixes and suffixes, whether junk is attack or caster, bench crafts, locks. Expected size: thousands to about 100,000 states.
- **Moves:** transmute, alteration, augment, regal, chaos, alchemy, scour, exalt, annul, all essences, bench crafts, locks, the 3c and 8c rerolls, fresh base, sell.
- **Output:** simulate the chosen route 20,000 times for typical, unlucky and worst cost.
- **Caps:** 4 wanted mods, 150,000 states, 3 seconds for a 3-mod body armour.

Step C was written for 3.29. Update it for the 3.30 locks and rule changes above before using it.

## Decisions already made, and why

**Keep. These are proven and expensive to redo:**

- **Tiers are ranked per (group, side, type), whatever the item level.** Matches the number the game prints. 13,844 tiers moved when this was fixed; every one was explained.
- **Mods with "Royale" in the id are excluded.** They have normal weights in the data but never roll. Leaving them in broke parity.
- **A tier mismatch on a pasted item is a warning, never an error.** The mod is identified by name, side and text.
- **Unknown mods throw an error naming the line.** The parser never guesses.
- **Draw order follows the raw data file's order.** Re-sorting the mods breaks the exact-match tests.
- **The browser never calls poe.ninja.** Prices are fetched when the site is built. At most every 30 minutes, with a descriptive User-Agent.
- **Never invent a mechanic or number.** Unconfirmed items are marked `// VERIFY` in code and listed in `STATUS.md`.

**Open to change:** scope of version 1, the cost model, page design, Preact, milestone order.

## Tried and ruled out

- **Tiers relative to item level.** The first engine did this. At item level 80 it called a T3 life mod T1.
- **One tier ladder per (group, side).** Mixed different stats, so a T1 physical gem-level mod showed as T5.
- **Committing price snapshots from a scheduled job.** Commits pushed by the bot do not trigger a deploy, and the `main` branch rules block them. Prices are fetched at deploy time instead.
- **Filtering Royale bases by the `not_for_sale` tag.** Misses two copies and wrongly drops the Fishing Rod. The id is the reliable marker.
- **A large review pass on every change.** Eight reviewer agents on milestones 1 and 2 took hours. Cameron's rule: one focused check for ordinary work, one adversarial review for the solver only.

## Open questions

**For Cameron, in the game:**

- "1 Prefix Modifier cannot be changed": when there are three prefixes, which one is locked? The notes do not say. The solver cannot use this craft until it is known.
- The 8c bench "reroll 1 mod": does it swap the mod for a new one, or reroll its numbers?
- A few fresh 3.30 pastes (Ctrl+Alt+C): one with item rarity, one with a full lock, one with a 1 or 2 mod lock.

**Unconfirmed mechanics, numbered as in `STATUS.md`:** magic items' 1 or 2 mod split (12), tags added mid-roll not changing later odds (4), essences forcing mods that cannot normally roll on the base (5), essences on rune daggers and warstaves missing from the data (6), an amulet spell damage tier that disagrees with the game (13), essence odds 2 to 3% off Craft of Exile's calculator (20).

## Where things live

| What | Where |
|---|---|
| Working copy | `C:\Projects\poe1-craft-advisor`, branch `rethink`, cut from `main` on 30/12/2026 |
| GitHub | https://github.com/cameronsinclairplp-del/poe1-craft-advisor (**public**) |
| Live site | https://cameronsinclairplp-del.github.io/poe1-craft-advisor/ |
| September copy | `E:\Wipe rescue 25-12-2026\Projects\poe1-craft-advisor`. Its only unpushed change, `HANDOVER.md`, has been carried over. Leave it alone |
| Spec | `BRIEF.md` (written for 3.29) |
| Build record and VERIFY list | `STATUS.md` |
| Rules for Claude | `CLAUDE.md` (says 3.29 and Allflame; update it) |
| Engine | `src/engine/` (`pool.ts`, `roll.ts`, `rng.ts`, `types.ts`) |
| Parser | `src/parse/` |
| Data and price scripts | `scripts/build-data.ts`, `scripts/snapshot-prices.ts` |
| Test items | `test/fixtures/items/*.txt`, 22 real pastes. Drop a file in and the suite picks it up |

**Commands:** `npm ci` first, then `npm test` (under a minute), `npm run typecheck`, `npm run build`, `npm run dev`, `npm run build-data`, `npm run snapshot-prices -- --league Covens`.

## Traps

- **Open the session in `C:\Projects\poe1-craft-advisor`.** The safety hooks only load from there.
- **Autosave commits and pushes after every turn, to a public repo.** Keep anything private out of the folder, this file included.
- **The safety guard does not see PowerShell.** `.claude/settings.json` matches the Bash tool only, and `guard.mjs` waves through any other tool name. Use Bash for git, or ask Cameron to approve adding PowerShell to both. Claude is not allowed to edit those files without that.
- **`main` cannot be checked out or pushed to.** Work on a branch and open a pull request. The `typecheck-and-test` check must pass. Cameron merges.
- **`npm ci` warns that esbuild's install script was blocked.** Harmless.
- **`package.json` says MIT but there is no `LICENSE` file.** Decide during the rethink.

## Next steps

1. `npm ci`, then `npm test`. Expect 140 passed, 1 skipped.
2. Run the rethink with Cameron, one fork at a time, starting with what "cost" means.
3. Write the result as the new `BRIEF.md`, and update `CLAUDE.md` for 3.30.
4. Bring the project to 3.30: rebuild data, strip the markup, fix the lock count, update league names, add the new pastes, all tests green. Open a pull request.
5. Turn the deploy back on: `gh workflow enable "Deploy to GitHub Pages"`.
6. Build the solver to the agreed design, then the page.
