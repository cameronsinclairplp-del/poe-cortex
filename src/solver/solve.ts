// One craft, start to finish, reported through the event stream (BRIEF.md sections 7 and 8).
//
// Runs anywhere: no page, no clock of its own, no randomness but the seed. The answer goes out as
// soon as it exists; the simulation, the rival methods and the checks come after it.

import { craftedTier, type Held } from "../engine/craft.ts";
import { fossilsFor, RESONATORS, resonatorFor } from "../engine/fossil.ts";
import { buildPool } from "../engine/pool.ts";
import type { PoolFile, SimplePick, Target } from "../engine/types.ts";
import { BUILDERS, packState, type Answer, type BuilderId, type CurvePoint, type LockCode, type Need, type SolveEvent } from "../stream/events.ts";
import { buildGraph, MAX_STATES, type Graph } from "./graph.ts";
import { MAX_FOSSILS, Model, SPARE_BASE, TargetError } from "./model.ts";
import { builderMay, solveGraph, visits, type Costs, type Solution } from "./policy.ts";
import { rollout, type Rollout, type SampledPath } from "./rollout.ts";
import { routeSteps } from "./route.ts";
import { planStash, playMethod, type Plan, type Stash } from "./stash.ts";
import { nameOf, UNCONFIRMED, type UnconfirmedId } from "./unconfirmed.ts";
import { baseSource, sourceOf } from "../sourcing/sourcing.ts";
import { SAME } from "../stream/view.ts";
import { CLICK, type Patience } from "./weights.ts";
import { list, Words } from "./words.ts";

export interface SolveRequest {
  file: PoolFile;
  baseId: string;
  ilvl: number;
  target: Target;
  /** The item in hand. Left out, the craft starts from a normal base. */
  start?: Held;
  weights: Readonly<Record<string, number>>;
  /** Ingredients not to use. */
  off?: readonly string[];
  /**
   * How many of each ingredient there are to spend. One left out has not been entered. A chance is
   * given once everything a typical craft uses has a count; anything else left out counts as none.
   */
  stash?: Stash;
  methodsOff?: readonly BuilderId[];
  /** Bench mods not unlocked yet, by id. */
  benchLocked?: readonly string[];
  /** Unconfirmed moves switched on. */
  allow?: readonly UnconfirmedId[];
  patience: Patience;
  seed: number;
  crafts?: number;
}

type Body<E> = E extends { t: number } ? Omit<E, "t"> : never;

const METHOD: Record<BuilderId, string> = {
  essence: "Essences", fossil: "Fossils", chaos: "Chaos and alchemy", magic: "Alteration and regal", exalt: "Exalt and annul", bench: "Bench and locks",
};
/** Routes nearer than this take the same, near enough. */
const CLOSE = 1.02;
/** Crafts played out before a spread, or a comparison with the solve, means anything. */
const ENOUGH = 100;

const ruleOf = (id: UnconfirmedId): string => {
  const { rule } = UNCONFIRMED.find((u) => u.id === id)!;
  return rule.charAt(0).toLowerCase() + rule.slice(1);
};
const count = (n: number): string => n.toLocaleString("en-AU");

export function solve(req: SolveRequest, emit: (e: SolveEvent) => void, now: () => number = () => performance.now()): void {
  const t0 = now();
  const send = (e: Body<SolveEvent>): void => emit({ t: now() - t0, ...e } as SolveEvent);
  try {
    run(req, send);
  } catch (e) {
    if (!(e instanceof TargetError)) throw e;
    send({ kind: "error", message: e.message });
  }
}

