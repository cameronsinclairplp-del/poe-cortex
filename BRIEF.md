# Cortex — build brief

Written 30/12/2026 for Path of Exile 1, patch 3.30, league "Covens of Umbra" (poe.ninja calls it `Covens`).
This file is the spec. Where another file disagrees with it, this one wins.

## 1. What Cortex is

A crafting planner for Solo Self-Found (SSF) play. You give it the item you want. It works out the route you can really do in SSF, what that route will use up, where to get each thing, and how likely you are to finish with what you have.

It shows its work. The centre of the screen is a **swarm**: one light for every state the item could be in. A **crew** of named solver parts works on it, and you watch the real solve happen.

Craft of Exile gives the odds of one method you pick. It does not choose between methods, does not know your stash, and does not say where to farm what you lack. Cortex does those three things. That gap is the product.

Cortex is for Cameron first. He plays SSF and builds this for his own crafting. It is public so it is always there.

## 2. Goals

1. One screen answers: next step, the route, chance of finishing with your stash, what you are short of, where to get it.
2. Odds that match Craft of Exile wherever the two overlap, proven by tests.
3. A screen that is quiet, exact and alive, built from the reference pack in `replica/`.
4. Always on: a static site on GitHub Pages that installs as an app and works offline.

**Not in version 1:** trade, selling, profit, craft-or-buy, prices for finished items, reading the stash from the game account, Path of Exile 2, flasks, cluster jewels, influenced or corrupted crafting, roll values inside a tier.

**Cortex has failed, even if it runs, when any of these is true:**

- A game rule or number on screen was guessed.
- Something moves or lights up that the solver did not do. No filler logs, no random activity, no numbers without a source.
- The answer waits for the show.
- It looks like a generic AI dashboard.
- A language model runs inside it. Cortex is arithmetic and simulation in the browser, free to run, with the same answer every time.

## 3. Decisions

**Cameron's, 30/12/2026:**

- SSF only. Cost means the chance of finishing with the currency you are willing to spend. Selling, profit and craft-or-buy are out.
- A new repo. `C:\Projects\poe1-craft-advisor` stays as it is; copy from it, never edit it.
- The look comes from his three pictures: a swarm in the middle, a crew of agents around it, a clean premium screen.

**Claude's calls, his to overturn (see section 14):**

- Version 1 crafts with basic orbs, essences, the bench and abyss jewels. His target build wears 16 rares; those methods can make 15 of them, bar one unveiled ring mod. Six of the 16 are Ghastly Eye jewels.
- The crew are the solver's real parts, not language models.
- Working name Cortex, repo `poe-cortex`, public, MIT.

## 4. What you see

Designed at 1920x1080. Labels are sentence case; the sketch uses capitals only to mark regions.

```
+------------------------------------------------------------------------------------------------+
| Cortex   SSF . Covens 3.30     data 28/12   prices 30/12            solved in 3.1 s     18:42   |
+--------------------+------------------------------------------------+--------------------------+
| YOUR ITEM          |  crew                    THE SWARM             | NEXT STEP                |
|  Astral Plate      |  Boss -------.                                 |  Use an Essence of Greed |
|  item level 86     |  Essence ----+--->      . your item            |  59%  to finish          |
|  P [x][x][ ]       |  Chaos ------+                                 |  runner-up: chaos, -14   |
|  S [x][ ][ ]       |  Alt-regal --+           (one light =          +--------------------------+
| TARGET             |  Bench ------+            one item state)      | THE ROUTE                |
|  life, tier 2+     |  Critic -----+                                 |  1 ...                   |
|  fire res, tier 2+ |  Reviewer ---'          . finished             |  2 ...  if it misses ... |
| STASH              |                                                |  3 ...                   |
|  Greed   8 of 13   |  4,812 states . sweep 37 . change 0.004        |                          |
+--------------------+-----------------------+------------------------+--------------------------+
| SIMULATED CRAFTS                           | YOUR ODDS              | WHAT YOU WILL NEED       |
|  #18,204 finished in 9 steps               |  curve: chance against |  Greed  13 . have 8 .    |
|  #18,205 ran out of Greed at step 8        |  essences used         |   short 5 . where to get |
+--------------------------------------------+------------------------+--------------------------+
```

- **Left rail:** your item, the target, the stash. This is where you type and paste.
- **Stage:** the swarm, the crew feeding it, three live readouts.
- **Right rail:** the answer. Next step first and largest, then the route.
- **Deck:** proof and logistics. Simulated crafts, the odds curve, what you need and where to get it.

Below 1280 wide the stage shrinks to a strip and the answer comes first.

