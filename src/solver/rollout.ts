// Plays the route many times over, for the spread the solve's average hides.
//
// Most crafts are one reroll used again and again until it hits. Those repeats are not stepped
// through: how many it takes is one random number (the wait for a first success), and what it lands
// on when it stops is another. It is exactly the same game, only quicker to play.

import { makeRng, type Rng } from "../engine/rng.ts";
import type { Graph } from "./graph.ts";
import type { Solution } from "./policy.ts";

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
  /** How many moves were made from each state, over all crafts. Repeats count where they began. */
  moves: Float64Array;
}

const PATH_LENGTH = 24;
const BATCHES = 40;

interface Pick {
  to: number[];
  /** Running total of the chances. */
  upTo: number[];
}

interface Node {
  cost: number;
  uses: readonly (readonly [ingredient: number, many: number])[];
  /** Chance of landing on a state that calls for the same reroll again. */
  again: number;
  stay: Pick | null;
  leave: Pick;
}

function pickFrom(p: Pick, rng: Rng): number {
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

export function rollout(g: Graph, s: Solution, start: number, options: RolloutOptions): Rollout {
  if (!(s.value[start]! < Infinity)) throw new Error("no route from here is sure to finish");
  const names: string[] = [];
  const used: Float64Array[] = [];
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
      uses: Object.entries(m.variant.uses).map(([name, many]) => {
        let k = names.indexOf(name);
        if (k < 0) {
          k = names.push(name) - 1;
          used.push(new Float64Array(options.crafts));
        }
        return [k, many] as const;
      }),
      again: stay.reduce((a, [, p]) => a + p, 0),
      stay: stay.length > 0 ? toPick(stay) : null,
      leave: toPick(leave),
    };
    nodes.set(key, node);
    return node;
  };
  const nodeOf = (i: number): Node | null => {
    let node = at.get(i);
    if (node === undefined) at.set(i, (node = makeNode(i)));
    return node;
  };

  const rng = makeRng(options.seed);
  const cost = new Float64Array(options.crafts);
  const steps = new Float64Array(options.crafts);
  const paths: SampledPath[] = [];
  const moves = new Float64Array(g.codes.length);
  const maxDraws = options.maxDraws ?? 40_000_000;
  const every = Math.max(1, Math.ceil(options.crafts / 400));
  const batch = Math.max(1, Math.ceil(options.crafts / BATCHES));
  let fresh: SampledPath[] = [];
  let draws = 0;
  let c = 0;
  while (c < options.crafts && draws < maxDraws) {
    let i = start;
    const path: number[] | null = c % every === 0 ? [start] : null;
    for (let node = nodeOf(i); node; node = nodeOf(i)) {
      let times = 1;
      if (node.stay) {
        const extra = Math.floor(Math.log(1 - rng()) / Math.log(node.again));
        times += extra;
        if (extra > 0 && path) path.push(pickFrom(node.stay, rng));
      }
      moves[i]! += times;
      i = pickFrom(node.leave, rng);
      path?.push(i);
      cost[c]! += node.cost * times;
      steps[c]! += times;
      for (const [k, many] of node.uses) used[k]![c]! += many * times;
      draws++;
    }
    c++;
    if (path) {
      const states = path.length <= PATH_LENGTH ? path : [...path.slice(0, 4), ...path.slice(4 - PATH_LENGTH)];
      const p = { craft: c, states, steps: steps[c - 1]! };
      paths.push(p);
      fresh.push(p);
    }
    if (options.onBatch && (c % batch === 0 || c === options.crafts || draws >= maxDraws)) {
      options.onBatch(c, fresh);
      fresh = [];
    }
  }
  return { crafts: c, cost: cost.slice(0, c), steps: steps.slice(0, c), ingredients: names, used: used.map((u) => u.slice(0, c)), paths, moves };
}
