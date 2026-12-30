# Handover — the one place to look

> **Superseded 30/12/2026.** Start at `HANDOFF.md`. This file is kept for Step C, the full solver rules. Step C was written for patch 3.29; `HANDOFF.md` lists what 3.30 changed.

Updated 05/09/2026 (night). Step B is merged and tagged; Step C is the current prompt. Written for Claude Code inside the Claude desktop app (Fable 5.1). You paste prompts; it runs the commands. You never run a command yourself.

## Where things are

| | |
|---|---|
| Done | Foundation (M1–2), GitHub + safety net, M3 parser (PR #2), parity 10/10 against Craft of Exile + per-type tiers + your three items (PR #3, squash `be54877`, tag `m2-parity`). 22 fixtures, 141 tests. |
| Now | Run Step C (M4+M5 actions, abstract state, solver; new session, ultracode ON) → merge PR #4, tag `m5-solver` → Step D (UI) from Cowork. |
| Finished means | You paste an item, pick a target, get the next step, cost and odds, on the Pages site. Step D (UI) after Step C. |

## The finish line, step by step

**Step A — done 05/09/2026.** PR #1 merged (9976b87), milestone 3 parser built on `m3-parser` with 19 public fixtures, PR #2 open. The prompt is in this file's git history.

**Step B — done 05/09/2026.** PR #3 merged (`be54877`), tag `m2-parity`. Parity stage 1 bit-identical to the POC, stage 2 10/10 against Craft of Exile (chaos/alch within 1.5%, essences within 3.3%, CoE's Simulator agrees with us). Tier ladders keyed (group, side, type): 13,844 tiers moved, every one explained, no parity tier moved. Parser tier cross-check is a warning. Your three items parse: staff 0 warnings (Stone Singer's Tier 1), magic Titan Plate 0 warnings, Twilight Regalia 1 declared warning (the fractured "of the Underground" is `DelveDexterityGemLevel1`, delve domain, kind "other"). Open: VERIFY 13 (amulet spell damage tier count), VERIFY 20 (essence Calculator offsets). Prompts are in this file's git history.

**Step C — milestones 4 + 5: actions, abstract state, solver (new session, ultracode ON).** Paste after PR #3 is merged and tagged:

```
Read CLAUDE.md, STATUS.md, then BRIEF.md §3 (all three layers), §5 v1 scope and §7 milestones
4–5. `git fetch origin && git switch -c m4-m5-solver origin/main`. Verification budget: one
adversarial workflow over the finished solver, not a swarm per change; say what ran in STATUS.md.

1. Milestone 4, actions. src/engine/actions.ts: a registry where every action has
   applicability(state), cost(prices) and transition(state) → outcome distribution. v1 set:
   Transmutation, Alteration, Augmentation, Regal, Chaos, Alchemy, Scouring, Exalted, Annulment;
   every essence in the class file; bench add crafted mod (each bench option from the class file,
   cost from crafting_bench_options, one crafted slot unless the multimod metamod is on);
   bench remove crafted mods; the four metamods (Prefixes/Suffixes Cannot Be Changed, Cannot roll
   Attack/Caster Modifiers) with their effect on chaos, scour, alt, annul, exalt, regal and the
   rerolls; the 3.29 bench rerolls (3 mods for 3c, 1 mod for 8c: implement as "remove k random
   removable explicit mods, then add k random eligible mods", marked VERIFY 3.29-REROLL until
   Cameron confirms in game); buy fresh base (cost = BaseType price from the snapshot, else
   user-entered); sell (value from the target spec, 0 by default).
   Rules to encode, each marked VERIFY where BRIEF §9 says so: magic items hold 1–2 mods
   (transmute/alt split VERIFY — fetch craftofexile.com's Basics/Advanced page for the number;
   if unavailable use 50/50 and flag it); annul cannot remove fractured mods and can remove crafted
   ones; scour keeps fractured mods; metamods block their side from chaos/scour/alt/annul as the
   game does; "cannot roll attack/caster" removes mods carrying the attack/caster tag
   (RePoE implicit_tags) from the eligible pool.

2. Abstract state. src/solver/abstract.ts exactly as BRIEF §3 Layer 2: rarity, per-pick status
   (absent | below-tier | ok | ok+fractured; a pick may be "k of n"), junk prefix/suffix counts,
   junk attack/caster flags, craftedCount, metamod, influence. A target pick is (group, side,
   type, minTier): type is required when the group holds more than one type on that base
   (STATUS.md ladder section) and may be omitted when it is unique, which is why
   test/parity/scenarios.json has none. Two things the brief does not spell out: mods of kind
   "influence", "other" or "unveiled" occupy their slot and are junk the usual actions can
   remove, but no v1 action can put them back; and fractured mods that are not picks are
   permanent junk. Chaos, scour, annul and the
   rerolls cannot remove them, they hold their slot forever and count against the three per side.
   Carry them as fractured junk counts per side, separate from removable junk. The parser already
   marks mods the pool cannot produce (kind "other", e.g. the fractured Delve suffix on the
   Twilight Regalia fixture); the state must accept those on the item without trying to roll
   them. Concrete Item + Target → state; outcome → state. Single-mod actions get exact
   closed-form transitions from pool weights (blocked groups, open sides, metamod tag
   exclusions); full rerolls get Monte Carlo transitions computed once per (action, constraints)
   and cached (afterstates). Every transition's probabilities sum to 1 within 1e-9, and a Monte
   Carlo of the concrete engine must agree with the abstract table within noise for every action;
   that is the milestone 4 test. Item → state must work on all three of Cameron's fixtures
   (test/fixtures/items/rare-staff-*, rare-body-armour-fractured-*, magic-body-armour-*).

3. Milestone 5, solver. src/solver/mdp.ts: value iteration with sell and finish as terminal
   values, gamma = 1, a per-click cost (default 0.1c, user-settable), stop when the change is under
   0.01c. Outputs: policy (argmax per state), V(current state), the next step. src/solver/rollout.ts:
   simulate the policy 20,000 times from the current state using the cached tables: mean, median,
   p90, worst, P(finished within budget B). Alternative targets are extra terminal states with a
   sell value. State budget: cap picks at 4, merge "k of n" picks, refuse with a clear message
   above 150,000 states. Package engine + solver for a Web Worker (a single solve(request) entry
   point, no DOM). Milestone 5 tests: essence-only target → M − V(fresh) ≈ essence price ÷ p;
   the policy prefers the cheaper of essence vs chaos when prices flip; sells when an alternative
   target is hit and its value beats continuing; rollout mean matches V within noise; a
   3-pick body armour solve finishes under 3 s in Node.

4. `npm test`, `npm run typecheck`, `npm run build`. STATUS.md: milestones 4 and 5 with the
   numbers, every VERIFY hit, the verification that ran. Commit, push,
   `gh pr create --fill --base main`. Stop. Do not start the UI.
```

This is the long one (ultracode will run workflows; that is wanted here). Let it finish. When it stops with PR #4, paste:

```
PR #4 is done. Merge it and tag it.
1. `gh pr view 4 --json state,statusCheckRollup`. If the checks are green, `gh pr merge 4 --squash --auto`
   and poll `gh pr view 4 --json state` until MERGED. If a check is red, report why and stop.
2. Without switching branches: `git fetch origin && git tag -a m5-solver origin/main -m "Actions, abstract state, solver" && git push origin --tags`.
3. Report the merge commit and the tag. Stop.
```

Then paste Claude Code's Step C report to Cowork for the Step D prompt.

**Step D — milestone 6 (UI on Pages).** Ultracode off. Prompt from Cowork after Step C. This is the "usable" line: paste item → target → next step, cost, odds.

You never run commands yourself. Every step ends with a PR; a "merge it and tag it" prompt like the one above is how each one gets merged. Merging deploys to `https://cameronsinclairplp-del.github.io/poe1-craft-advisor/`.

## Done on 05/09/2026 (for the record)

Parts 1–3 (folder, brief, POC, M1–2 build, GitHub, fix-ups). Guard v1 tested and found wanting; guard v2 blocks `git switch main` outright and hook-file edits; proven in a fresh session. Repo-local git identity set. PR #1 CI green, ruleset `protect-main` active, Pages enabled.

## Ultracode: when to have it on

Ultracode = `xhigh` effort plus Claude Code orchestrating multi-agent workflows for every substantive task. That is what spawned the eight reviewer agents and turned milestones 1–2 into an hours-long run. `CLAUDE.md` cannot switch it off; only you can, per session.

- **Off** for Part 2, Part 3 and milestone 3 (parser). Mechanical work; one pass is enough. In the session, type `/effort high` before pasting the prompt (or move the effort slider in the model picker to `high`).
- **On** for milestones 4 and 5 (actions + abstract state, solver). Adversarial verification earns its cost there.
- If a session still spawns workflows after `/effort high`, ultracode is set persistently: open `%USERPROFILE%\.claude\settings.json` and remove `"ultracode": true`, then turn it on per session from the model picker when you want it.

## What the safety net is

Two layers. Either alone is not enough.

1. **On your machine (Claude Code):** `.claude/settings.json` installs two hooks; the docs confirm hooks fire the same way in the desktop app as in the terminal. `guard.mjs` runs before every shell command and every file edit Claude Code issues and blocks the ones that make mistakes unrecoverable (force push, `reset --hard`, `checkout --`/`restore` on the worktree, `git clean`, `stash drop`, `branch -D`, amend, recursive `rm`, touching `.git`, deleting on GitHub), blocks switching to `main` at all (so nothing can be committed there, even in a one-line `switch && commit`), and blocks edits to the hook files themselves. `autosave.mjs` runs every time Claude Code finishes a turn on a branch: commits whatever is uncommitted as `autosave <time>` and pushes it, and prints `AUTOSAVE FAILED` if it cannot. v2 was tested against 44 commands and file edits. Known limit: the guard fails open if its file is missing from the worktree (only on commits older than the safety-hooks commit) or if `node` is not on PATH.
2. **On GitHub:** a ruleset on `main` (`.github/ruleset-main.json`) refuses force pushes and deletions, and only lets `main` change through a pull request whose `typecheck-and-test` CI check is green. It binds everyone, you and any GitHub Actions token included. Squash merge keeps `main` readable despite the autosave commits on branches.

Net effect: everything Claude Code does is on GitHub within a turn; `main` is always a tested, known-good state; every milestone gets a tag you can return to. Not covered: your own terminal (the hooks only bind Claude Code), and a secret committed to a public repo (rotate it; history is public). There are no secrets in this project.

## Archive — Parts 1–4 (completed 05/09/2026)

Part 1 folder + brief + POC. Part 2 GitHub setup (repo, ruleset, Pages, PR #1). Part 3 fix-ups (deploy-time prices, level-independent tiers, Royale bases out). Part 4 superseded by "The finish line" above. The prompts that were used are in this file's git history if ever needed.
