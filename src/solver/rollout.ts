// Plays the route many times over, for the spread the solve's average hides.
//
// Most crafts are one reroll used again and again until it hits. Those repeats are not stepped
// through: how many it takes is one random number (the wait for a first success), and what it lands
// on when it stops is another. It is exactly the same game, only quicker to play.

import { makeRng, type Rng } from "../engine/rng.ts";
import type { Graph } from "./graph.ts";
import type { Solution } from "./policy.ts";
import type { UnconfirmedId } from "./unconfirmed.ts";

export interface RolloutOptions {
  seed: number;
  crafts: number;
  onBatch?: (done: number, paths: SampledPath[]) => void;
  /** Stop early, with fewer crafts, rather than run for minutes. Counted in random steps drawn. */
  maxDraws?: number;
}

export interface SampledPath {
  /** Which craft, from 1. */
  craft: number;
  /** State ids. A long run of rerolls shows one of the results it threw away. */
  states: number[];
  steps: number;
}

export interface Rollout {
  crafts: number;
  /** Weighted use of each craft. */
  cost: Float64Array;
  /** Moves made in each craft. */
  steps: Float64Array;
  ingredients: string[];
  /** used[k][i]: how many of ingredient k craft i spent. */
  used: Float64Array[];
  paths: SampledPath[];
}

export const PATH_LENGTH = 24;
export const PATH_START = 4;
const BATCHES = 40;

export interface Pick {
  to: number[];
  /** Running total of the chances. */
  upTo: number[];
}

export interface Node {
  cost: number;
  uses: readonly (readonly [ingredient: number, many: number])[];
  /** The rule this move rests on, when it is not confirmed. */
  unconfirmed: UnconfirmedId | undefined;
  /** Chance of landing on a state that calls for the same reroll again. */
  again: number;
  stay: Pick | null;
  leave: Pick;
}

export function pickFrom(p: Pick, rng: Rng): number {
  const r = rng() * p.upTo[p.upTo.length - 1]!;
  let lo = 0;
  let hi = p.upTo.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.upTo[mid]! > r) hi = mid;
    else lo = mid + 1;
  }
  return p.to[lo]!;
}

function toPick(list: readonly (readonly [to: number, chance: number])[]): Pick {
  let sum = 0;
  return { to: list.map(([to]) => to), upTo: list.map(([, p]) => (sum += p)) };
}

/** The move to make in a state, ready to roll. null when there is none to make. */
export type Player = (state: number) => Node | null;

export function makePlayer(g: Graph, s: Solution, indexOf: (ingredient: string) => number): Player {
  const nodes = new Map<string, Node>();
  const at = new Map<number, Node | null>();
  const makeNode = (i: number): Node | null => {
    const m = s.moveOf(i);
    if (!m) return null;
    // The same move with the same odds is the same step, whatever state it is used from.
    const kind = g.actMove[s.act[i]!]!;
    const key = `${m.table}|${kind}`;
    const known = nodes.get(key);
    if (known) return known;
    const table = g.tables[m.table]!;
    const stay: [number, number][] = [];
    const leave: [number, number][] = [];
    table.to.forEach((to, k) => {
      const a = s.act[to]!;
      const same = a >= 0 && g.actTable[a] === m.table && g.actMove[a] === kind;
      (same ? stay : leave).push([to, table.chance[k]!]);
    });
    const node: Node = {
      cost: m.cost,
      uses: Object.entries(m.variant.uses).map(([name, many]) => [indexOf(name), many] as const),
      unconfirmed: m.move.unconfirmed,
      again: stay.reduce((a, [, p]) => a + p, 0),
      stay: stay.length > 0 ? toPick(stay) : null,
      leave: toPick(leave),
    };
    nodes.set(key, node);
    return node;
  };
  return (i) => {
    let node = at.get(i);
    if (node === undefined) at.set(i, (node = makeNode(i)));
    return node;
  };
}

export function rollout(g: Graph, s: Solution, start: number, options: RolloutOptions): Rollout {
  if (!(s.value[start]! < Infinity)) throw new Error("no route from here is sure to finish");
  const names: string[] = [];
  const used: Float64Array[] = [];
  const nodeOf = makePlayer(g, s, (name) => {
    let k = names.indexOf(name);
    if (k < 0) {
      k = names.push(name) - 1;
      used.push(new Float64Array(options.crafts));
    }
    return k;
  });

  const rng = makeRng(options.seed);
  const cost = new Float64Array(options.crafts);
  const steps = new Float64Array(options.crafts);
  const paths: SampledPath[] = [];
  const maxDraws = options.maxDraws ?? 40_000_000;
  const every = Math.max(1, Math.ceil(options.crafts / 400));
  const batch = Math.max(1, Math.ceil(options.crafts / BATCHES));
  let fresh: SampledPath[] = [];
  let draws = 0;
  let c = 0;
  while (c < options.crafts && draws < maxDraws) {
    let i = start;
    const path: number[] | null = c % every === 0 ? [start] : null;
    const add = (state: number): void => {
      // Keep how it began and how it ended. The middle of a long craft is not worth the room.
      if (path && path.push(state) > PATH_LENGTH) path.splice(PATH_START, 1);
    };
    let node = nodeOf(i);
    for (; node && draws < maxDraws; node = nodeOf(i)) {
      let times = 1;
      if (node.stay) {
        const extra = Math.floor(Math.log(1 - rng()) / Math.log(node.again));
        times += extra;
        if (extra > 0 && path) add(pickFrom(node.stay, rng));
      }
      i = pickFrom(node.leave, rng);
      add(i);
      cost[c]! += node.cost * times;
      steps[c]! += times;
      for (const [k, many] of node.uses) used[k]![c]! += many * times;
      draws++;
    }
    // Out of time part way through a craft. It is not counted.
    if (node) break;
    c++;
    if (path) {
      const p = { craft: c, states: path, steps: steps[c - 1]! };
      paths.push(p);
      fresh.push(p);
    }
    if (options.onBatch && (c % batch === 0 || c === options.crafts)) {
      options.onBatch(c, fresh);
      fresh = [];
    }
  }
  if (options.onBatch && fresh.length > 0) options.onBatch(c, fresh);
  return { crafts: c, cost: cost.slice(0, c), steps: steps.slice(0, c), ingredients: names, used: used.map((u) => u.slice(0, c)), paths };
}