function run(req: SolveRequest, send: (e: Body<SolveEvent>) => void): void {
  const { file, ilvl, target, seed } = req;
  const crafts = req.crafts ?? 20_000;
  const base = file.bases.find((b) => b.id === req.baseId);
  if (!base) throw new TargetError("That base is not in the data.");
  const model = new Model({
    file, base, ilvl, target,
    ...(req.start ? { start: req.start } : {}), allow: req.allow ?? [], methodsOff: req.methodsOff ?? [], benchLocked: req.benchLocked ?? [],
    off: req.off ?? [], fossilsHeld: Object.keys(req.stash ?? {}).filter((n) => req.stash![n]! > 0),
  });
  const words = new Words(file, model);
  send({ kind: "start", seed, wanted: model.wanted, crafts });

  // --- Every state, and the odds of every move ------------------------------
  const origin = req.start ? model.stateOf(req.start) : model.fresh;
  const g = buildGraph(model, origin === model.fresh ? [origin] : [origin, model.fresh], (from, codes) =>
    send({ kind: "states", from, codes: Uint32Array.from(codes, (c) => lightCode(model, c)), hashes: Uint32Array.from(codes, hash) }),
  );
  send({ kind: "origin", state: 0 });
  const off = new Set(req.off ?? []);
  const costs: Costs = { of: (n) => (off.has(n) ? Infinity : (req.weights[n] ?? 1)), click: CLICK[req.patience] };
  // With every fossil or every resonator switched off there is no mix to work out, and that is why.
  const barred = [fossilsFor(file).map((f) => f.name), RESONATORS.slice(0, MAX_FOSSILS)].some((names) => names.every((n) => off.has(n)));
  const working = reportTables(g, costs, [...(req.methodsOff ?? []), ...(barred ? (["fossil"] as const) : [])], send);

  const fossils = g.finished[0] ? null : model.bestFossils();
  if (fossils) {
    send({
      kind: "fossils", chaos: fossils.chaos,
      best: fossils.best.map((b) => {
        const resonator = resonatorFor(b.fossils.length);
        return { ...b, resonator, sources: [...b.fossils, resonator].map((name) => ({ name, source: sourceOf(name, file) })) };
      }),
    });
  }

  // --- The solve, as if nothing runs out -------------------------------------
  const plain = solveGraph(g, costs, { onSweep: (sweep, change, changed) => send({ kind: "sweep", role: "boss", sweep, change, changed }) });
  const V = plain.value[0]!;
  const sure = V < Infinity;
  const lowest = lowestIlvl(req, model, words);
  const stash: Stash = Object.fromEntries(Object.entries(req.stash ?? {}).map(([n, k]) => [n, Number.isNaN(k) ? 0 : Math.max(0, Math.min(MAX_COUNT, Math.floor(k)))]));
  const counted = Object.values(stash).some((n) => n > 0);
  const stuck = (): TargetError => new TargetError(whyNot(ilvl, lowest, off.size > 0 || (req.methodsOff ?? []).length > 0 || (req.benchLocked ?? []).length > 0));
  // With counts, a gamble that is not sure to finish is still worth working out.
  if (!sure && !counted) throw stuck();

  const freshAt = g.index.get(model.fresh)!;
  const answer: Answer = {
    ...firstMove(g, plain, words, model),
    chance: null,
    runsOutFirst: null,
    runnerUp: null,
    route: sure ? routeSteps(g, plain, visits(g, plain, 0), 0, words) : [],
    freshBaseChance: null,
    ...freshBase(g, plain, off.has(SPARE_BASE) ? Infinity : costs.of(SPARE_BASE) + costs.click, V),
    lowestIlvl: { level: lowest.level, because: lowest.because },
  };
  if (sure) send({ kind: "answer", answer: { ...answer } });

  // --- What a craft takes ----------------------------------------------------
  // Played now, because which counts to ask for depends on it. Told below, unless a stash takes over.
  const batches: { done: number; paths: SampledPath[] }[] = [];
  const sim = sure ? rollout(g, plain, 0, { seed, crafts, onBatch: (done, paths) => batches.push({ done, paths }) }) : null;
  let used = sure ? averageUse(g, plain) : new Map<string, number>();
  let takes = sim ? needsOf(sim, used, costs) : { needs: [], curve: [], curveOf: "" };
  const unasked = takes.needs.filter((n) => n.typical !== null && stash[n.ingredient] === undefined);

  // --- The best use of the stash ---------------------------------------------
  let plan: Plan | null = null;
  const place = (p: Plan): void => {
    answer.chance = p.score.chance;
    answer.runsOutFirst = p.score.runsOutFirst;
    if (p.score.finished === 0) {
      if (!sure) throw stuck();
      const possible = p.route.act[0]! >= 0;
      answer.why = `${possible ? `None of ${count(p.score.crafts)} simulated crafts finished with what you have` : "What you have cannot finish this"}. This is the route once you have more`;
      return;
    }
    Object.assign(answer, firstMove(g, p.route, words, model, "The best route found for what you have"));
    answer.route = routeSteps(g, p.route, visits(g, p.route, 0), 0, words, stash);
  };
  if (V > 0 && unasked.length === 0 && (counted || sure) && req.stash) {
    plan = planStash(g, costs, 0, stash, {
      seed, crafts,
      onFirst: (p) => {
        if (p.score.finished === 0) return;
        place(p);
        send({ kind: "answer", answer: { ...answer } });
      },
      onTry: (tried, chance, best) => send({ kind: "search", tried, chance, best }),
    });
  }

  // --- Each method on its own -----------------------------------------------
  // A finished item has nothing to contest.
  if (V > 0) {
    const rivals = working.map((role): Rival => {
      const own = solveGraph(g, costs, { builder: role, onSweep: (sweep, change, changed) => send({ kind: "sweep", role, sweep, change, changed }) });
      const v = own.value[0]!;
      const played = plan && playMethod(g, role, g.codes.length > BIG ? [costs] : [costs, plan.weights], 0, stash, { seed, crafts });
      return {
        method: METHOD[role], role, times: v === Infinity || !sure ? null : v / V, plan: played,
        // What the moves common to all would manage is not this method's doing.
        chance: played ? (hasFor(g, role, stash) ? played.score.chance : 0) : null,
        uses: v === Infinity ? "Not sure to finish on its own" : usesText(averageUse(g, own), costs),
      };
    });
    // The planner searches over every method at once. If one alone still does better, it wins.
    for (const r of rivals) if (plan && r.plan && r.plan.score.chance > plan.score.chance + noise(plan, r.plan)) plan = r.plan;
    if (plan) {
      place(plan);
      // Sent now, so each method is set against the chance it is measured by.
      send({ kind: "answer", answer: { ...answer } });
    }
    contest(rivals, mainRole(g, plan && plan.score.finished > 0 ? plan.route : plain), plan, usesText(used, costs), answer, send);
  }

  // --- The spread -----------------------------------------------------------
  if (plan) {
    for (const b of plan.score.batches) send({ kind: "simulate", done: b.done, total: plan.score.crafts, finished: b.finished, paths: b.paths });
  } else if (sim) {
    for (const b of batches) send({ kind: "simulate", done: b.done, total: crafts, finished: b.done, paths: b.paths.map((p) => ({ ...p, ranOut: null })) });
    if (sim.crafts < crafts) send({ kind: "simulate", done: sim.crafts, total: sim.crafts, finished: sim.crafts, paths: [] });
  }

  const shown = plan && plan.score.finished > 0 ? plan.route : plain;
  // Every unconfirmed rule a number on the screen rests on, not only those on the route's first page.
  const rests = usedMoves(g, shown);
  for (const id of plan?.score.unconfirmed ?? []) rests.add(id);
  if (plan) {
    // Starting again takes one of the spare bases.
    const spare = stash[SPARE_BASE] ?? 0;
    if (freshAt !== 0 && spare > 0 && !off.has(SPARE_BASE)) {
      const other = plan.from(freshAt, { ...stash, [SPARE_BASE]: spare - 1 });
      answer.freshBaseChance = other.chance;
      for (const id of other.unconfirmed) rests.add(id);
      answer.freshBase = null;
    } else if (freshAt !== 0 && !off.has(SPARE_BASE)) Object.assign(answer, { freshBaseTimes: null, freshBase: stash[SPARE_BASE] === undefined ? "No spare base counted" : "You have no spare base" });
    // What the route shown takes, when it has what it needs.
    const { weights, builder } = plan;
    const own = solveGraph(g, weights, { ...(builder ? { builder } : {}), can: (v) => Object.keys(v.uses).every((n) => (stash[n] ?? 0) > 0) });
    if (plan.score.finished > 0 && own.value[0]! < Infinity) {
      used = averageUse(g, own);
      takes = needsOf(rollout(g, own, 0, { seed, crafts }), used, weights);
      for (const id of usedMoves(g, own)) rests.add(id);
    }
    // And what it falls back on, once something runs out. Where the route is not sure to finish on
    // this stash, that is no fallback but the route itself, so it says how many.
    const certain = plan.score.finished > 0 && own.value[0]! < Infinity;
    const listed = new Set(takes.needs.filter((n) => n.typical !== null).map((n) => n.ingredient));
    const more = plan.score.finished > 0 ? spentOf(plan).filter((n) => !listed.has(n.ingredient)).map((n) => (certain ? { ...n, typical: null, ninety: null } : n)) : [];
    const added = new Set(more.map((n) => n.ingredient));
    takes = { ...takes, needs: [...takes.needs.filter((n) => !added.has(n.ingredient)), ...more] };
  }

  // --- The checks -----------------------------------------------------------
  check(g, plain, sim, V, req, rests, send);

  // --- What it takes --------------------------------------------------------
  const needs = takes.needs.map((n): Need => ({
    ...n, have: stash[n.ingredient] ?? null,
    source: n.ingredient === SPARE_BASE ? baseSource(base, lowest.level) : sourceOf(n.ingredient, file),
  }));
  send({ kind: "needs", needs, curve: takes.curve, curveOf: takes.curveOf });
  send({ kind: "answer", answer: { ...answer } });

  const moves: string[] = ["Finished", "Cannot finish from here"];
  const at = new Map<number, number>();
  const pick = Uint16Array.from(g.codes, (_, i) => {
    if (g.finished[i]) return 0;
    const m = shown.moveOf(i);
    if (!m) return 1;
    const k = g.actMove[shown.act[i]!]!;
    let n = at.get(k);
    if (n === undefined) at.set(k, (n = moves.push(words.move(m.move, m.variant)) - 1));
    return n;
  });
  const done = plan?.score.paths.filter((p) => p.ranOut === null) ?? [];
  send({ kind: "plan", route: typicalPath(done.length > 0 ? done : (sim?.paths ?? [])), moves, best: pick });
  send({ kind: "done" });
}

