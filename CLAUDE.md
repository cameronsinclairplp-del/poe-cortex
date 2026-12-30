# Cortex: instructions for Claude Code

A crafting planner for Path of Exile 1, solo self-found only. Patch 3.30, league Covens. Static site, all maths in the browser.

Read `BRIEF.md` first: it is the spec and wins over every other file. Then `STATUS.md` for where the build is up to. `PROMPT.md` block 1 is the standing instruction. `docs/prior/` holds records from the repo this came from; its "Keep" and "Traps" lists in `HANDOFF.md` still apply.

## Rules

1. **Game facts are sourced.** They come from the data files, the patch notes, Craft of Exile or Cameron, never from memory. A rule with no source is marked `// VERIFY` in code, listed in `STATUS.md`, and its move ships switched off.
2. **The screen shows only what the solver did.** Every number, line and light comes from the event stream. The answer never waits for the show. The sample stream is for `/design` and tests only.
3. **Milestones in order** (`BRIEF.md` section 15). Each ends when its "Done when" check passes.
4. **Checking matches the change.** One focused check for data, parser and page work. One adversarial review each for the solver and the stash planner.
5. **Leave alone:** `poc/`, `test/parity/scenarios.json`, and the old repo at `C:\Projects\poe1-craft-advisor`.
6. **The engine stays pure and seeded.** Draw order follows the raw data file, so never re-sort the mods.
7. **The browser never calls poe.ninja.** Prices are fetched when the site is built, at most every 30 minutes.

## Look

- Build from `replica/design`. Use token names, never a raw colour. `replica/screens/` stays out of git.
- No UI kit ships. Run Cameron's four design skills on page work: `unslop`, `apple-motion`, `apple-look`, and `astryx` as a reference for component behaviour and keyboard patterns.
- Labels are sentence case. Plain words, Australian English, DD/MM/YYYY, 24-hour time.

## Git

- Use Bash for git: the guard hook does not see PowerShell.
- Never work on `main`. Start with `git fetch origin && git switch -c <name> origin/main`.
- Commit after every green test run. Finish a milestone with `STATUS.md` and `replica/features.csv` updated, a pull request, a squash merge once `typecheck-and-test` is green, and a tag.
- The Stop hook commits and pushes after every turn. Keep anything private out of this folder.
- `.claude/settings.json` and `.claude/hooks/` are Cameron's to change.

## Commands

```
npm test                 # engine, parser and parity
npm run typecheck
npm run build
npm run dev
npm run build-data       # RePoE to public/data
npm run snapshot-prices  # poe.ninja to public/prices
```