The example numbers above are from the old proof of concept on 3.29 data with a made-up stash. They show the shape of an answer; they are not test values.

## 5. Inputs

1. **Paste an item** copied in game with Ctrl+Alt+C. The parser is carried over. Pasting anywhere on the page works.
2. **Import a target from Path of Building.** Paste a build code; Cortex lists the build's rare items; pick one. Each mod's tier is the tier whose range holds the value. A pobb.in link is a nice-to-have: if the browser is refused, ask for the code.
3. **Pick mods by hand** from the base's own list, prefixes and suffixes with tiers and weights.

Then tick up to four must-have mods, each with a lowest tier. Mods that can stand in for each other become one pick ("any two of fire, cold, lightning resistance"). Show the state count, and above the cap say why the target is too wide.

The starting point is the pasted item, or a fresh base at a chosen item level.

## 6. Outputs

- **Next step**, in a few words, with one line of why.
- **Chance of finishing with your stash**, the headline number, and **what runs out first**.
- **Runner-up** method and the gap. A table of the best route per method.
- **The route:** ordered steps, each with what to do on each outcome.
- **What you will need:** per ingredient, typical use, the amount 9 in 10 crafts finish within, what you have, what you are short, where to get it.
- **This item against a fresh base:** is the item in hand worth finishing.
- **Lowest item level** the target needs, and so where the base has to drop.
- **Reviewer flags:** any check that failed, and any rule on the route that is not confirmed for 3.30, in plain words.

## 7. How the answer is worked out

Three layers, already designed and partly built. The maths is in `docs/prior/BRIEF.md` section 3 and the solver rules in `docs/prior/HANDOVER.md` Step C. Read both before the solver. Update Step C for the 3.30 changes in `docs/prior/HANDOFF.md`.

Step C was written for trade. Drop its sell move, its alternative targets and its buy-a-fresh-base move; "start again on a spare base" takes the place of the last. Its 3 second speed gate becomes: time the solve and report it.

1. **Odds from game weights.** Built and tested: the roll engine matches Craft of Exile on 10 of 10 scenarios.
2. **Solve.** Treat the item as a state and each craft as a move with known odds. Track only what the target cares about, so a craft is thousands to about 150,000 states. Value iteration finds the route with the lowest expected weighted use from every state.
3. **Simulate.** Run the route 20,000 times for the spread.

### Scarcity weights

The solver needs one number per ingredient saying how much it hurts to spend one. In SSF nothing has a price, so Cortex keeps a **scarcity weight**: seeded from the poe.ninja price as a first guess at how rare the thing is, then moved by the stash planner. Scarcity weights never appear on screen. A small weight per click stops routes that need hundreds of clicks to save one orb; it is a "patience" setting with three levels.

### The stash planner

```
plan(item, target, profile):
  usable  = ingredients not switched off, and not at zero
  route   = solve(usable, weights)
  needs   = simulate(route, unlimited)        # typical use, and the 9-in-10 amount
  if no counts are entered for these ingredients:
      return route and needs, and ask for those counts only
  best = score(route)
  up to 6 rounds:
      b = the ingredient that ended the most failed crafts
      weights[b] = weights[b] x 4
      route2 = solve(usable, weights)
      keep route2 if score(route2) beats best by more than the noise
      stop after two rounds with no gain
  return the best route, its chance, what ran out first, the shortfall

score(route):
  20,000 simulated crafts with the stash counted down.
  When an ingredient hits zero, carry on with the route solved without it (solve once, keep it).
  A craft fails when no move that can still finish is left.
```

The solve is exact for expected weighted use. The stash plan is the best route found, not a proven best, and the screen says "best route found". After each real crafting step you paste the item again and Cortex re-plans from there.

Prove the planner on small cases: for targets small enough to put the stash counts inside the state, compute the exact best chance and require the planner to land within 3 points of it.

A spare base is an ingredient like any other. "Start again on a spare base" is a move. Each essence tier is its own ingredient. Turning three of one tier into one of the next is a sourcing note in version 1, not a move.

### Unconfirmed rules ship switched off

A rule counts as confirmed when one of these is true:

- the game data states it, and a currency's own description text counts;
- the patch notes state it;
- a Craft of Exile parity scenario that depends on it passes within 5%;
- Cameron has confirmed it in game.

Where a description says "random" and the data holds no weights, every candidate has an equal chance. Say so on the audit page.

Any other rule is `VERIFY`. Its move is listed in `STATUS.md`, left out of the solve by default, and shown in the profile as "off: not confirmed for 3.30". Cameron can switch it on, and then every route that uses it carries a reviewer flag.

