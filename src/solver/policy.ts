// The solve: from every state, the move that finishes for the least expected weighted use.
//
// Repeating "for each state, take the best move given today's values" gets there, but a craft that
// needs 5,000 rolls needs thousands of passes. So each pass is followed by working out exactly what
// the current choices cost (chain.ts). The passes stop when no state has a better move, which is the same answer.

import type { BuilderId } from "../stream/events.ts";
import { backOf, type Graph, type MoveKindRef } from "./graph.ts";
import { solveChain, type Chain } from "./chain.ts";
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
  readonly value: Float64Array;
  /** The move picked in each state, as an index into the graph's moves, or -1. */
  act: Int32Array;
  moveOf: (state: number) => Chosen | null;
  sweeps: number;
  /** Roughly how much arithmetic the solve took. A count, so it is the same on every computer. */
  work: number;
  /** The most any state could still gain by one different move, as a share of its value. */
  worstGap: number;
  readonly chain: Chain;
  /** The same route, with these moves in the states where it stops. See `bestChance`. */
  filled: (otherwise: Int32Array) => Solution;
  /** The same route with only its moves kept. Its costs are worked out again if anything asks. */
  lean: () => Solution;
}

/** What a finished solve needs to remember. Apart from the solve, so its working arrays can go. */
interface Settled {
  g: Graph;
  kindCost: Float64Array;
  kindVariant: readonly (Variant | null)[];
  giveUp: number;
  sweeps: number;
  work: number;
  worstGap: number;
}

function settle(s: Settled, act: Int32Array, chain: Chain | null): Solution {
  const { g, kindCost, kindVariant, giveUp, sweeps, work, worstGap } = s;
  let known = chain;
  const chainOf = (): Chain => (known ??= solveChain(g, act, kindCost, giveUp));
  return {
    act, sweeps, work, worstGap,
    get value() {
      return chainOf().value;
    },
    get chain() {
      return chainOf();
    },
    moveOf: (i) => {
      const a = act[i]!;
      if (a < 0) return null;
      const k = g.actMove[a]!;
      return { move: g.kinds[k]!, variant: kindVariant[k]!, cost: kindCost[k]!, table: g.actTable[a]! };
    },
    filled: (otherwise) => settle(s, act.map((a, i) => (a < 0 ? otherwise[i]! : a)), null),
    lean: () => settle(s, act, null),
  };
}

export interface SolveOptions {
  /** Keep to one method plus the common moves. */
  builder?: BuilderId;
  /** Leaves out what cannot be paid for. */
  can?: (v: Variant) => boolean;
  /**
   * What it costs to stop with the item unfinished. Without it only routes that are sure to finish
   * count. With it a gamble that can end nowhere is weighed like anything else.
   */
  giveUp?: number;
  /** A route to start from, such as one solved with a little more in stock. Saves passes, and settles on the same costs. */
  near?: Int32Array;
  /** Stop after this many passes, with a good route and not the best. */
  passes?: number;
  onSweep?: (sweep: number, change: number, changed: Uint32Array) => void;
}

/** Whether a method's own route may use a move (BRIEF.md section 8). */
export function builderMay(builder: BuilderId, m: MoveKindRef): boolean {
  if (m.builder === builder || m.builder === "common") return true;
  // Adding a wanted mod or a filler at the bench is common to all. Locks and the like are its own method.
  if (m.kind === "bench") return m.job?.does !== "steer";
  // Exalts, the bench and Chaotic Resonators only work on a rare, and an alchemy orb is the plain way to one.
  return m.kind === "alchemy" && (builder === "exalt" || builder === "bench" || builder === "fossil");
}

const MAX_SWEEPS = 200;

export function solveGraph(g: Graph, costs: Costs, options: SolveOptions = {}): Solution {
  const n = g.codes.length;
  const kindCost = new Float64Array(g.kinds.length).fill(Infinity);
  const kindVariant = g.kinds.map((m, k): Variant | null => {
    if (options.builder && !builderMay(options.builder, m)) return null;
    let best: Variant | null = null;
    for (const v of m.variants) {
      if (options.can && !options.can(v)) continue;
      let c = costs.click;
      for (const [name, many] of Object.entries(v.uses)) c += costs.of(name) * many;
      if (c < kindCost[k]!) {
        kindCost[k] = c;
        best = v;
      }
    }
    return best;
  });

  const giveUp = options.giveUp ?? Infinity;
  // Once a shared reroll is gone the route around it is no guide. What is left of it only wanders.
  const near = options.near?.some((a) => a >= 0 && g.tables[g.actTable[a]!]!.shared && kindCost[g.actMove[a]!] === Infinity) ? undefined : options.near;
  const { act, safe } = firstRoute(g, kindCost, near);
  const live: number[] = [];
  for (let i = 0; i < n; i++) if (act[i]! >= 0 || (giveUp < Infinity && !g.finished[i])) live.push(i);
  // Unless giving up has a price, a move that could end where nothing is sure to finish is never taken.
  const usable = giveUp < Infinity ? new Uint8Array(g.tables.length).fill(1) : safe;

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
  let work = 0;
  let worstGap = 0;
  let chain: Chain;
  for (;;) {
    chain = solveChain(g, act, kindCost, giveUp);
    const next = chain.value;
    sweeps++;
    // A pass also reads every move, and reading one is slower than a step of arithmetic.
    work += chain.work + 12 * g.actMove.length;
    const last = sweeps === (options.passes ?? MAX_SWEEPS);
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
      let pick = act[i]!;
      let worked = act[i]! < 0 ? giveUp : Infinity;
      if (giveUp < best) {
        best = giveUp;
        pick = -1;
      }
      for (let a = g.actFrom[i]!; a < g.actFrom[i + 1]!; a++) {
        const c = kindCost[g.actMove[a]!]!;
        const t = g.actTable[a]!;
        if (c === Infinity || !usable[t]) continue;
        const q = c + lead(t, sweeps);
        if (a === act[i]) worked = q;
        if (q < best) {
          best = q;
          pick = a;
        }
      }
      const gap = (now - best) / (1 + Math.abs(now));
      // Also counts a value that is not what its own move costs, so a bad solve cannot pass.
      worstGap = Math.max(worstGap, gap, Math.abs(now - worked) / (1 + Math.abs(now)));
      // Switching on rounding noise could go round for ever.
      if (pick !== act[i] && gap > 1e-10 && !last) {
        act[i] = pick;
        switched++;
      }
    }
    if (switched === 0) break;
  }

  return settle({ g, kindCost, kindVariant, giveUp, sweeps, work, worstGap }, act, chain);
}

