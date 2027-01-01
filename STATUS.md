# Cortex: where the build is up to

Updated 31/12/2026.

| # | Milestone | State |
| --- | --- | --- |
| 0 | Repo, carry-over, safety net | **Done 30/12/2026**, tag `m0-carry-over-done`. Live at https://cameronsinclairplp-del.github.io/poe-cortex/ |
| 1 | 3.30 audit | **Done 30/12/2026**, tag `m1-audit-done`. Written up in `docs/data-audit-3.30.md` |
| 2 | Look check | **Done 30/12/2026**, tag `m2-look-check-done`. Cameron said yes to the look |
| 3 | Moves and item states | **Done 30/12/2026**, tag `m3-moves-done`. Every rule is in `docs/moves-3.30.md` |
| 4 | Solver, with its event stream | **Done 30/12/2026**, tag `m4-solver-done` |
| 5 | Stash planner, profile, sourcing | **Done 30/12/2026**, tag `m5-stash-done`. The profile page is milestone 7 |
| 6 | Crew and swarm on the real event stream | **Done 31/12/2026**, tag `m6-live-done` |
| 7 | The whole screen, with your own item | **Done 31/12/2026**, tag `m7-inputs-done` |
| 8 | Finish | **Done 31/12/2026**, tag `m8-finish-done`. The tag is only set once the live site has solved a craft with the network off |
| 1.1 | Fossils, and starting points for early maps | **Done 31/12/2026**, tag `v1.1-fossils-done` |

## Version 1.1

Cameron's call, 31/12/2026: fossils, sourced from Delve because the league is solo self-found, and whatever helps most at level 84 in tier 6 maps. That answers question 7.

**What was built:**

- Fossils are a method of their own, with their own line in the crew: 16 fossils, one to three in a resonator, spent from the stash one by one (`src/engine/fossil.ts`, `src/solver/model.ts`).
- "Fossils to look for", beside the needs: the best one, pair and three for this target, each against a Chaos Orb, with where to Delve for each, what Niko charges and which maps give Sulphite (`data/sourcing.json`).
- The profile knows the highest map tier. It starts at 6. A fresh base starts at that item level, and the base picker says when a level needs higher maps.
- The target picker offers up to three common early targets for the base, at tiers its item level can roll (`src/craft/quick.ts`).
- A route step that needs more than the stash holds now says "Do it again while you have one".

**Proved:**

- 454 tests passed, parity included. Typecheck and build are clean.
- Fossil odds match Craft of Exile on six readings (`docs/moves-3.30.md`, "Fossils"), and the exact tables match real rolls in the engine within 1.7 sigma.
- What they are worth, on a plate at item level 73 for life and two resistances: 20 Chaos Orbs alone finish 22.6% of the time. With 12 Pristine and Prismatic pairs as well, 33.5%.
- Checked in the browser on a phone width and at 1440 wide, no sideways scroll and no console errors.

**Known limits:**

- Fossil and resonator sources come from poedb and read "Not checked in game yet".
- With no counts entered, the route weighs scarcity by trade prices, which makes fossils look dearer than they are to someone who Delves. Counts fix it.
- The one-tap targets are plain good early asks, picked by hand. They are not taken from a build.

**Adversarial review:** one, by a fresh agent told to break the solver change. It reproduced six faults. Four are fixed outright, each with a test in `test/solver/fossilReview.test.ts`:

- More fossils in the stash could lower the chance, from 93% to 71% on one belt, because only the few best mixes were kept and the kind held most of was dropped. Every fossil in the stash now has a mix of its own at each size, and there is always a set of mixes that share no fossil.
- Life regeneration for minions is both a prefix and a suffix on the Ghastly Eye, and the odds let both land. They were up to a sixth too high with Pristine. No group comes twice now.
- On a fractured item, with that switch on, mixes were picked as if nothing were fractured.
- Labels: fossils that were switched off read "Nothing it can do", a finished item was still told which fossils to look for, and a method with none of its own currency in the stash was given a chance that alchemy had earned.

Two are eased, not closed. Set-up was slow on rings, wands and staves; it is about three times quicker, and the slowest of the random targets took 1.1 seconds on a busy machine. An exalt straight after a fossil roll still assumes ordinary junk on the item ("One approximation" in `docs/moves-3.30.md`).

After the fixes, the reviewer's own comparison was run again: 286 random targets and 188 fractured items against every possible mix, and none had a mix more than 2% better than the one named.

## Milestone 8

**What was built:**