/** More of one thing than anyone has. It stands in for no limit. */
const MAX_COUNT = 1_000_000;

/** Above this many states each method is scored with one set of weights, to keep the wait down. */
const BIG = 10_000;

interface Rival {
  method: string;
  role: BuilderId;
  times: number | null;
  chance: number | null;
  uses: string;
  plan: Plan | null;
}

/** Whether the stash holds everything for at least one of this method's own moves. */
const hasFor = (g: Graph, role: BuilderId, stash: Stash): boolean =>
  g.kinds.some((m) => m.builder === role && m.variants.some((v) => Object.entries(v.uses).every(([n, k]) => (stash[n] ?? 0) >= k)));

/** Two chances nearer than this could be luck. */
const noise = (a: Plan, b: Plan): number => 2 * Math.hypot(a.score.noise, b.score.noise);

/** Reports how each method does against the best route, and names the runner-up. */
function contest(rivals: Rival[], role: BuilderId, plan: Plan | null, uses: string, answer: Answer, send: (e: Body<SolveEvent>) => void): void {
  // On a stash the chance decides. Without one, what it takes.
  const same = (r: Rival): boolean => (plan ? r.plan !== null && r.chance! > 0 && plan.score.chance - r.chance! <= noise(plan, r.plan) : r.times !== null && r.times < SAME);
  const behind = (r: Rival): number => (plan ? -r.chance! : (r.times ?? Infinity));
  rivals.sort((a, b) => behind(a) - behind(b));
  // Several methods can share the best route. It belongs to the one whose moves it makes.
  const winner = rivals.filter(same).find((r) => r.role === role) ?? (plan ? undefined : rivals.find(same));
  if (!winner) send({ kind: "critic", method: "Methods together", role, chance: plan?.score.chance ?? null, times: plan ? null : 1, uses, close: false, best: true });
  else rivals.sort((a, b) => Number(b === winner) - Number(a === winner));
  for (const r of rivals) {
    const close = r !== winner && (plan ? same(r) : r.times !== null && r.times >= SAME && r.times < CLOSE);
    send({ kind: "critic", method: r.method, role: r.role, chance: r.chance, times: r.times, uses: r.uses, close, best: r === winner });
  }
  const second = plan ? rivals.find((r) => r !== winner && r.chance! > 0) : rivals.find((r) => r.times !== null && r.times >= SAME);
  answer.runnerUp = second ? { method: second.method, chance: second.chance, times: second.times } : null;
}