At milestone 3, list every version 1 move with how its rule is confirmed. The 10 carried scenarios cover chaos, alchemy and essences. How often a magic item gets one mod or two is a number the data does not hold: add two alteration scenarios, and keep transmute and alteration off until they pass. Go through the old VERIFY list in `docs/prior/STATUS.md` the same way.

## 8. The crew

The crew are the parts of the solver, named for what they do. Each one's line on screen is built from its real counters.

| Role | Real work | Its line reads like |
| --- | --- | --- |
| Boss | Sizes the craft, hands out work, solves over every method together, picks the route, re-plans around shortages | "Solving 4,812 states, sweep 37" |
| Builders, one per method (essence; chaos and alchemy; alteration, augment and regal; exalt and annul; bench and locks) | Builds the odds tables for its moves, then finds the best route using only its method plus the common moves (scour, spare base, bench craft) | "Essence: 100,000 rolls of Greed, 7.6% hit" |
| Simulators | Run the 20,000 crafts against the stash | "14,200 of 20,000 crafts, 59% finishing" |
| Critic | Tries to beat the Boss: scores each Builder's route on the same stash and reports the gap. Says "too close to call" when two routes are inside the noise | "Chaos route: 45%, 14 points behind" |
| Reviewer | Checks the sums: odds add to 1, the simulated average agrees with the solved value, the state count is under the cap, and which moves on the route are VERIFY | "3 of 4 checks passed. 1 flag" |
| Quartermaster | Compares needs with the stash, names the shortage, looks up where to get it | "Short 5 Greed. Runs out first" |

The Boss's answer shows as soon as it exists, tagged "checking" until the Critic and Reviewer finish.

A small "How this works" link says plainly: the crew are parts of the solver, no AI model runs here, and it is arithmetic and simulation on your own machine.

### The event stream

Workers report through one typed **event stream**: states enumerated, table progress, each solve sweep with the states that changed, simulation batches with sample paths, critic comparisons, reviewer checks, the final plan. The crew panel and the swarm read only this stream. If it is not in the stream, it is not on the screen.

Write the event types at milestone 2. Until the real solver exists, a scripted **sample stream** in the same types drives the `/design` page and the tests. It is labelled "sample stream" wherever it shows. The product screen never reads it.

The engine stays pure and seeded: the same item, target, profile and seed give the same answer and the same show.

## 9. The swarm

- **One light per item state.** A simple craft has a small swarm. That is correct; do not pad it.
- **Where a light sits means something.** Finished states are the core. Each shell out from the core is one more wanted mod missing. The direction around the globe is what is in the way: junk prefixes, junk suffixes, rarity, locks. Spread within a group comes from a hash of the state, so the same craft always makes the same shape and different crafts make different shapes. One line of legend under the stage explains it.
- **Light follows the solve.** States appear as they are counted. Each sweep lights the states whose value changed; the wave runs outward from the core, because that is how the answer spreads. The swarm settles as the change falls toward zero.
- **Sparks are simulated crafts.** A sample of the 20,000 travels from "your item" toward the core. A craft that ran out fades where it stopped. The legend says what share is drawn.
- **Settled:** a slow drift. The route stays lit as a thread from your item to the core. Hover a light to see that state in words and the best move there.
- **Playback is separate from the answer.** Events are recorded and replayed over 4 to 10 seconds so they can be watched. The screen says "replaying the solve (3.1 s real)". Skip and replay are buttons. A profile setting skips it every time. With reduced motion on there is no playback, only the settled swarm, still.
- **Speed.** One draw call of points. Aim for 60 frames a second at 150,000 lights at 1920x1080 on Cameron's desktop. If frames run long, draw a sample and say so in the legend. Stop drawing when the tab is hidden. With no WebGL, show a still picture.

## 10. Where to get it

Two kinds of sourcing, kept apart:

- **Worked out from game data:** the lowest item level the target needs, each base's drop level, each essence's lowest area level and tier ladder, bench costs, which bench craft makes which mod.
- **Written by hand** in `data/sourcing.json`: where each currency, essence family and special base comes from, and where each bench craft unlocks. The game data does not hold these. Every entry needs a `cite` link or it does not ship. Each entry has a `checked` date that is empty until Cameron confirms it in game; until then the screen says "not checked in game yet".

Cover every ingredient a version 1 move can use, about 40 entries. poedb.tw can be fetched from this PC. The wiki refuses automated fetches here: ask Cameron to paste a page when the wiki is the only source.

## 11. Data: carry over, then audit for 3.30

Every model's training data ends before 3.30. Game facts come from the data files, the patch notes, Craft of Exile or Cameron. Never from memory.