- Cortex installs as an app and works offline. The first visit keeps 55 files, 3.2 MB: the page, the game data for every item class, the prices and the fonts. The design pages are not kept (`vite.config.ts`).
- A newer build never reloads the page by itself. "Load the new version" appears in the top bar and waits for a click (`src/ui/useUpdate.ts`). It looks for one every six hours while the page is open.
- The phone layout puts the answer first. With no item yet, the paste box comes first instead. Dialogs fill the screen, and on a touch screen every control is at least 36 pixels tall with 16 pixel text in the fields, so an iPhone does not zoom in.

**Proved:**

- 404 tests passed, parity included. Typecheck and build are clean.
- In Chrome, with the build served under the live site's path: loaded once, the server stopped, the page reloaded, and a fresh Vaal Regalia solved in 0.1 seconds.
- One script over the page, every dialog and every tab at 320, 375, 768, 1280, 1440 and 1920 wide: no sideways scroll, no text cut off by its box, no control without a name. Text on the page, in the target dialog and on the profile's stash tab has at least 4.5 to 1 contrast.
- Every must-have in `replica/features.csv` is `yes` but one, which is `partial` and waits on question 3.

**Known limits:**

- The app's own browser pane does not allow the offline worker, so offline has to be checked in a real browser.
- The phone checks used an emulated screen, not a real phone.
- The MacBook's frame rate has not been measured. Add `?fps` to the address to see it.

**Checking that ran:** one focused check, as above.

## Milestone 7

**What was built:**

- Three ways in, all on the front page. Paste an item anywhere on the page. Import from Path of Building: the code, then one of the build's rare items, then the mods to ask for (`src/craft/pob.ts`). Or start from a fresh base and pick the mods by hand (`src/craft/families.ts`, `src/craft/target.ts`).
- The target picker: every mod the base can hold, in two columns, each opening to its tiers with their item level and weight. Up to four must-haves, and any of them can be "any one of these", up to eight mods in all.
- The profile page: counts, spare bases, currency never to use, bench crafts not unlocked, methods, unconfirmed moves, patience, and skipping the replay. It exports and imports.
- Counts typed beside the route solve again 0.7 seconds after the last key, and the field keeps its place.
- Pasting the item again keeps the target. If the new base cannot hold a mod, it is taken out and the page says so. A reload brings back the last item and target.
- Bench steps on the route say where the craft unlocks. The set-craft pages under `/design/solve/` are gone: the front page does their job.

**Proved:**

- 404 tests passed, parity included. Typecheck and build are clean.
- In the browser at 1920 by 1080: Cameron's plate, staff and regalia, a made-up Path of Building code, and a hand-picked fresh ring each reached an answer. The answer came 0.17 to 0.28 seconds after the target was saved.
- The build reader was also run on two of Cameron's real builds, which are private and not in this repo.
- Bench-only targets match the engine over 200,000 moves on each of two crafts, worst 3.1 sigma.

**Found and fixed on the way:**

- The odds chart could be drawn against a spare base that every craft uses exactly one of. It now follows the main ingredient whose use varies.
- Stash rows from the last craft stayed up after the target was emptied.
- The needs table said "0 short" for something never counted. It shows a dash.

**Known limits:**

- A pobb.in link cannot be read from another page, so Cortex asks for the code.
- Where two sets of mods fit a build's lines, the likeliest is shown with a warning to check the tiers.

**Checking that ran:** one focused check, as above.

## Milestone 6

**What was built:**

- The main screen runs on the real solver, in a worker. It ran on three set crafts until milestone 7. Add `?fps` to the address for the frame rate.
- Game data and prices load in the browser (`src/data/load.ts`), and one hook runs a solve and hands its events to the screen (`src/ui/useSolve.ts`).
- The show is paced by what each event is, not by how long the computer took over it (`src/stream/player.ts`). Before this, a slow computer gave a different show, and the simulated crafts flashed past in one frame.
- Each sweep's light now runs from the core outward, one shell at a time.

**Proved:**

- 355 tests passed, typecheck and build are clean.
- On a real solve (`test/stream/show.test.ts`): every light, spark and route point is a state the solver sent; every number the crew says is in the events up to then; the same craft and seed give the same show frame by frame, with the solver's clock at 1 ms and at 37 ms an event. The crew test was checked by making one line wrong by one, and it failed.
- Two replays of the plate in Chrome: 8.92 seconds each, 103 changes in the crew panel each.
- Frame rate in Chrome, window 1920 by 911, on the home desktop (RTX 4090, 144 Hz): 144 a second at 150,000 lights with no frame over 17.5 ms, on the sample stream; 144 a second through the whole 68 seconds of the ring, 35,988 real lights, with the slowest frame 18 ms. The MacBook has not been measured.

**Found and fixed on the way:**

