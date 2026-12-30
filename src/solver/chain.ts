// What a fixed route costs from every state, and how often it uses each one. Exact, with no loop
// that has to settle, so a one in a billion craft is worked out as well as a coin flip.
//
// A route goes round: miss, clear, try again. Name a few states "hubs" so that every circle passes
// through one. Between hubs nothing repeats, so each state's cost is written once in terms of the
// hubs, and what is left is a small set of equations. Those are solved by adding only (never
// 1 minus something close to 1), which is what keeps tiny chances exact.

import type { Graph } from "./graph.ts";

const NONE = -1;

/**
 * Rows with a cost so far, the chance of finishing before any hub, and the chance of coming to each
 * hub. There can be thousands of hubs and a row meets a few of them, so only those are kept, in order.
 */
class Rows {
  readonly cost: Float64Array;
  readonly done: Float64Array;
  readonly from: Int32Array;
  readonly to: Int32Array;
  hub = new Int32Array(1024);
  chance = new Float64Array(1024);
  #size = 0;

  constructor(count: number) {
    this.cost = new Float64Array(count);
    this.done = new Float64Array(count);
    this.from = new Int32Array(count);
    this.to = new Int32Array(count);
  }

  /** Keeps what the draft holds as row r, divided by `by`, and clears the draft. */
  keep(r: number, d: Draft, by: number): void {
    const hubs = d.hubs();
    if (this.#size + hubs.length > this.hub.length) {
      const room = Math.max(this.hub.length * 2, this.#size + hubs.length);
      const hub = new Int32Array(room);
      const chance = new Float64Array(room);
      hub.set(this.hub);
      chance.set(this.chance);
      this.hub = hub;
      this.chance = chance;
    }
    this.cost[r] = d.cost / by;
    this.done[r] = d.done / by;
    this.from[r] = this.#size;
    for (const h of hubs) {
      this.hub[this.#size] = h;
      this.chance[this.#size++] = d.at[h]! / by;
    }
    this.to[r] = this.#size;
    d.clear();
  }
}

/** One row being added up. */
class Draft {
  cost = 0;
  done = 0;
  readonly at: Float64Array;
  readonly #seen: Uint8Array;
  #touched: number[] = [];

  constructor(hubs: number) {
    this.at = new Float64Array(hubs);
    this.#seen = new Uint8Array(hubs);
  }

  add(h: number, p: number): void {
    if (this.#seen[h] === 0) {
      this.#seen[h] = 1;
      this.#touched.push(h);
    }
    this.at[h]! += p;
  }

  hubs(): number[] {
    return this.#touched.sort((a, b) => a - b);
  }

  clear(): void {
    for (const h of this.#touched) this.at[h] = this.#seen[h] = 0;
    this.#touched = [];
    this.cost = this.done = 0;
  }
}

export interface Chain {
  /** Expected cost to finish from each state. What giving up costs, for a state with no move. */
  value: Float64Array<ArrayBuffer>;
  /** How many times each state's move is made on average, starting from one state. */
  visits: (start: number) => Float64Array<ArrayBuffer>;
  hubs: number;
  /** Roughly how much arithmetic it took. A count, so it is the same on every computer. */
  work: number;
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
  const draft = new Draft(K);

  // --- Every other state in terms of the hubs ---------------------------------
  const rowOf = new Int32Array(n).fill(NONE);
  let rows = 0;
  for (const i of order) if (hubOf[i] === NONE) rowOf[i] = rows++;
  const row = new Rows(rows);
  /** Adds up where a table leads. `self` is left out and shared over the rest. */
  const gather = (table: { to: Int32Array; chance: Float64Array }, self: number): number => {
    let leave = 0;
    for (let k = 0; k < table.to.length; k++) {
      const j = table.to[k]!;
      const p = table.chance[k]!;
      if (j === self) continue;
      leave += p;
      if (g.finished[j]) draft.done += p;
      else if (act[j]! < 0) {
        draft.done += p;
        draft.cost += p * giveUp;
      } else if (hubOf[j] !== NONE) {
        draft.add(hubOf[j]!, p);
        // A state on a shared reroll pays for the reroll. A hub state pays in its own equation.
        if (hubOf[j]! < T) draft.cost += p * costOf(j);
      } else {
        const o = rowOf[j]!;
        draft.cost += p * row.cost[o]!;
        draft.done += p * row.done[o]!;
        for (let x = row.from[o]!; x < row.to[o]!; x++) draft.add(row.hub[x]!, p * row.chance[x]!);
      }
    }
    return leave;
  };
  for (const i of order) {
    if (hubOf[i] !== NONE) continue;
    const leave = gather(tableOf(i), i);
    draft.cost += costOf(i);
    row.keep(rowOf[i]!, draft, leave);
  }

  // --- The hubs' own equations -------------------------------------------------
  const equation = new Rows(K);
  for (let h = 0; h < K; h++) {
    if (h < T) gather(g.tables[hubTables[h]!]!, NONE);
    else {
      const i = hubStates[h - T]!;
      gather(tableOf(i), NONE);
      draft.cost += costOf(i);
    }
    equation.keep(h, draft, 1);
  }
  // Taking a hub out writes its equation into every other that leads to it, so the ones few lead to
  // go first. Any order gives the same answer. This one can be ten times less work.
  const arrivals = new Int32Array(K);
  for (let x = 0; x < (K > 0 ? equation.to[K - 1]! : 0); x++) arrivals[equation.hub[x]!]!++;
  const hubAt = Array.from({ length: K }, (_, h) => h);
  hubAt.sort((a, b) => Number(a >= T) - Number(b >= T) || (a < T ? 0 : arrivals[b]! - arrivals[a]!) || a - b);
  const placeOf = new Int32Array(K);
  hubAt.forEach((h, c) => (placeOf[h] = c));

  // Take hubs out one at a time, last first, passing on what they stood for. Each equation is
  // finished before the next is started: the ones after it are done by then.
  const M = new Rows(K);
  const away = new Float64Array(K);
  let work = rows > 0 ? row.to[rows - 1]! : 0;
  for (let c = K - 1; c >= 0; c--) {
    const h = hubAt[c]!;
    draft.cost = equation.cost[h]!;
    draft.done = equation.done[h]!;
    for (let x = equation.from[h]!; x < equation.to[h]!; x++) draft.add(placeOf[equation.hub[x]!]!, equation.chance[x]!);
    for (let r = K - 1; r > c; r--) {
      const p = draft.at[r]!;
      if (p === 0) continue;
      const f = p / away[r]!;
      draft.cost += f * M.cost[r]!;
      draft.done += f * M.done[r]!;
      for (let x = M.from[r]!; x < M.to[r]! && M.hub[x]! < r; x++) draft.add(M.hub[x]!, f * M.chance[x]!);
      work += M.to[r]! - M.from[r]!;
    }
    M.keep(c, draft, 1);
    let s = M.done[c]!;
    for (let x = M.from[c]!; x < M.to[c]! && M.hub[x]! < c; x++) s += M.chance[x]!;
    away[c] = s;
  }
  const settled = new Float64Array(K);
  for (let c = 0; c < K; c++) {
    let v = M.cost[c]!;
    for (let x = M.from[c]!; x < M.to[c]! && M.hub[x]! < c; x++) v += M.chance[x]! * settled[M.hub[x]!]!;
    settled[c] = v / away[c]!;
  }
  const hubValue = Float64Array.from(placeOf, (c) => settled[c]!);

  const value = new Float64Array(n).fill(giveUp);
  for (let i = 0; i < n; i++) {
    if (g.finished[i]) value[i] = 0;
    else if (act[i]! < 0) continue;
    else if (hubOf[i] !== NONE) value[i] = hubValue[hubOf[i]!]! + (hubOf[i]! < T ? costOf(i) : 0);
    else {
      const o = rowOf[i]!;
      let v = row.cost[o]!;
      for (let x = row.from[o]!; x < row.to[o]!; x++) v += row.chance[x]! * hubValue[row.hub[x]!]!;
      value[i] = v;
    }
  }

  const visits = (start: number): Float64Array<ArrayBuffer> => {
    const out = new Float64Array(n);
    if (act[start]! < 0) return out;
    // How often each hub is come to, from the same equations read the other way.
    const enter = new Float64Array(K);
    if (hubOf[start] !== NONE) enter[placeOf[hubOf[start]!]!] = 1;
    else {
      const o = rowOf[start]!;
      for (let x = row.from[o]!; x < row.to[o]!; x++) enter[placeOf[row.hub[x]!]!] = row.chance[x]!;
    }
    for (let c = K - 1; c >= 0; c--) {
      const f = enter[c]! / away[c]!;
      for (let x = M.from[c]!; x < M.to[c]! && M.hub[x]! < c; x++) enter[M.hub[x]!]! += f * M.chance[x]!;
    }
    const times = new Float64Array(K);
    const owed = new Float64Array(K);
    for (let c = 0; c < K; c++) {
      times[c] = (enter[c]! + owed[c]!) / away[c]!;
      for (let x = M.to[c]! - 1; x >= M.from[c]! && M.hub[x]! > c; x--) owed[M.hub[x]!]! += times[c]! * M.chance[x]!;
    }
    // Then let that flow on through the states between them.
    const pass = (table: { to: Int32Array; chance: Float64Array }, many: number, self: number): void => {
      for (let k = 0; k < table.to.length; k++) if (table.to[k] !== self) out[table.to[k]!]! += many * table.chance[k]!;
    };
    out[start] = 1;
    hubTables.forEach((t, h) => pass(g.tables[t]!, times[placeOf[h]!]!, NONE));
    hubStates.forEach((i, h) => pass(tableOf(i), times[placeOf[T + h]!]!, NONE));
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k]!;
      if (hubOf[i] !== NONE || out[i] === 0) continue;
      const { to, chance } = tableOf(i);
      let leave = 0;
      for (let x = 0; x < to.length; x++) if (to[x] !== i) leave += chance[x]!;
      out[i]! /= leave;
      pass(tableOf(i), out[i]!, i);
    }
    hubStates.forEach((i, h) => (out[i] = times[placeOf[T + h]!]!));
    for (let i = 0; i < n; i++) if (act[i]! < 0) out[i] = 0;
    return out;
  };
  return { value, visits, hubs: K, work };
}