/**
 * Some route that is sure to finish, from every state that has one. Works back from the finished
 * states. If a move could end somewhere that cannot be sure to finish, it is dropped and the work
 * starts again without it.
 *
 * Moves of a `near` route are kept wherever they still lead on. Only when none of them does is
 * another move brought in.
 */
function firstRoute(g: Graph, kindCost: Float64Array, near?: Int32Array): { act: Int32Array; safe: Uint8Array } {
  const n = g.codes.length;
  const back = backOf(g);
  /**
   * How good each table is to start with, highest first. A shared reroll keeps the equations few, so
   * it goes first. After that, the best chance of getting closer: a route that wanders goes round in
   * thousands of circles, and those are what the first pass is slow to work out.
   */
  const lead = new Float64Array(g.tables.length);
  let sure: Uint8Array = new Uint8Array(n).fill(1);
  /** Tables that only lead to states that can be sure to finish. */
  const safe = new Uint8Array(g.tables.length).fill(1);
  for (;;) {
    const act = new Int32Array(n).fill(-1);
    const reach = Uint8Array.from(g.finished);
    const hit = new Uint8Array(g.tables.length);
    /** The best move so far for a state not reached yet. */
    const other = new Int32Array(n).fill(-1);
    let waiting: number[] = [];
    let now: number[] = [];
    for (let i = 0; i < n; i++) if (reach[i]) now.push(i);
    while (now.length > 0) {
      // Each round is one move further from finished.
      const next: number[] = [];
      for (const s of now) {
        for (let x = back.tableFrom[s]!; x < back.tableFrom[s + 1]!; x++) {
          const t = back.table[x]!;
          if (hit[t] || !safe[t]) continue;
          hit[t] = 1;
          const { to, chance, shared } = g.tables[t]!;
          lead[t] = shared ? 2 : 0;
          if (!shared) for (let k = 0; k < to.length; k++) if (reach[to[k]!]) lead[t]! += chance[k]!;
          for (let y = back.moveFrom[t]!; y < back.moveFrom[t + 1]!; y++) {
            const a = back.move[y]!;
            const i = back.stateOf[a]!;
            if (reach[i] || !sure[i] || kindCost[g.actMove[a]!] === Infinity) continue;
            if (near && near[i] === a) {
              if (act[i]! < 0) next.push(i);
              act[i] = a;
            } else {
              const was = other[i]!;
              if (was < 0) waiting.push(i);
              const by = was < 0 ? 1 : lead[t]! - lead[g.actTable[was]!]!;
              if (by > 0 || (by === 0 && t < g.actTable[was]!)) other[i] = a;
            }
          }
        }
      }
      if (!near || next.length === 0) {
        for (const i of waiting) {
          if (act[i]! >= 0) continue;
          act[i] = other[i]!;
          next.push(i);
        }
        waiting = [];
      }
      for (const i of next) reach[i] = 1;
      now = next;
    }
    let lost = false;
    for (let i = 0; i < n; i++) {
      if (reach[i] === sure[i]) continue;
      lost = true;
      for (let x = back.tableFrom[i]!; x < back.tableFrom[i + 1]!; x++) safe[back.table[x]!] = 0;
    }
    if (!lost) return { act, safe };
    sure = reach;
  }
}

/**
 * The move with the best chance of ever finishing, from every state that has any chance at all. What
 * it spends does not count, only what it may use.
 */
export function bestChance(g: Graph, can: (v: Variant) => boolean, builder?: BuilderId): Int32Array {
  // Failing costs 1, so what is left to minimise is the chance of it. The sliver per move stops it
  // going round for nothing.
  return solveGraph(g, { of: () => 0, click: 1e-8 }, { can, giveUp: 1, ...(builder ? { builder } : {}) }).act;
}

/** How many times the route makes the move of each state, on average, starting from one of them. */
export function visits(_: Graph, s: Solution, start: number): Float64Array {
  return s.chain.visits(start);
}