- The swarm froze for 0.3 to 1 second as each solve ended. Labels only a screen reader sees spilled out of the side panels, and the needs table out of its own, so the page grew, a scrollbar came, and the canvas changed width. The panels hold them now.
- With two wanted mods, the outer ring was labelled 3. "You have 900" was cut off at the edge of the odds chart.

## Milestone 5

**What was built:**

- The stash planner (`src/solver/stash.ts`). It looks for the route that makes the most of what you have, plays 20,000 crafts with the stash counted down, and moves to the next best route each time something runs out. The chance is the share that finished.
- The solve reads the stash (`src/solver/solve.ts`): the chance, what runs out first, what each method would manage alone on the same stash, and your item against a fresh base. No chance is given until everything a typical craft uses has a count.
- The profile (`src/profile/profile.ts`): counts, spare bases for each base type, currency and methods switched off, bench crafts not unlocked, unconfirmed moves switched on, patience, and whether to skip the replay. It is saved in the browser and can be exported and imported. The page for it is milestone 7.
- Sourcing (`data/sourcing.json`, `src/sourcing/sourcing.ts`). What the game data says is worked out; the rest is written by hand from a cited page.

**Sources:** 119 of 122 ingredients have one. Missing: Sacred Orb, Essence of Desolation, Essence of Trickery. 660 of 743 bench crafts have a place they unlock; the other 83 are worded differently on the cited page, so they say nothing. Every hand-written entry reads "Not checked in game yet" until Cameron confirms it and fills in its `checked` date.

**Proved:**

- 347 tests passed, typecheck and build are clean. Parity with Craft of Exile is still 10 of 10.
- Planner against the exact answer: 135 random small crafts it was not tuned on, most with an item in hand, all within 3 points. Worst 2.21, average 0.14. Every craft the review caught it on is now within 1 point, on five seeds each.
- Timed in the browser worker on the home desktop. First answer, first chance, then everything: a three-mod plate 0.1, 0.4 and 5 seconds; a four-mod plate 0.2, 0.6 and 5; a ring with eight options, 36,000 states, 1.0, 5.6 and 64. The ring uses about 0.7 GB.

**Adversarial review:** one, by a fresh agent told to break it. It reproduced 11 faults. Ten are fixed, each with a test. The last was a list of small ones, and what is left of it is under "Known limits". The ones that mattered:

- The planner was 4 to 9 points under the exact answer on some rare items already in hand. It moved one weight at a time and got stuck. It now also starts from weights drawn at random and follows the best few.
- A route that leaned on an unconfirmed rule only after something ran out carried no flag. Every rule used by any simulated craft is flagged now.
- "Runs out first" could name something still in the stash. It now means none left, or too few for the move the route wants.
- A craft with stock left but no move to make read as "ran out". It now says it is stuck.
- 100,000 alterations took 412 seconds. It takes about 8.

**Known limits:**

- On crafts too big for the exact answer, how far the plan is from the best is not known. The biggest ring gets only two tries at its plan.
- Where a base with one of four special tags drops (abyss jewels are one) has no source yet, so the screen says it is not known. The tags are in `data/sourcing.json` under `missingBases`.
- The game data gives Shrieking essences an area level of 73. The cited page only mentions upgrading and corrupting, so the text says only that. One for Cameron to settle in game.

## Milestone 4

**What was built:** the solver (`src/solver/policy.ts`), the 20,000-craft simulator (`rollout.ts`), scarcity weights seeded from the price snapshot (`weights.ts`), the route in words (`route.ts`, `words.ts`), and one entry point that reports everything through the event stream (`solve.ts`), run in a Web Worker (`worker.ts`, `client.ts`).

**Proved:**

- 292 tests passed, typecheck and build are clean. Parity with Craft of Exile is still 10 of 10.
- The simulated average matches the solved value on a plate, a ring, a Ghastly Eye and a wand, within 4 standard errors. The ring looked 3 sigma low on one seed, so it was run again on 60 seeds of 250,000 crafts: the gap was under 0.1%.
- The solved route, played move by move on real items with the real engine for 400,000 moves, costs what the solve says on all four.
- No one-method route ever beats the full solve, and no state has a better move than the one picked.
- Every direction in the route text was read back the way a player would read it, 569,000 results over four crafts, and sends them where the solve goes. Rare results that take too many words are sent to a paste.
- Timed in the browser worker on the home desktop, first answer then everything: a three-mod plate 0.09 to 0.16 and 0.14 to 0.21 seconds; a four-mod plate 0.13 and 0.5; six perfect mods on a plate, 22,000 states, 1.8 and 5.2; a ring with eight options, 36,000 states, 1.0 and 4.4. The aim was a first answer inside 5.