/** Every kind of move a route can make. */
function usedMoves(g: Graph, s: Solution): Set<UnconfirmedId> {
  const out = new Set<UnconfirmedId>();
  visits(g, s, 0).forEach((many, i) => {
    const id = many > 0 ? s.moveOf(i)!.move.unconfirmed : undefined;
    if (id) out.add(id);
  });
  return out;
}

/** What crafts with this stash spent, leaving out what nine in ten never touched. */
function spentOf(plan: Plan): Need[] {
  return [...plan.score.used]
    .map(([ingredient, u]) => ({ ingredient, s: u.slice().sort() }))
    .filter(({ s }) => quantile(s, 0.9) > 0)
    .map(({ ingredient, s }) => ({ ingredient, typical: quantile(s, 0.5), ninety: quantile(s, 0.9), have: null, source: null }));
}

// ---------------------------------------------------------------------------
// States as lights
// ---------------------------------------------------------------------------

function lightCode(model: Model, code: number): number {
  const junk = model.junk(code);
  return packState({
    missing: Math.min(7, model.missing(code)),
    junkPrefixes: Math.floor(junk / 10), junkSuffixes: junk % 10,
    rarity: model.rarity(code), lock: model.lock(code) as LockCode,
  });
}

/** Scatters a state's number over 32 bits. The same state always lands in the same place. */
function hash(code: number): number {
  let h = (code % 2 ** 32) ^ Math.imul(Math.floor(code / 2 ** 32) + 1, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// ---------------------------------------------------------------------------
// The crew's counters
// ---------------------------------------------------------------------------

/** Tells how many odds tables each method has, with its best single try. Returns the methods with any. */
function reportTables(g: Graph, costs: Costs, methodsOff: readonly BuilderId[], send: (e: Body<SolveEvent>) => void): BuilderId[] {
  const tables = new Map<BuilderId, Set<number>>(BUILDERS.map((b) => [b, new Set()]));
  const top = new Map<BuilderId, { hit: number; label: string }>();
  const allowed = new Set<BuilderId>();
  const seen = new Set<string>();
  for (let a = 0; a < g.actMove.length; a++) {
    const m = g.kinds[g.actMove[a]!]!;
    const key = `${g.actMove[a]}|${g.actTable[a]}`;
    if (m.builder === "common" || seen.has(key)) continue;
    seen.add(key);
    tables.get(m.builder)!.add(g.actTable[a]!);
    if (!m.variants.some((v) => Object.keys(v.uses).every((n) => costs.of(n) < Infinity))) continue;
    allowed.add(m.builder);
    const t = g.tables[g.actTable[a]!]!;
    if (!t.shared || m.kind === "bench") continue;
    let hit = 0;
    for (let i = 0; i < t.to.length; i++) if (g.finished[t.to[i]!]) hit += t.chance[i]!;
    if (hit > (top.get(m.builder)?.hit ?? 0)) top.set(m.builder, { hit, label: m.kind === "fossil" ? m.variants[0]!.id.replaceAll(" Fossil", "") : Object.keys(m.variants[0]!.uses)[0]! });
  }
  for (const role of BUILDERS) {
    const n = tables.get(role)!.size;
    if (methodsOff.includes(role)) send({ kind: "off", role, reason: "Switched off", unconfirmed: false });
    else if (n === 0) send({ kind: "off", role, reason: "Nothing it can do on this base", unconfirmed: false });
    else if (!allowed.has(role)) send({ kind: "off", role, reason: "Switched off", unconfirmed: false });
    else send({ kind: "table", role, label: top.get(role)?.label ?? "Odds worked out", done: n, total: n, hit: top.get(role)?.hit ?? null });
  }
  return BUILDERS.filter((b) => allowed.has(b) && g.kinds.some((m) => builderMay(b, m)));
}

function check(g: Graph, s: Solution, sim: Rollout | null, V: number, req: SolveRequest, unconfirmed: ReadonlySet<UnconfirmedId>, send: (e: Body<SolveEvent>) => void): void {
  let worst = 0;
  for (const t of g.tables) {
    let sum = 0;
    for (const p of t.chance) sum += p;
    worst = Math.max(worst, Math.abs(sum - 1));
  }
  const checks: Omit<Extract<SolveEvent, { kind: "check" }>, "t" | "kind" | "done" | "total">[] = [
    { name: "Odds add to 1", result: worst < 1e-9 ? "passed" : "failed", detail: `${count(g.tables.length)} tables, every one within one in a billion` },
    { name: "No better move anywhere", result: s.worstGap < 1e-6 ? "passed" : "failed", detail: `Every move in ${count(g.codes.length)} states compared` },
  ];
  const name = "Simulated crafts agree with the solve";
  if (!sim) checks.push({ name, result: "unconfirmed", detail: "Nothing is sure to finish this, so there is no average to compare" });
  else if (sim.crafts < ENOUGH) checks.push({ name, result: "unconfirmed", detail: `Only ${count(sim.crafts)} crafts were played out, too few to compare` });
  else {
    const mean = sim.cost.reduce((a, b) => a + b, 0) / sim.crafts;
    const spread = Math.sqrt(sim.cost.reduce((a, b) => a + (b - mean) ** 2, 0) / sim.crafts / sim.crafts);
    const apart = Math.abs(mean - V);
    checks.push({ name, result: apart <= 4 * spread + 1e-6 * V ? "passed" : "failed", detail: `Apart by ${V > 0 ? ((apart / V) * 100).toFixed(1) : "0.0"}% over ${count(sim.crafts)} crafts` });
  }
  checks.push({ name: "State count is under the limit", result: g.codes.length <= MAX_STATES ? "passed" : "failed", detail: `${count(g.codes.length)} of ${count(MAX_STATES)}` });
  for (const id of unconfirmed) checks.push({ name: `Not confirmed for 3.30: ${nameOf(id)}`, result: "unconfirmed", detail: `You switched this on. Taken as: ${ruleOf(id)}` });
  const held = req.start?.mods.some((m) => m.fractured) && !req.allow?.includes("fractured-reroll");
  const locked = req.start?.mods.some((m) => m.meta === "prefixes-locked" || m.meta === "suffixes-locked");
  if (held || locked) {
    checks.push({
      name: held ? "Rerolls left out for a fractured item" : "Rerolls left out for a locked item", result: "unconfirmed",
      detail: `How many mods a reroll adds beside a ${held ? "fractured" : "locked"} one is not confirmed for 3.30, so a better route could exist`,
    });
  }
  checks.forEach((c, i) => send({ kind: "check", ...c, done: i + 1, total: checks.length }));
}

// ---------------------------------------------------------------------------
// The answer's parts
// ---------------------------------------------------------------------------

function firstMove(g: Graph, s: Solution, words: Words, model: Model, because = "From here, no other move finishes for less on average"): Pick<Answer, "next" | "why"> {
  const m = s.moveOf(0);
  if (!m) return { next: "This item is finished", why: "Every mod you asked for is on it" };
  const next = words.move(m.move, m.variant);
  // Wanted mods that this move is certain to leave on the item.
  const t = g.tables[m.table]!;
  const before = model.progress(g.codes[0]!);
  const sure = before.map((c, k) => (c.options.length === 1 && c.on === 0 && t.to.every((x) => model.progress(g.codes[x]!)[k]!.on === 1) ? c.options[0]! : -1)).filter((i) => i >= 0);
  if (sure.length > 0 && t.to.length > 1) return { next, why: `It always brings ${sure.map((i) => words.option(i)).join(" and ")}, so only the rest is left to luck` };
  if (m.move.kind === "spare-base") return { next, why: "Fixing this item takes more than starting over" };
  return { next, why: because };
}

/** Starting on a fresh base, the base itself included, against the item in hand. */
function freshBase(g: Graph, s: Solution, spare: number, V: number): Pick<Answer, "freshBaseTimes" | "freshBase"> {
  const fresh = s.value[g.index.get(g.model.fresh)!]!;
  const why = V === 0 ? "Not needed: this one is finished" : g.index.get(g.model.fresh) === 0 ? "This is one" : fresh === Infinity ? "Not sure to finish" : spare === Infinity ? "Spare bases are switched off" : null;
  return why ? { freshBaseTimes: null, freshBase: why } : { freshBaseTimes: (spare + fresh) / V, freshBase: null };
}

interface Lowest {
  level: number;
  because: string;
  /** The pick that sets it, in words. */
  pick: string;
}

/** The lowest item level where every pick can roll. */
function lowestIlvl(req: SolveRequest, model: Model, words: Words): Lowest {
  const base = req.file.bases.find((b) => b.id === req.baseId)!;
  const pool = buildPool(req.file, base, 1000).pool.filter((m) => !m.essenceOnly);
  let out: Lowest = { level: 1, because: "Any level can roll these", pick: "" };
  const essence: string[] = [];
  let at = 0;
  for (const pick of req.target) {
    const options: readonly SimplePick[] = "kOf" in pick ? pick.options : [pick];
    const k = "kOf" in pick ? pick.kOf : 1;
    const levels = options.map((o, i) => {
      const { side, type } = model.options[at + i]!;
      const good = pool.filter((m) => m.group === o.group && m.side === side && (!type || m.type === type) && m.tier !== null && m.tier <= o.minTier);
      if (good.length > 0) return { i: at + i, tier: o.minTier, level: Math.min(...good.map((m) => m.level)) };
      const crafts = req.file.crafted_mods.filter((m) => m.groups[0] === o.group && m.side === side && (!type || m.type === type) && craftedTier({ file: req.file, base }, m)! <= o.minTier);
      if (crafts.length === 0) essence.push(words.option(at + i));
      return { i: at + i, tier: o.minTier, level: crafts.length > 0 ? Math.min(...crafts.map((m) => m.required_level)) : 1 };
    });
    at += options.length;
    const need = levels.sort((a, b) => a.level - b.level)[k - 1]!;
    const name = `${words.option(need.i)} tier ${need.tier}`;
    if (need.level > out.level) out = { level: need.level, because: `${name} starts there`, pick: name };
  }
  if (out.level === 1 && essence.length > 0) out.because = `Only an essence brings ${list(essence)}, whatever the level`;
  return out;
}

/** Why nothing gets there, as near as can be told. */
function whyNot(ilvl: number, lowest: Lowest, switchedOff: boolean): string {
  if (lowest.level > ilvl) return `An item level ${ilvl} base cannot roll ${lowest.pick}. That needs item level ${lowest.level}.`;
  if (switchedOff) return "Nothing you have switched on is sure to reach this target from this item.";
  return "No move worked out here is sure to reach this target from this item.";
}

const quantile = (sorted: Float64Array, q: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? 0;

/** How many of each ingredient the route spends on average. Worked out, not sampled. */
function averageUse(g: Graph, s: Solution): Map<string, number> {
  const out = new Map<string, number>();
  visits(g, s, 0).forEach((many, i) => {
    if (many > 0) for (const [name, n] of Object.entries(s.moveOf(i)!.variant.uses)) out.set(name, (out.get(name) ?? 0) + many * n);
  });
  return out;
}

/** Ingredients by how much of the weighted use each makes up. */
const byWeight = (used: Map<string, number>, costs: Costs): string[] =>
  [...used].sort(([a, x], [b, y]) => costs.of(b) * y - costs.of(a) * x || (a < b ? -1 : 1)).map(([name]) => name);

function needsOf(r: Rollout, used: Map<string, number>, costs: Costs): { needs: Need[]; curve: CurvePoint[]; curveOf: string } {
  const order = byWeight(used, costs);
  const sorted = new Map(r.ingredients.map((name, k) => [name, r.used[k]!.slice().sort()]));
  const enough = r.crafts >= ENOUGH;
  const needs = order.map((ingredient): Need => {
    const s = sorted.get(ingredient);
    // Too few crafts played out for a spread: the average is all that is known.
    if (!enough) return { ingredient, typical: Math.round(used.get(ingredient)!), ninety: null, have: null, source: null };
    // Nine in ten crafts never touch it: the route only falls back on it.
    const ninety = s ? quantile(s, 0.9) : 0;
    return { ingredient, typical: ninety === 0 ? null : quantile(s!, 0.5), ninety: ninety === 0 ? null : ninety, have: null, source: null };
  });
  // Something every craft uses the same number of, like one spare base, has no odds to draw.
  const varies = (name: string): boolean => {
    const s = sorted.get(name);
    return s !== undefined && s[0]! < quantile(s, 0.9);
  };
  const main = order.find(varies) ?? order[0];
  const s = main !== undefined && enough ? sorted.get(main) : undefined;
  if (!s) return { needs, curve: [], curveOf: main ?? "" };
  const last = Math.max(1, quantile(s, 0.97));
  const step = Math.max(1, Math.ceil(last / 40));
  const curve: CurvePoint[] = [];
  let n = 0;
  for (let x = 0; x < last + step; x += step) {
    while (n < s.length && s[n]! <= x) n++;
    curve.push({ used: x, chance: n / s.length });
  }
  return { needs, curve, curveOf: main! };
}

function usesText(used: Map<string, number>, costs: Costs): string {
  const [name] = byWeight(used, costs);
  if (name === undefined) return "Nothing";
  const n = used.get(name)!;
  return `About ${n < 10 ? n.toFixed(1).replace(".0", "") : count(Number(n.toPrecision(3)))} ${name} on average`;
}

/** The method whose moves the route makes most. */
function mainRole(g: Graph, s: Solution): BuilderId {
  const made = new Map<BuilderId, number>();
  visits(g, s, 0).forEach((n, i) => {
    const m = n > 0 ? s.moveOf(i)!.move : null;
    if (m && m.builder !== "common") made.set(m.builder, (made.get(m.builder) ?? 0) + n);
  });
  return [...made].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "chaos";
}

/** The sampled craft whose length is nearest the middle one. */
function typicalPath(paths: readonly SampledPath[]): number[] {
  const byLength = [...paths].sort((a, b) => a.steps - b.steps || a.craft - b.craft);
  return byLength[Math.floor(byLength.length / 2)]?.states ?? [0];
}
