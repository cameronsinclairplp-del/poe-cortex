// The solve: from every state, the move that finishes for the least expected weighted use.
//
// Repeating "for each state, take the best move given today's values" gets there, but a craft that
// needs 5,000 rolls needs thousands of passes. So each pass is followed by working out exactly what
// the current choices cost. Those costs hang on a handful of rerolls that everything falls back to:
// write every state's value in terms of theirs, and what is left is a small set of equations.
// The passes stop when no state has a better move, which is the same answer.

import type { BuilderId } from "../stream/events.ts";
import type { Graph, MoveKindRef } from "./graph.ts";
import type { Variant } from "./model.ts";

export interface Costs {
  /** How much it hurts to spend one. Infinity switches the ingredient off. */
  of: (ingredient: string) => number;
  /** Added for every move, so a route of hundreds of clicks has to earn it. */
  click: number;
}

export interface Chosen {
  move: MoveKindRef;
  variant: Variant;
  cost: number;
  table: number;
}

export interface Solution {
  /** Expected weighted use from each state. Infinity where nothing left can be sure to finish. */
  value: Float64Array;
  /** The move picked in each state, as an index into the graph's moves, or -1. */
  act: Int32Array;
  moveOf: (state: number) => Chosen | null;
  sweeps: number;
  /** The most any state could still gain by one different move, as a share of its value. */
  worstGap: number;
}

export interface SolveOptions {
  /** Keep to one method plus the common moves. */
  builder?: BuilderId;
  onSweep?: (sweep: number, change: number, changed: Uint32Array) => void;
}

/** Whether a method's own route may use a move (BRIEF.md section 8). */
export function builderMay(builder: BuilderId, m: MoveKindRef): boolean {
  if (m.builder === builder || m.builder === "common") return true;
  // Adding a wanted mod or a filler at the bench is common to all. Locks and the like are its own method.
  if (m.kind === "bench") return m.job?.does !== "steer";
  // Exalts and the bench only work on a rare, and an alchemy orb is the plain way to one.
  return m.kind === "alchemy" && (builder === "exalt" || builder === "bench");
}

const MAX_SWEEPS = 200;

export function solveGraph(g: Graph, costs: Costs, options: SolveOptions = {}): Solution {
  const n = g.codes.length;
  const kindCost = new Float64Array(g.kinds.length).fill(Infinity);
  const kindVariant = g.kinds.map((m, k): Variant | null => {
    if (options.builder && !builderMay(options.builder, m)) return null;
    let best: Variant | null = null;
    for (const v of m.variants) {
      let c = costs.click;
      for (const [name, many] of Object.entries(v.uses)) c += costs.of(name) * many;
      if (c < kindCost[k]!) {
        kindCost[k] = c;
        best = v;
      }
    }
    return best;
  });

  const act = firstRoute(g, kindCost);
  const live: number[] = [];
  for (let i = 0; i < n; i++) if (act[i]! >= 0) live.push(i);
  // A move that could end where nothing is sure to finish is never taken.
  const usable = g.tables.map((t) => t.to.every((s) => g.finished[s] === 1 || act[s]! >= 0));

  let value = new Float64Array(n).fill(Infinity);
  const expected = new Float64Array(g.tables.length);
  const doneAt = new Int32Array(g.tables.length).fill(-1);
  const lead = (t: number, pass: number): number => {
    if (doneAt[t] === pass) return expected[t]!;
    const { to, chance } = g.tables[t]!;
    let sum = 0;
    for (let i = 0; i < to.length; i++) sum += chance[i]! * value[to[i]!]!;
    doneAt[t] = pass;
    return (expected[t] = sum);
  };

  let sweeps = 0;
  let worstGap = 0;
  while (sweeps < MAX_SWEEPS) {
    const next = evaluate(g, act, live, kindCost);
    sweeps++;
    let change = 0;
    const changed: number[] = [];
    for (let i = 0; i < n; i++) {
      const was = value[i]!;
      const now = next[i]!;
      if (was === now) continue;
      const d = was === Infinity ? now : Math.abs(was - now);
      if (d > change) change = d;
      if (was === Infinity || d > 1e-9 * (1 + Math.abs(now))) changed.push(i);
    }
    value = next;
    options.onSweep?.(sweeps, change, Uint32Array.from(changed));

    let switched = 0;
    worstGap = 0;
    for (const i of live) {
      const now = value[i]!;
      let best = now;
      let pick = -1;
      for (let a = g.actFrom[i]!; a < g.actFrom[i + 1]!; a++) {
        const c = kindCost[g.actMove[a]!]!;
        const t = g.actTable[a]!;
        if (c === Infinity || !usable[t]) continue;
        const q = c + lead(t, sweeps);
        if (q < best) {
          best = q;
          pick = a;
        }
      }
      const gap = (now - best) / (1 + Math.abs(now));
      if (gap > worstGap) worstGap = gap;
      // Switching on rounding noise could go round for ever.
      if (pick >= 0 && gap > 1e-10) {
        act[i] = pick;
        switched++;
      }
    }
    if (switched === 0) break;
  }

  return {
    value, act, sweeps, worstGap,
    moveOf: (i) => {
      const a = act[i]!;
      if (a < 0) return null;
      const k = g.actMove[a]!;
      return { move: g.kinds[k]!, variant: kindVariant[k]!, cost: kindCost[k]!, table: g.actTable[a]! };
    },
  };
}