**Differs from the brief:**

- One worker, not a pool of up to eight. A whole solve takes under half a second for a three-mod plate, and sending the state tables to other workers would cost more than it saves. The stash planner can start more if it needs them.
- The solve works out each choice of moves exactly, then improves it, in place of plain value iteration. It ends at the same answer in 5 to 10 rounds where a 5,000-roll craft would take thousands. Each round is one sweep on the screen.
- No chance of finishing is stated yet. That needs stash counts, which are milestone 5, so the stream carries none and the parts ask for counts instead. Methods are compared by how much they use: "1.2 times the use".

**Adversarial review:** one, by a fresh agent told to break it. It reproduced 16 faults and all are fixed, each with a test in `test/solver/review.test.ts`. The ones that mattered:

- A craft that goes round one loop many thousands of times stopped being worked out too early and came out at 42% of its true value, with a check that still passed. The evaluation is now exact and has no loop to settle (`src/solver/chain.ts`). The same change took one craft from 241 seconds to 0.14.
- A method that needs millions of steps crashed the simulator.
- A mod could be named after one that cannot roll on that base, such as Energy Shield for Armour.
- Now and then a result was sent to the wrong step, because only results the sample had met were described.
- A shared route was credited to a method with no part in it, and a method that is not certain to finish was said never to.

It tried 1,216 random crafts against its own solver, and 8 simulator comparisons against its own step-by-step play, and could not break either.

**Known limit:** a step's percentages are averages over every state that uses the step, so a single item can be better or worse than the figure beside it.

## Milestone 3

**What was built:** every version 1 move on a real item (`src/engine/craft.ts`), item states with exact odds for every move between them (`src/solver/model.ts`), and a pasted item turned into a state (`src/solver/fromItem.ts`). Nothing is sampled: a roll is added up over every shape an item can take.

**Proved:**

- Every move's odds add to 1 within 1e-9, on every state the check reached: 114,000 rows over four crafts (body armour, wand, ring, Ghastly Eye).
- 800,000 moves done to real items land where the tables say: about 2,400 outcomes compared, worst 2.9 sigma. The reroll tables were also checked alone, 200,000 independent rolls each, and match.
- Both alteration scenarios are within 5% of Craft of Exile: 1.569% against 1.581%, and 0.0723% against 0.0755%. Transmutation and alteration are on.
- All three of Cameron's items turn into states with the right moves on offer.
- A three-pick body armour has 2,604 states and its tables take about a third of a second.

**Left out until confirmed:** `docs/moves-3.30.md` has the list. Leaving a move out can make a route look dearer than it is, never cheaper. Five of them can be switched on in the profile since milestone 5.

**Checking that ran:** one focused check, as above. The adversarial review comes with the solver.

## Milestone 2

**To look at:** `npm run dev`, then `/design/screen/` for the main screen and `/design/` for every part in every state. Both run from the sample stream and say so. Screenshots at 1920x1080 are in `replica/clone-screens/`.

**What was built:**

- One typed event stream (`src/stream/`). The answer reads what has arrived; the show reads a playhead that stretches the solve to between 4 and 10 seconds.
- The swarm (`src/swarm/`): one light per item state, one draw call for the lights. A light's place comes from the state itself.
- Every part in `replica/design/components.md`, and the main screen.
- `/` is still a holding page. The sample is not in its bundle.

**Proved:**

- 191 tests passed. Typecheck and build are clean. Parity is 10 of 10.
- Contrast: 25 pairs, 0 failing.
- 144 frames a second at 150,000 lights at 1920x1080, during the solve and after it. Measured in Chrome on the home desktop (RTX 4090), which is the screen's own limit. The MacBook is not measured.
- No sideways scroll, cut text, unlabelled control or target under 20 pixels at 320, 768 and 1280 wide. At 1440 and 1920 the only finding was short footer links, since fixed.
- Keyboard order, focus rings and Escape work. Reduced motion shows the settled swarm with no playback. Without WebGL there is a still picture.

**Found and fixed on the way:** at 144 Hz the replay stopped just short of its end and never finished. A stopped solve left crew lines lit. Both have a test now.

**Trap:** the app's own browser pane stops drawing when it is out of view, so it reads 1 to 8 frames a second on any page, the empty one included. Measure frame rates in a separate Chrome.

**Checking that ran:** one focused pass over the page, with the `unslop`, `apple-motion`, `apple-look` and `web-ui-quality-check` lists. No separate reviewer.