**Carry over** from `C:\Projects\poe1-craft-advisor`, tracked files at `main` (commit `be54877`, tag `m2-parity`): `src/engine/`, `src/parse/`, `src/prices/`, `scripts/`, `test/`, `poc/`, `public/` (the committed data and prices, which the tests read), the build and test configs, `.github/`, and the `.claude/` safety net. Copy `BRIEF.md`, `STATUS.md`, `HANDOVER.md` and the working tree's `HANDOFF.md` into `docs/prior/` as records. Keep the proven rules listed under "Keep" in that handoff.

**Audit**, written up as `docs/data-audit-3.30.md` with what was checked, how, and the result:

1. Rebuild the data from the live source (last changed 28/12/2026 when this brief was written).
2. Strip the 3.30 mod text markup: `[key|shown]` becomes `shown`, `[word]` becomes `word`.
3. Tell the one, two and all mod locks apart, at their 3.30 costs.
4. Change the league to Covens everywhere it is hard-coded.
5. Read the patch notes from 3.30.0 to the latest hotfix, including 3.30.0d, e and f. Log every change that touches a version 1 move, with its link. The official notes are on pathofexile.com's patch notes forum, which refuses plain fetches from this PC. Read them in a browser tool, or on poedb.tw where it carries them, or ask Cameron to paste them.
6. All 10 parity scenarios pass on 3.30 data. Ask Cameron to re-read two of them from Craft of Exile as a spot check.
7. Add abyss jewels: class files from the `abyss_jewel` mods, parser support, and three parity scenarios Cameron reads from Craft of Exile. How many mods a rare jewel rolls is VERIFY until those pass.
8. Add Cameron's fresh 3.30 pastes as fixtures: an item with item rarity, a full lock, a one or two mod lock, a Ghastly Eye jewel.

## 12. The look

Build from `replica/`: `recon.md` says what each picture does and what Cortex takes, `design/tokens.json` and `tokens.css` are the values, `design/components.md` is every part with its states. The pictures in `replica/screens/` are for your eyes: they stay out of git and nothing from them ships.

Rules, each one checkable:

1. Colour is rare. Outside the swarm, accents cover under 2% of the screen. The pictures measure under 1%.
2. One type family, IBM Plex (Sans, Sans Condensed, Mono), served from the site. Numbers that change are mono with tabular figures.
3. Panels are set apart by space and hairlines. Square corners. Flat fills.
4. Labels are sentence case, small and muted. The big numerals are thin and quiet.
5. Light means data. The only glow is in the swarm, and each lit thing is a solver event.
6. Stillness is the default. Things move when the solver does something.
7. Every number says where it came from on hover and focus.
8. Words are plain, Australian English, and say what the thing is.
9. Empty, loading and error states are designed for every panel.
10. Keyboard works everywhere, focus is visible, contrast is AA or better.

## 13. Stack and repo

- TypeScript (strict), Vite, Preact with signals, Vitest. Styles are CSS modules over `tokens.css`; no UI kit and no utility-class framework, because the look has to be its own.
- The swarm is three.js points with a custom shader. Charts are hand-built SVG with d3-scale and d3-shape. Fonts from @fontsource. Offline through vite-plugin-pwa. Check each library's current documentation before using it.
- Solver in a pool of Web Workers, one fewer than the machine's cores, at most 8.
- Profile in the browser's local storage, with export and import.
- GitHub: public repo, MIT `LICENSE`, the footer line "not affiliated with or endorsed by Grinding Gear Games". Pages deploy on merge to `main`. Game data is rebuilt by one command after a patch and committed, so the data the tests ran on is the data the site serves. Prices are fetched at deploy and again weekly; the browser never calls poe.ninja. GitHub pauses scheduled jobs after 60 quiet days, so the data and price dates are always on screen.
- Safety net as in the old repo: guard and autosave hooks, a ruleset on `main`, the required `typecheck-and-test` check, squash merges, a tag per milestone. Copy them unchanged. Hooks load only when a session starts, so milestone 0 ends with a stop: Cameron opens a new session in this folder, and the hooks bind from then on.
- Traps: `docs/prior/HANDOFF.md` "Traps". Also on this PC: npm's blocked esbuild install script is harmless, and a doubled backslash in a Bash heredoc arrives single, so write source files with the Write tool.

## 14. Cameron decides

Ask these when you reach them, one at a time. Questions 1 and 2 wait for his answer. The rest have a default so nothing else waits.

