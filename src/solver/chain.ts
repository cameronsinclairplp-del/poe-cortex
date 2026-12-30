// What a fixed route costs from every state, and how often it uses each one. Exact, with no loop
// that has to settle, so a one in a billion craft is worked out as well as a coin flip.
//
// A route goes round: miss, clear, try again. Name a few states "hubs" so that every circle passes
// through one. Between hubs nothing repeats, so each state's cost is written once in terms of the
// hubs, and what is left is a small set of equations. Those are solved by adding only (never
// 1 minus something close to 1), which is what keeps tiny chances exact.

import type { Graph } from "./graph.ts";

const NONE = -1;
/** Columns before the hubs: cost so far, and the chance of finishing before any hub. */
const COST = 0;
const DONE = 1;
const HUBS = 2;

export interface Chain {
  /** Expected cost to finish from each state. What giving up costs, for a state with no move. */
  value: Float64Array<ArrayBuffer>;
  /** How many times each state's move is made on average, starting from one state. */
  visits: (start: number) => Float64Array<ArrayBuffer>;
  hubs: number;
}

export function solveChain(g: Graph, act: Int32Array, kindCost: Float64Array, giveUp = Infinity): Chain {
  const n = g.codes.length;
  const costOf = (i: number): number => kindCost[g.actMove[act[i]!]!]!;
  const tableOf = (i: number) => g.tables[g.actTable[act[i]!]!]!;

  // --- Hubs -----------------------------------------------------------------
  // A reroll used from many states is one hub: they all wait on the same roll.
  const hubOf = new Int32Array(n).fill(NONE);
  const hubTables: number[] = [];
  const hubStates: number[] = [];
  const tableHub = new Map<number, number>();
  const inner: number[] = [];
  for (let i = 0; i < n; i++) {
    if (act[i]! < 0) continue;
    const t = g.actTable[act[i]!]!;
    if (!g.tables[t]!.shared) {
      inner.push(i);
      continue;
    }
    let h = tableHub.get(t);
    if (h === undefined) {
      tableHub.set(t, (h = hubTables.length));
      hubTables.push(t);
    }
    hubOf[i] = h;
  }
  // Then any state a circle of the others comes back to. `order` ends up with every state after
  // the ones it leads to.
  const T = hubTables.length;
  const seen = new Uint8Array(n);
  const order: number[] = [];
  for (const root of inner) {
    if (seen[root]) continue;
    const stack = [root];
    const next = [0];
    seen[root] = 1;
    while (stack.length > 0) {
      const top = stack.length - 1;
      const i = stack[top]!;
      const { to } = tableOf(i);
      if (next[top]! >= to.length) {
        seen[i] = 2;
        order.push(i);
        stack.pop();
        next.pop();
        continue;
      }
      const j = to[next[top]!++]!;
      if (j === i || act[j]! < 0 || hubOf[j] !== NONE) continue;
      if (seen[j] === 1) {
        hubOf[j] = T + hubStates.length;
        hubStates.push(j);
      } else if (seen[j] === 0) {
        seen[j] = 1;
        stack.push(j);
        next.push(0);
      }
    }
  }
  const K = T + hubStates.length;
  const W = K + HUBS;

  // --- Every other state in terms of the hubs ---------------------------------
  const rowOf = new Int32Array(n).fill(NONE);
  let rows = 0;
  for (const i of order) if (hubOf[i] === NONE) rowOf[i] = rows++;
  const row = new Float64Array(rows * W);
  /** Adds up where a table leads. `self` is left out and shared over the rest. */
  const gather = (out: Float64Array, at: number, table: { to: Int32Array; chance: Float64Array }, self: number): number => {
    let leave = 0;
    for (let k = 0; k < table.to.length; k++) {
      const j = table.to[k]!;
      const p = table.chance[k]!;
      if (j === self) continue;
      leave += p;
      if (g.finished[j]) out[at + DONE]! += p;
      else if (act[j]! < 0) {
        out[at + DONE]! += p;
        out[at + COST]! += p * giveUp;
      }
      else if (hubOf[j] !== NONE) {
        out[at + HUBS + hubOf[j]!]! += p;
        // A state on a shared reroll pays for the reroll. A hub state pays in its own equation.
        if (hubOf[j]! < T) out[at + COST]! += p * costOf(j);
      } else {
        const o = rowOf[j]! * W;
        for (let c = 0; c < W; c++) out[at + c]! += p * row[o + c]!;
      }
    }
    return leave;
  };
  for (const i of order) {
    if (hubOf[i] !== NONE) continue;
    const at = rowOf[i]! * W;
    const leave = gather(row, at, tableOf(i), i);
    row[at + COST]! += costOf(i);
    for (let c = 0; c < W; c++) row[at + c]! /= leave;
  }

  // --- The hubs' own equations -------------------------------------------------
  const M = Array.from({ length: K }, (_, h) => {
    const r = new Float64Array(W);
    if (h < T) gather(r, 0, g.tables[hubTables[h]!]!, NONE);
    else {
      const i = hubStates[h - T]!;
      gather(r, 0, tableOf(i), NONE);
      r[COST]! += costOf(i);
    }
    return r;
  });
  // Take hubs out one at a time, last first, passing on what they stood for.
  const away = new Float64Array(K);
  for (let c = K - 1; c >= 0; c--) {
    const C = M[c]!;
    let s = C[DONE]!;
    for (let k = 0; k < c; k++) s += C[HUBS + k]!;
    away[c] = s;
    for (let r = 0; r < c; r++) {
      const R = M[r]!;
      const f = R[HUBS + c]! / s;
      if (f === 0) continue;
      R[COST]! += f * C[COST]!;
      R[DONE]! += f * C[DONE]!;
      for (let k = 0; k < c; k++) R[HUBS + k]! += f * C[HUBS + k]!;
    }
  }
  const hubValue = new Float64Array(K);
  for (let c = 0; c < K; c++) {
    let v = M[c]![COST]!;
    for (let k = 0; k < c; k++) v += M[c]![HUBS + k]! * hubValue[k]!;
    hubValue[c] = v / away[c]!;
  }

  const value = new Float64Array(n).fill(giveUp);
  for (let i = 0; i < n; i++) {
    if (g.finished[i]) value[i] = 0;
    else if (act[i]! < 0) continue;
    else if (hubOf[i] !== NONE) value[i] = hubValue[hubOf[i]!]! + (hubOf[i]! < T ? costOf(i) : 0);
    else {
      const at = rowOf[i]! * W;
      let v = row[at + COST]!;
      for (let k = 0; k < K; k++) v += row[at + HUBS + k]! * hubValue[k]!;
      value[i] = v;
    }
  }

  const visits = (start: number): Float64Array<ArrayBuffer> => {
    const out = new Float64Array(n);
    if (act[start]! < 0) return out;
    // How often each hub is come to, from the same equations read the other way.
    const enter = new Float64Array(K);
    if (hubOf[start] !== NONE) enter[hubOf[start]!] = 1;
    else for (let k = 0; k < K; k++) enter[k] = row[rowOf[start]! * W + HUBS + k]!;
    for (let c = K - 1; c >= 0; c--) {
      const f = enter[c]! / away[c]!;
      for (let k = 0; k < c; k++) enter[k]! += f * M[c]![HUBS + k]!;
    }
    const times = new Float64Array(K);
    for (let c = 0; c < K; c++) {
      let v = enter[c]!;
      for (let r = 0; r < c; r++) v += times[r]! * M[r]![HUBS + c]!;
      times[c] = v / away[c]!;
    }
    // Then let that flow on through the states between them.
    const pass = (table: { to: Int32Array; chance: Float64Array }, many: number, self: number): void => {
      for (let k = 0; k < table.to.length; k++) if (table.to[k] !== self) out[table.to[k]!]! += many * table.chance[k]!;
    };
    out[start] = 1;
    hubTables.forEach((t, h) => pass(g.tables[t]!, times[h]!, NONE));
    hubStates.forEach((i, h) => pass(tableOf(i), times[T + h]!, NONE));
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k]!;
      if (hubOf[i] !== NONE || out[i] === 0) continue;
      const { to, chance } = tableOf(i);
      let leave = 0;
      for (let x = 0; x < to.length; x++) if (to[x] !== i) leave += chance[x]!;
      out[i]! /= leave;
      pass(tableOf(i), out[i]!, i);
    }
    hubStates.forEach((i, h) => (out[i] = times[T + h]!));
    for (let i = 0; i < n; i++) if (act[i]! < 0) out[i] = 0;
    return out;
  };
  return { value, visits, hubs: K };
}
