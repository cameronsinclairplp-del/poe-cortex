// One craft, start to finish, reported through the event stream (BRIEF.md sections 7 and 8).
//
// Runs anywhere: no page, no clock of its own, no randomness but the seed. The answer goes out as
// soon as it exists; the simulation, the rival methods and the checks come after it.

import type { Held } from "../engine/craft.ts";
import { buildPool } from "../engine/pool.ts";
import type { PoolFile, SimplePick, Target } from "../engine/types.ts";
import { BUILDERS, packState, type Answer, type BuilderId, type CurvePoint, type LockCode, type Need, type SolveEvent } from "../stream/events.ts";
import { buildGraph, MAX_STATES, type Graph } from "./graph.ts";
import { Model, SPARE_BASE, TargetError } from "./model.ts";
import { builderMay, solveGraph, visits, type Costs, type Solution } from "./policy.ts";
import { rollout, type Rollout } from "./rollout.ts";
import { routeSteps } from "./route.ts";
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
  patience: Patience;
  seed: number;
  crafts?: number;
}

type Body<E> = E extends { t: number } ? Omit<E, "t"> : never;

const METHOD: Record<BuilderId, string> = {
  essence: "Essences", chaos: "Chaos and alchemy", magic: "Alteration and regal", exalt: "Exalt and annul", bench: "Bench and locks",
};
/** Routes nearer than this take the same, near enough. */
const CLOSE = 1.02;
/** Crafts played out before a spread, or a comparison with the solve, means anything. */
const ENOUGH = 100;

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
  const model = new Model({ file, base, ilvl, target, ...(req.start ? { start: req.start } : {}) });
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
  const working = reportTables(g, costs, send);

  // --- The solve ------------------------------------------------------------
  const best = solveGraph(g, costs, { onSweep: (sweep, change, changed) => send({ kind: "sweep", role: "boss", sweep, change, changed }) });
  const V = best.value[0]!;
  const lowest = lowestIlvl(req, model, words);
  if (V === Infinity) throw new TargetError(whyNot(ilvl, lowest, off.size > 0));
  const used = averageUse(g, best);
  const answer: Answer = {
    ...firstMove(g, best, words, model),
    chance: null,
    runsOutFirst: null,
    runnerUp: null,
    route: routeSteps(g, best, visits(g, best, 0), 0, words),
    freshBaseChance: null,
    ...freshBase(g, best, off.has(SPARE_BASE) ? Infinity : costs.of(SPARE_BASE) + costs.click, V),
    lowestIlvl: { level: lowest.level, because: lowest.because },
  };
  send({ kind: "answer", answer });

  // --- The spread -----------------------------------------------------------
  const sim = rollout(g, best, 0, {
    seed, crafts,
    onBatch: (done, paths) => send({ kind: "simulate", done, total: crafts, finished: done, paths: paths.map((p) => ({ ...p, ranOut: null })) }),
  });
  if (sim.crafts < crafts) send({ kind: "simulate", done: sim.crafts, total: sim.crafts, finished: sim.crafts, paths: [] });

  // --- Each method on its own -----------------------------------------------
  // A finished item has nothing to contest.
  if (V > 0) {
    const rivals = working.map((role) => {
      const own = solveGraph(g, costs, { builder: role, onSweep: (sweep, change, changed) => send({ kind: "sweep", role, sweep, change, changed }) });
      const v = own.value[0]!;
      return { method: METHOD[role], role, times: v === Infinity ? null : v / V, uses: v === Infinity ? "Not sure to finish on its own" : usesText(averageUse(g, own), costs) };
    });
    rivals.sort((a, b) => (a.times ?? Infinity) - (b.times ?? Infinity));
    // Several methods can share the best route. It belongs to the one whose moves it makes.
    const role = mainRole(g, best);
    const same = rivals.filter((r) => r.times !== null && r.times < SAME);
    const winner = same.find((r) => r.role === role) ?? same[0];
    if (!winner) send({ kind: "critic", method: "Methods together", role, chance: null, times: 1, uses: usesText(used, costs), close: false, best: true });
    else rivals.sort((a, b) => Number(b === winner) - Number(a === winner));
    for (const r of rivals) send({ kind: "critic", ...r, chance: null, close: r.times !== null && r.times >= SAME && r.times < CLOSE, best: r === winner });
    const second = rivals.find((r) => r.times !== null && r.times >= SAME);
    if (second) answer.runnerUp = { method: second.method, chance: null, times: second.times };
  }

  // --- The checks -----------------------------------------------------------
  check(g, best, sim, V, req.start, send);

  // --- What it takes --------------------------------------------------------
  const { needs, curve, curveOf } = needsOf(sim, used, costs);
  send({ kind: "needs", needs, curve, curveOf });
  send({ kind: "answer", answer: { ...answer } });

  const moves: string[] = ["Finished", "Cannot finish from here"];
  const at = new Map<number, number>();
  const pick = Uint16Array.from(g.codes, (_, i) => {
    if (g.finished[i]) return 0;
    const m = best.moveOf(i);
    if (!m) return 1;
    const k = g.actMove[best.act[i]!]!;
    let n = at.get(k);
    if (n === undefined) at.set(k, (n = moves.push(words.move(m.move, m.variant)) - 1));
    return n;
  });
  send({ kind: "plan", route: typicalPath(sim), moves, best: pick });
  send({ kind: "done" });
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
function reportTables(g: Graph, costs: Costs, send: (e: Body<SolveEvent>) => void): BuilderId[] {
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
    if (hit > (top.get(m.builder)?.hit ?? 0)) top.set(m.builder, { hit, label: Object.keys(m.variants[0]!.uses)[0]! });
  }
  for (const role of BUILDERS) {
    const n = tables.get(role)!.size;
    if (n === 0) send({ kind: "off", role, reason: "Nothing it can do on this base", unconfirmed: false });
    else if (!allowed.has(role)) send({ kind: "off", role, reason: "Switched off", unconfirmed: false });
    else send({ kind: "table", role, label: top.get(role)?.label ?? "Odds worked out", done: n, total: n, hit: top.get(role)?.hit ?? null });
  }
  return BUILDERS.filter((b) => allowed.has(b) && g.kinds.some((m) => builderMay(b, m)));
}