| # | Question | Default until he answers |
| --- | --- | --- |
| 1 | Name, repo name, public or private. Ask once, before creating the GitHub repo. `poe-cortex` was free on his account on 30/12/2026 | Wait. Claude's suggestion: Cortex, `poe-cortex`, public |
| 2 | The look check at milestone 2 | Stop and wait. This one has no default |
| 3 | In game: with three prefixes, which one does "1 Prefix Modifier cannot be changed" protect? | Lock crafts for one and two mods stay off |
| 4 | In game: does the 8c bench reroll swap the mod or reroll its numbers? | Both bench rerolls stay off |
| 5 | Fresh 3.30 pastes (section 11, step 8) | Build with the old fixtures and synthetic ones |
| 6 | Craft of Exile readings: two alteration scenarios, three jewel scenarios, two spot checks. Read them yourself in a browser, one page at a time, or ask him | Transmute, alteration and jewels stay off; the 10 old scenarios stand |
| 7 | After version 1: fossils or Harvest first | Fossils, because their data is already in the files |
| 8 | Accent colours | Cyan for structure, amber for work, as in the tokens |

## 15. Build order

Each milestone ends when its check passes. Then update `STATUS.md` (what passed with the numbers, what is VERIFY, how much checking ran), set the `clone` column in `replica/features.csv`, open a pull request, merge it when the required check is green, tag it, and go on. Stop only for questions 1 and 2, at the end of milestone 0 so the safety hooks can load, or when a check still fails after two fixes.

Checking effort matches the change: one focused check for data, parser and page work. One adversarial review, by a fresh agent told to break it, for the solver and for the stash planner. No more than that.

| # | Milestone | Done when |
| --- | --- | --- |
| 0 | Repo, carry-over, safety net, a short `CLAUDE.md` | The carried tests give 140 passed and 1 skipped on the committed 3.29 data; the site deploys; Cameron has been asked to open a new session |
| 1 | 3.30 audit (section 11) | Every test passes on 3.30 data; the audit page exists; each open item is listed with its default |
| 2 | **Look check.** The event types; every component on a `/design` page in every state; the main screen laid out, with the swarm and crew running from the sample stream | Contrast report clean; `unslop` and `web-ui-quality-check` passes clean; screenshots at 1920x1080 in `replica/clone-screens/`; Cameron says yes |
| 3 | Moves and item states | For every move the odds add to 1 within 1e-9, and a simulation of the real engine agrees with the table within noise; every version 1 move is listed with how its rule is confirmed |
| 4 | Solver, with its event stream | The Step C tests pass, less the sell and alternative-target ones; the simulated average matches the solved value; a three-mod body armour solve is timed and reported against the aim of a first answer inside 5 seconds |
| 5 | Stash planner, profile, sourcing | Within 3 points of the exact answer on the small cases; every version 1 ingredient has a cited source or is listed as missing |
| 6 | Crew and swarm on the real event stream | Every line and light traces to an event; same seed, same show; the frame rate is measured and reported |
| 7 | The whole screen: three inputs, every output in section 6 | A paste, a Path of Building import and a hand-picked target each reach an answer; Cameron's three own fixtures do too |
| 8 | Finish: offline install, phone layout, final look passes, parity report | In `python -I C:\Users\camer\.claude\skills\replica-diff\parity.py replica/features.csv`, every must-have is `yes`, or `partial` with the section 14 question it waits on in its notes; the live site works with the network off |

The parity script lists missing work by area in alphabetical order. This table is the real order.

## 16. Risks

1. **The solver does not exist yet, so its speed is unknown.** Time it at milestone 4. If a three-mod solve passes 10 seconds, cut the per-method solves before anything else.
2. **The stash planner is a search, not a proof.** The small-case test is what keeps it honest.
3. **Sourcing is hand-written.** Cite or leave out.
4. **Scope.** The game has ten or more crafting systems. Each new one is its own module with its own parity scenarios, added after version 1.
5. **The reference video was not watched.** It sits behind Pinterest's login; only its cover frame was seen. Motion is inferred from stills, which is why the look check comes early.
6. **Weaker graphics cards.** The sample-and-say-so rule and the still picture cover them.

## 17. Where things are

| What | Where |
| --- | --- |
| This spec | `BRIEF.md` |
| Kick-off prompt | `PROMPT.md` |
| Look: recon, tokens, components, pictures | `replica/` |
| Done list and score | `replica/features.csv`, `replica/parity.md` |
| Proven engine, parser, data build, tests | `C:\Projects\poe1-craft-advisor` (read only) |
| What 3.30 changed, the traps, prior art | `C:\Projects\poe1-craft-advisor\HANDOFF.md`, then `docs/prior/` |
| Cameron's target build | `C:\Games\Exile UI - AW of Ranged Arms Necro - PoB code.txt` (a Path of Building code; good import test) |