Direction for the look: an instrument in a dark room. Exact, patient, unhurried. The swarm is the one bright thing and everything around it stays quiet. `astryx` is a reference for component behaviour and keyboard patterns only; `BRIEF.md` section 13 rules out a UI kit.

## Milestone 1

**Proved on 3.30 data:** 166 tests passed, 0 skipped (on GitHub 165 and 1 skipped: it needs the raw download cache). Typecheck and build are clean. All 10 older parity scenarios are within 5% of Craft of Exile and their hit counts still equal the proof of concept bit for bit. The three new jewel scenarios are within 5% too.

**What changed:**

- Data rebuilt from RePoE of 28/12/2026. No gear weight moved from 3.29. Prices are from the Covens league.
- The bench locks for one, two and all mods are told apart, with their 3.30 costs in the data.
- Abyss jewels parse and roll. A rare one gets three mods 65% of the time and four 35%, at most two a side.
- All 17 patch note threads to the 3.30.0f hotfix are read. The forum answers a plain download, so the brief's note that it refuses is out of date.
- Prices refresh at each deploy and every Monday at 02:17 Perth time.

**Craft of Exile:** its 3.30 calculator was read by hand. Pools match on three bases, both spot checks match the older readings exactly, and the readings are in `test/parity/scenarios-3.30.json`. The ten in `scenarios.json` are untouched.

**Checking that ran:** one focused check, as above, then the same suite on GitHub before the merge.

## Milestone 0

**Proved on the committed 3.29 data:** 140 tests passed, 1 skipped (it needs the raw download cache). Typecheck and build are clean. All 10 parity scenarios are within 5% of Craft of Exile, and their hit counts equal the proof of concept bit for bit.

**Copied from `poe1-craft-advisor` at `be54877`:** engine, parser, price types, scripts, tests, `poc/`, `public/`, build configs, workflows, hooks. The hooks, settings, ruleset and workflows are byte for byte the same. `docs/prior/HANDOVER.md` and `HANDOFF.md` come from that repo's working tree, because the committed `HANDOVER.md` is an older version of Step C.

**Changed on the way in:**

- Name, page title and description. A holding page stands in until milestone 2.
- The two download scripts call themselves `poe-crafting-planner`. The old name carried a GitHub account link.
- `npm audit fix`, non-breaking only: vite 8.4.6, vitest 5.1.2. Six advisories remain, all in the build tool `@preact/preset-vite` pulls in. None reach the site.
- Each parity scenario runs on its own thread (`test/parity/scenarioWorker.ts`). Same rolls and seed. 42 seconds became 30; what is left is two runs of 2,000,000 rolls, which one seed keeps in order.

**Checking that ran:** one focused check, as above, then the same suite on GitHub before the merge.

**Bootstrap:** the first commit (brief, look, licence) went straight to `main`, because an empty repo needs one. Everything since goes through a pull request.

**First deploy:** the price step failed, as expected: poe.ninja no longer lists Allflame, so the site carries the committed prices from 05/09/2026. Fixed in milestone 1.

**Known trap:** `guard.mjs` reads `-f` anywhere after `git push` on the same command line as a force push. Give `git push` its own command.

## Moves that ship switched off, and what is VERIFY

Both lists are in `docs/moves-3.30.md`, with what each one waits on. In short: locks for one or two mods, the two bench rerolls, essences the base cannot normally take, rerolls that have to keep a locked or fractured mod, scouring a fractured item, adding a mod to a locked side with room, and bench crafts on magic items.

Also open: the Assembled Eye is not on Craft of Exile, so its odds use the rule confirmed on the other jewels.

## Questions for Cameron

Question 2 answered 30/12/2026: yes to the look, with no changes asked for.

Question 1 answered 30/12/2026: Cortex, `poe-cortex`, public. Question 6 needs nothing from Cameron: the readings are done.

Question 7 answered 31/12/2026: fossils.

Open, none of them blocking. Cameron said on 31/12/2026 that questions 3, 4, 5 and 9 make no sense to him as written, so do not put them to him again like this. If one is ever needed, ask in plain words, one at a time, at the bench. The moves stay off until then:

- Question 3: which of three prefixes does the one-mod lock protect?
- Question 4: does the 8 Chaos reroll swap the mod, or reroll its numbers?
- New, question 9: use a Chaos Orb on a rare with "Prefixes Cannot Be Changed" and three prefixes. How many mods does it end with over a few tries? If it is never more than six and sometimes four, kept mods count inside the roll. This switches on the most useful missing move.
- Question 5: fresh 3.30 pastes of an item with item rarity, a full lock, a one or two mod lock, and a Ghastly Eye jewel.

The rest are asked when reached; the build carries on with the defaults in `BRIEF.md` section 14.
