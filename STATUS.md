# Cortex: where the build is up to

Updated 30/12/2026.

| # | Milestone | State |
| --- | --- | --- |
| 0 | Repo, carry-over, safety net | **Done 30/12/2026**, tag `m0-carry-over-done`. Live at https://cameronsinclairplp-del.github.io/poe-cortex/ |
| 1 | 3.30 audit | **Done 30/12/2026**, tag `m1-audit-done`. Written up in `docs/data-audit-3.30.md` |
| 2 | Look check | **Done 30/12/2026**, tag `m2-look-check-done`. Cameron said yes to the look |
| 3 | Moves and item states | **Next** |
| 4 to 8 | | Not started |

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

## Moves that ship switched off

Nothing is wired up yet. These stay off until the thing named here happens.

| Move | Waits on |
| --- | --- |
| Locks for one and two mods | Cameron, in game: which of three prefixes does the 1-mod lock protect? |
| Bench rerolls of three mods and one mod | Cameron, in game: does the 8c reroll swap the mod or reroll its numbers? |
| Transmute, alteration | The magic item roll, milestone 3. Its two Craft of Exile readings are in `test/parity/scenarios-3.30.json` and show one mod or two with equal chance |

## VERIFY, carried and still open

Full notes are in `docs/prior/STATUS.md`, under the same numbers. Milestone 3 goes through all of them.

| No. | Unconfirmed |
| --- | --- |
| 3, 17 | Essence-only mods get a tier from their value; the game prints none |
| 4 | Tags added part-way through a roll do not change later odds |
| 5 | Essences that force a mod the base cannot normally roll are refused |
| 6 | Rune daggers and warstaves have no essences in the data |
| 9 | Runic bases cannot roll the top five ward tiers in the data |
| New | The Assembled Eye is not on Craft of Exile; its odds use the rule confirmed on the other jewels |
| 12 | Annulment against fractured and crafted mods |
| 13 | An amulet spell damage tier that disagrees with the game |
| 14, 15, 16, 19 | Reading ranks, unveiled tiers, Vestigial bases and still-veiled mods from a paste |
| 20 | Essence odds sit up to 3.3% off Craft of Exile's calculator |

## Questions for Cameron

Question 2 answered 30/12/2026: yes to the look, with no changes asked for.

Question 1 answered 30/12/2026: Cortex, `poe-cortex`, public. Question 6 needs nothing from Cameron: the readings are done.

Open now, none of them blocking:

- Question 3: which of three prefixes does the one-mod lock protect?
- Question 4: does the 8 Chaos reroll swap the mod, or reroll its numbers?
- Question 5: fresh 3.30 pastes of an item with item rarity, a full lock, a one or two mod lock, and a Ghastly Eye jewel.

The rest are asked when reached; the build carries on with the defaults in `BRIEF.md` section 14.