function check(g: Graph, s: Solution, sim: Rollout, V: number, start: Held | undefined, send: (e: Body<SolveEvent>) => void): void {
  let worst = 0;
  for (const t of g.tables) {
    let sum = 0;
    for (const p of t.chance) sum += p;
    worst = Math.max(worst, Math.abs(sum - 1));
  }
  const mean = sim.cost.reduce((a, b) => a + b, 0) / sim.crafts;
  const enough = sim.crafts >= ENOUGH;
  const spread = Math.sqrt(sim.cost.reduce((a, b) => a + (b - mean) ** 2, 0) / sim.crafts / sim.crafts);
  const apart = Math.abs(mean - V);
  const held = start?.mods.some((m) => m.fractured);
  const locked = start?.mods.some((m) => m.meta === "prefixes-locked" || m.meta === "suffixes-locked");
  const checks: Omit<Extract<SolveEvent, { kind: "check" }>, "t" | "kind" | "done" | "total">[] = [
    { name: "Odds add to 1", result: worst < 1e-9 ? "passed" : "failed", detail: `${count(g.tables.length)} tables, every one within one in a billion` },
    { name: "No better move anywhere", result: s.worstGap < 1e-6 ? "passed" : "failed", detail: `Every move in ${count(g.codes.length)} states compared` },
    !enough
      ? { name: "Simulated crafts agree with the solve", result: "unconfirmed", detail: `Only ${count(sim.crafts)} crafts were played out, too few to compare` }
      : { name: "Simulated crafts agree with the solve", result: apart <= 4 * spread + 1e-6 * V ? "passed" : "failed", detail: `Apart by ${V > 0 ? ((apart / V) * 100).toFixed(1) : "0.0"}% over ${count(sim.crafts)} crafts` },
    { name: "State count is under the limit", result: g.codes.length <= MAX_STATES ? "passed" : "failed", detail: `${count(g.codes.length)} of ${count(MAX_STATES)}` },
  ];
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

function firstMove(g: Graph, s: Solution, words: Words, model: Model): Pick<Answer, "next" | "why"> {
  const m = s.moveOf(0);
  if (!m) return { next: "This item is finished", why: "Every mod you asked for is on it" };
  const next = words.move(m.move, m.variant);
  // Wanted mods that this move is certain to leave on the item.
  const t = g.tables[m.table]!;
  const before = model.progress(g.codes[0]!);
  const sure = before.map((c, k) => (c.options.length === 1 && c.on === 0 && t.to.every((x) => model.progress(g.codes[x]!)[k]!.on === 1) ? c.options[0]! : -1)).filter((i) => i >= 0);
  if (sure.length > 0 && t.to.length > 1) return { next, why: `It always brings ${sure.map((i) => words.option(i)).join(" and ")}, so only the rest is left to luck` };
  if (m.move.kind === "spare-base") return { next, why: "Fixing this item takes more than starting over" };
  return { next, why: "From here, no other move finishes for less on average" };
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
      if (good.length === 0) essence.push(words.option(at + i));
      return { i: at + i, tier: o.minTier, level: good.length > 0 ? Math.min(...good.map((m) => m.level)) : 1 };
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
  const s = order.length > 0 && enough ? sorted.get(order[0]!) : undefined;
  if (!s) return { needs, curve: [], curveOf: order[0] ?? "" };
  const last = Math.max(1, quantile(s, 0.97));
  const step = Math.max(1, Math.ceil(last / 40));
  const curve: CurvePoint[] = [];
  let n = 0;
  for (let x = 0; x < last + step; x += step) {
    while (n < s.length && s[n]! <= x) n++;
    curve.push({ used: x, chance: n / s.length });
  }
  return { needs, curve, curveOf: order[0]! };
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
function typicalPath(r: Rollout): number[] {
  const byLength = [...r.paths].sort((a, b) => a.steps - b.steps || a.craft - b.craft);
  return byLength[Math.floor(byLength.length / 2)]?.states ?? [0];
}