/**
 * Some route that is sure to finish, from every state that has one. Works back from the finished
 * states. If a move could end somewhere that cannot be sure to finish, it is dropped and the work
 * starts again without it.
 */
function firstRoute(g: Graph, kindCost: Float64Array): Int32Array {
  const n = g.codes.length;
  // A shared reroll keeps the equations few, so it goes first.
  const rank = (a: number): number => (g.tables[g.actTable[a]!]!.shared ? 0 : 1e9) + g.actTable[a]!;
  let sure: Uint8Array = new Uint8Array(n).fill(1);
  for (;;) {
    const act = new Int32Array(n).fill(-1);
    const reach = Uint8Array.from(g.finished);
    const safe = g.tables.map((t) => t.to.every((s) => sure[s] === 1));
    const hits = new Uint8Array(g.tables.length);
    let waiting: number[] = [];
    for (let i = 0; i < n; i++) if (!reach[i] && sure[i]) waiting.push(i);
    for (;;) {
      // Tables first, on what is reached so far, so each round is one move further from finished.
      for (let t = 0; t < hits.length; t++) if (!hits[t] && safe[t] && g.tables[t]!.to.some((s) => reach[s] === 1)) hits[t] = 1;
      const still: number[] = [];
      const now: number[] = [];
      for (const i of waiting) {
        let pick = -1;
        for (let a = g.actFrom[i]!; a < g.actFrom[i + 1]!; a++) {
          if (kindCost[g.actMove[a]!] === Infinity || !hits[g.actTable[a]!]) continue;
          if (pick < 0 || rank(a) < rank(pick)) pick = a;
        }
        if (pick < 0) still.push(i);
        else {
          act[i] = pick;
          now.push(i);
        }
      }
      for (const i of now) reach[i] = 1;
      waiting = still;
      if (now.length === 0) break;
    }
    if (reach.every((r, i) => r === sure[i])) return act;
    sure = reach;
  }
}

/** Exactly what the chosen moves cost, from every state. */
function evaluate(g: Graph, act: Int32Array, live: readonly number[], kindCost: Float64Array): Float64Array<ArrayBuffer> {
  const n = g.codes.length;
  // The rerolls in use. Everything else is written in terms of them.
  const hub = new Map<number, number>();
  for (const i of live) {
    const t = g.actTable[act[i]!]!;
    if (g.tables[t]!.shared && !hub.has(t)) hub.set(t, hub.size);
  }
  const K = hub.size;
  const W = K + 1;
  // Row i: the cost before the first reroll, then the chance that each reroll is the one reached.
  const row = new Float64Array(n * W);
  const inner: number[] = [];
  for (const i of live) {
    const h = hub.get(g.actTable[act[i]!]!);
    if (h === undefined) inner.push(i);
    else {
      row[i * W] = kindCost[g.actMove[act[i]!]!]!;
      row[i * W + 1 + h] = 1;
    }
  }
  const sum = new Float64Array(W);
  for (let pass = 0; pass < 200_000; pass++) {
    let moved = 0;
    for (const i of inner) {
      const { to, chance } = g.tables[g.actTable[act[i]!]!]!;
      sum.fill(0);
      sum[0] = kindCost[g.actMove[act[i]!]!]!;
      for (let j = 0; j < to.length; j++) {
        const p = chance[j]!;
        const o = to[j]! * W;
        for (let k = 0; k < W; k++) sum[k]! += p * row[o + k]!;
      }
      for (let k = 0; k < W; k++) {
        const d = Math.abs(sum[k]! - row[i * W + k]!) / (1 + Math.abs(sum[k]!));
        if (d > moved) moved = d;
        row[i * W + k] = sum[k]!;
      }
    }
    if (moved < 1e-14) break;
  }

  // Each reroll's own expected cost to come: h = m + M h.
  const A: number[][] = [];
  for (const [t, h] of hub) {
    const { to, chance } = g.tables[t]!;
    const line = new Array<number>(W).fill(0);
    for (let j = 0; j < to.length; j++) for (let k = 0; k < W; k++) line[k]! += chance[j]! * row[to[j]! * W + k]!;
    A[h] = [...Array.from({ length: K }, (_, k) => (k === h ? 1 : 0) - line[k + 1]!), line[0]!];
  }
  const h = eliminate(A);

  const value = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) if (g.finished[i]) value[i] = 0;
  for (const i of live) {
    let v = row[i * W]!;
    for (let k = 0; k < K; k++) v += row[i * W + 1 + k]! * h[k]!;
    value[i] = v;
  }
  return value;
}

/** Gauss-Jordan with row swaps. The last column is the right-hand side. */
function eliminate(A: number[][]): number[] {
  const K = A.length;
  for (let c = 0; c < K; c++) {
    let p = c;
    for (let r = c + 1; r < K; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const d = A[c]![c]!;
    for (let k = c; k <= K; k++) A[c]![k]! /= d;
    for (let r = 0; r < K; r++) {
      const f = A[r]![c]!;
      if (r === c || f === 0) continue;
      for (let k = c; k <= K; k++) A[r]![k]! -= f * A[c]![k]!;
    }
  }
  return A.map((r) => r[K]!);
}
