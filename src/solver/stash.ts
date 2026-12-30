// The chance of finishing with what you have (BRIEF.md section 7, "The stash planner").
//
// A route is solved as if nothing runs out. Playing it with a real stash, sooner or later something
// does. From then on the craft follows the best route without that ingredient, and so on until it
// finishes or nothing left can. Each of those routes is solved once and kept.
//
// The plan is the best route found, not a proven best. test/solver/stash.test.ts holds it to within
// 3 points of the exact best on crafts small enough to work out in full.

import { makeRng, type Rng } from "../engine/rng.ts";
import type { BuilderId } from "../stream/events.ts";
import type { Graph } from "./graph.ts";
import type { Variant } from "./model.ts";
import { bestChance, builderMay, solveGraph, type Costs, type Solution } from "./policy.ts";
import { makePlayer, PATH_LENGTH, PATH_START, pickFrom, type Player, type SampledPath } from "./rollout.ts";

/** How many of each you will spend. Anything not listed counts as none. */
export type Stash = Readonly<Record<string, number>>;

export interface Score {
  chance: number;
  /** Standard error of the chance. */
  noise: number;
  crafts: number;
  finished: number;
  /** For crafts that failed: what they were out of when they stopped, most common first. */
  blockedBy: { ingredient: string; crafts: number }[];
  /** What a typical craft uses up first. null when at least half never run out of anything. */
  runsOutFirst: string | null;
  paths: StashPath[];
  /** The crafts in the batches they were played in. */
  batches: { done: number; finished: number; paths: StashPath[] }[];
  /** How many of each ingredient every craft spent. */
  used: Map<string, Float64Array>;
}

export type StashPath = SampledPath & { ranOut: string | null };

export interface Plan {
  weights: Costs;
  /** The route from here, with everything in the stash still there. */
  readonly route: Solution;
  score: Score;
  /** Weight settings tried. */
  tried: number;
  /** The same way of playing from another state or stash. */
  from: (start: number, stash: Stash) => Score;
}

interface Leg {
  /** The route, with the best chance of finishing followed wherever nothing is sure to. */
  readonly solution: Solution;
  /** Its moves where it is sure, before that is worked out. */
  readonly act: Int32Array;
  player: Player;
}

/** What one try leaves for the next, for the same things in stock. */
interface Kept {
  act: Int32Array;
  /** The best chance of finishing, once something needs it. */
  otherwise: Int32Array | null;
}

/** Every route one set of weights can fall back on, solved as they are needed. */
class Legs {
  readonly names: string[];
  /** The amounts moves ask for, per ingredient, smallest first. What is left matters only against these. */
  readonly amounts: number[][];
  readonly #g: Graph;
  readonly #costs: Costs;
  readonly #builder: BuilderId | undefined;
  readonly #giveUp: number;
  readonly #legs = new Map<string, Leg>();
  readonly #last: Map<string, Kept>;
  readonly #index: Map<string, number>;

  constructor(g: Graph, costs: Costs, builder?: BuilderId, giveUp = Infinity, last = new Map<string, Kept>()) {
    this.#last = last;
    this.#giveUp = giveUp;
    this.#g = g;
    this.#costs = costs;
    this.#builder = builder;
    const amounts = new Map<string, Set<number>>();
    for (const m of g.kinds) {
      if (builder && !builderMay(builder, m)) continue;
      for (const v of m.variants) {
        for (const [name, many] of Object.entries(v.uses)) amounts.set(name, (amounts.get(name) ?? new Set()).add(many));
      }
    }
    this.names = [...amounts.keys()];
    this.amounts = this.names.map((n) => [...amounts.get(n)!].sort((a, b) => a - b));
    this.#index = new Map(this.names.map((n, k) => [n, k]));
  }

  /** Arithmetic done so far. */
  work = 0;

  /** How many of the amounts asked for can still be paid. */
  level(k: number, left: number): number {
    let c = 0;
    for (const a of this.amounts[k]!) if (a <= left) c++;
    return c;
  }

  /** `from` is the route the craft was on, to start working from. A `rare` one is only worked out roughly. */
  at(levels: readonly number[], from?: Leg, rare = false): Leg {
    const key = levels.join();
    let leg = this.#legs.get(key);
    if (!leg) {
      const can = (v: Variant): boolean => Object.entries(v.uses).every(([name, many]) => {
        const k = this.#index.get(name)!;
        const c = levels[k]!;
        return c > 0 && many <= this.amounts[k]![c - 1]!;
      });
      const g = this.#g;
      const indexOf = (n: string): number => this.#index.get(n)!;
      const near = this.#last.get(key)?.act ?? from?.act;
      const own = solveGraph(g, this.#costs, { can, giveUp: this.#giveUp, ...(near ? { near } : {}), ...(rare ? { passes: RARE_PASSES } : {}), ...(this.#builder ? { builder: this.#builder } : {}) });
      this.work += own.work;
      const kept: Kept = this.#last.get(key) ?? { act: own.act, otherwise: null };
      kept.act = own.act;
      this.#last.set(key, kept);
      // Most crafts never come to where the route stops, and what to do there is slow to work out.
      // It does not hang on the weights either, so every try shares it.
      let whole: Solution | null = null;
      const filled = (): Solution => {
        const mine = (v: Variant): boolean => can(v) && Object.keys(v.uses).every((name) => this.#costs.of(name) < Infinity);
        return (whole ??= own.filled((kept.otherwise ??= bestChance(g, mine, this.#builder))));
      };
      const sure = makePlayer(g, own, indexOf);
      let rest: Player | null = null;
      leg = {
        act: own.act,
        get solution() {
          return filled();
        },
        player: (i) => (own.act[i]! >= 0 || g.finished[i] ? sure(i) : (rest ??= makePlayer(g, filled(), indexOf))(i)),
      };
      this.#legs.set(key, leg);
    }
    return leg;
  }
}

export interface ScoreOptions {
  seed: number;
  crafts: number;
}

/**
 * What this many crafts never ran into, few will. The route for it need not be the best one: each
 * such case moves the chance by a fraction of a point, and playing a poorer route can only make the
 * chance read low. The next try carries on from where this one left it.
 */
const COMMON = 500;
const RARE_PASSES = 2;

function play(g: Graph, legs: Legs, start: number, stash: Stash, options: ScoreOptions): Score {
  const rng: Rng = makeRng(options.seed);
  const K = legs.names.length;
  const have = Float64Array.from(legs.names, (n) => stash[n] ?? 0);
  const fullLevels = Array.from(have, (n, k) => legs.level(k, n));
  const full = legs.at(fullLevels);
  const every = Math.max(1, Math.ceil(options.crafts / 400));
  const batch = Math.max(1, Math.ceil(options.crafts / 40));
  const paths: Score["paths"] = [];
  const blocked = new Map<number, number>();
  const firstOut = new Map<number, number>();
  const batches: Score["batches"] = [];
  const used = legs.names.map(() => new Float64Array(options.crafts));
  let fresh: StashPath[] = [];
  let finished = 0;
  let ranOutCrafts = 0;
  const left = new Float64Array(K);

  for (let c = 0; c < options.crafts; c++) {
    left.set(have);
    let levels = fullLevels;
    let leg = full;
    let i = start;
    let steps = 0;
    let first = -1;
    let firstAt = 0;
    let lastOut = -1;
    const path: number[] | null = c % every === 0 ? [start] : null;
    const add = (state: number): void => {
      if (path && path.push(state) > PATH_LENGTH) path.splice(PATH_START, 1);
    };
    for (let node = leg.player(i); node; node = leg.player(i)) {
      // The most times this move can be made before something drops below what a move asks for.
      let most = Infinity;
      for (const [k, many] of node.uses) {
        const floor = legs.amounts[k]![levels[k]! - 1]!;
        most = Math.min(most, Math.floor((left[k]! - floor) / many) + 1);
      }
      let times = 1;
      if (node.stay) times += Math.floor(Math.log(1 - rng()) / Math.log(node.again));
      if (times > most) {
        times = most;
        i = pickFrom(node.stay!, rng);
        add(i);
      } else {
        if (times > 1 && path) add(pickFrom(node.stay!, rng));
        i = pickFrom(node.leave, rng);
        add(i);
      }
      steps += times;
      let next = levels;
      for (const [k, many] of node.uses) {
        left[k]! -= many * times;
        const now = legs.level(k, left[k]!);
        if (now === levels[k]) continue;
        if (next === levels) next = levels.slice();
        next[k] = now;
        lastOut = k;
        if (first < 0) {
          first = k;
          firstAt = steps;
        }
      }
      if (next !== levels) {
        levels = next;
        leg = legs.at(levels, leg, c >= COMMON);
      }
    }
    const done = g.finished[i] === 1;
    if (done) finished++;
    else blocked.set(lastOut, (blocked.get(lastOut) ?? 0) + 1);
    // Running out on the move that finished it did not hold it up.
    if (first >= 0 && !(done && firstAt === steps)) {
      ranOutCrafts++;
      firstOut.set(first, (firstOut.get(first) ?? 0) + 1);
    }
    if (path) {
      const p = { craft: c + 1, states: path, steps, ranOut: done ? null : (legs.names[lastOut] ?? "Everything") };
      paths.push(p);
      fresh.push(p);
    }
    for (let k = 0; k < K; k++) used[k]![c] = have[k]! - left[k]!;
    if ((c + 1) % batch === 0 || c + 1 === options.crafts) {
      batches.push({ done: c + 1, finished, paths: fresh });
      fresh = [];
    }
  }

  const n = Math.max(1, options.crafts);
  const chance = finished / n;
  const commonest = [...firstOut].sort((a, b) => b[1] - a[1])[0];
  return {
    chance, finished, crafts: options.crafts, paths, batches,
    used: new Map(legs.names.map((n, k) => [n, used[k]!])),
    // Never quite zero: twenty thousand misses in a row do not prove a craft impossible.
    noise: Math.sqrt(Math.max(chance * (1 - chance), 1 / n) / n),
    blockedBy: [...blocked].filter(([k]) => k >= 0).sort((a, b) => b[1] - a[1]).map(([k, crafts]) => ({ ingredient: legs.names[k]!, crafts })),
    runsOutFirst: commonest && ranOutCrafts * 2 > n ? legs.names[commonest[0]]! : null,
  };
}

const planOf = (g: Graph, legs: Legs, costs: Costs, start: number, stash: Stash, options: ScoreOptions, tried: number, score?: Score): Plan => ({
  weights: costs, tried,
  get route() {
    return legs.at(legs.names.map((n, k) => legs.level(k, stash[n] ?? 0))).solution;
  },
  score: score ?? play(g, legs, start, stash, options),
  from: (i, s) => play(g, legs, i, s, options),
});

/** Crafts per try while searching. The winner is played again in full. */
const TRY_CRAFTS = 5_000;
/** The full count is played on fresh dice, or the winner would keep the luck that made it win. */
const freshSeed = (seed: number): number => seed ^ 0x51a5;

/** What one method can do alone with a stash: the better of a few sets of weights, with no search. */
export function playMethod(g: Graph, builder: BuilderId, tries: readonly Costs[], start: number, stash: Stash, options: ScoreOptions): Plan {
  const last = new Map<string, Kept>();
  let best: { legs: Legs; costs: Costs; chance: number } | null = null;
  for (const costs of tries) {
    const legs = new Legs(g, costs, builder, Infinity, last);
    const { chance } = play(g, legs, start, stash, { seed: options.seed, crafts: Math.min(TRY_CRAFTS, options.crafts) });
    if (!best || chance > best.chance) best = { legs, costs, chance };
  }
  return planOf(g, best!.legs, best!.costs, start, stash, { ...options, seed: freshSeed(options.seed) }, tries.length);
}

/** One set of weights played out, with no search. A `builder` keeps to that method and the common moves. */
export function playStash(g: Graph, costs: Costs, start: number, stash: Stash, options: ScoreOptions & { builder?: BuilderId }): Plan {
  return planOf(g, new Legs(g, costs, options.builder), costs, start, stash, options, 1);
}

const ROUNDS = 6;
/** How far one try moves a weight, up or down. A second pass takes smaller steps. */
const STEPS = [6, 2.5];
/**
 * Arithmetic done before the search stops, about ten seconds of it. A count and not a clock, so the
 * same craft always gets the same plan.
 */
const WORK = 5e9;
/** Searched for like a weight: what stopping unfinished costs. */
const GIVE_UP = "giving up";

/**
 * Searches for the weights whose route makes the most of a stash.
 *
 * First the brief's way: whatever ends the most failed crafts gets dearer. That alone can go the
 * wrong way, because the ingredient that runs out is sometimes the one worth spending. So then each
 * ingredient in turn is tried dearer and cheaper, for as long as that helps.
 */
export function planStash(g: Graph, seedCosts: Costs, start: number, stash: Stash, options: ScoreOptions & { onFirst?: (plan: Plan) => void; onTry?: (tried: number, chance: number, best: number) => void; work?: number }): Plan {
  const limit = options.work ?? WORK;
  let tried = 0;
  let work = 0;
  let top = 0;
  type Weights = ReadonlyMap<string, number>;
  // Until a try says otherwise, only a route that is sure to finish will do.
  interface Try { weights: Weights; legs: Legs; score: Score }

  const names = new Legs(g, seedCosts).names.filter((n) => (stash[n] ?? 0) > 0 && seedCosts.of(n) < Infinity);
  const costsOf = (w: Weights): Costs => ({ of: (n) => w.get(n) ?? seedCosts.of(n), click: seedCosts.click });
  const last = new Map<string, Kept>();
  const attempt = (weights: Weights): Try => {
    const legs = new Legs(g, costsOf(weights), undefined, weights.get(GIVE_UP), last);
    const score = play(g, legs, start, stash, { seed: options.seed, crafts: Math.min(TRY_CRAFTS, options.crafts) });
    tried++;
    work += legs.work;
    top = Math.max(top, score.chance);
    options.onTry?.(tried, score.chance, top);
    return { weights, legs, score };
  };
  // Every try meets the same dice, so a small gain is worth following. The full count settles it.
  const better = (a: Try, b: Try): boolean => a.score.chance - b.score.chance > 0.5 * a.score.noise;
  const full = (t: Try, seed: number): Plan => planOf(g, t.legs, costsOf(t.weights), start, stash, { seed, crafts: options.crafts }, tried);

  const seedWeights: Weights = new Map(names.map((n) => [n, seedCosts.of(n)]));
  const first = attempt(seedWeights);
  let best = first;
  options.onFirst?.(planOf(g, first.legs, seedCosts, start, stash, options, tried, first.score));

  // What you have little of is dear, whatever it trades for.
  const scale = names.map((n) => seedCosts.of(n) * stash[n]!).sort((a, b) => a - b)[names.length >> 1] ?? 1;
  for (const mix of [1, 0.5]) {
    if (work >= limit) break;
    const t = attempt(new Map(names.map((n) => [n, seedCosts.of(n) ** (1 - mix) * (scale / stash[n]!) ** mix])));
    if (better(t, best)) best = t;
  }

  let latest = best;
  for (let round = 0, dry = 0; round < ROUNDS && dry < 2 && work < limit; round++) {
    const b = latest.score.blockedBy[0]?.ingredient;
    if (b === undefined) break;
    latest = attempt(new Map(latest.weights).set(b, latest.weights.get(b)! * 4));
    if (better(latest, best)) {
      best = latest;
      dry = 0;
    } else dry++;
  }

  // A gamble that can end nowhere, such as the last exalt, is worth it once giving up has a price.
  // All of the stash is about what a finished item is worth.
  const worth = names.reduce((a, n) => a + best.weights.get(n)! * stash[n]!, 0);
  const gambles = best.score.chance < 1 && work < limit ? [1, 4].map((times) => attempt(new Map(best.weights).set(GIVE_UP, worth * times))) : [];
  const gamble = gambles.reduce<Try | null>((a, t) => (!a || better(t, a) ? t : a), null);

  const climb = (from: Try, until: number): Try => {
    let at = from;
    for (const step of STEPS) {
      const knobs = [...at.weights.keys()];
      for (let since = 0, k = 0; since < knobs.length && at.score.chance < 1 && work < until; k = (k + 1) % knobs.length) {
        const n = knobs[k]!;
        let gained = false;
        for (const by of [step, 1 / step]) {
          const t = attempt(new Map(at.weights).set(n, at.weights.get(n)! * by));
          if (!better(t, at)) continue;
          at = t;
          gained = true;
          break;
        }
        since = gained ? 0 : since + 1;
      }
    }
    return at;
  };
  // The two kinds of route lead to different places, so both are followed and the better one kept.
  const [a, b] = [best, gamble].sort((x, y) => (y?.score.chance ?? 0) - (x?.score.chance ?? 0));
  best = climb(a!, work + (limit - work) / 2);
  if (b) {
    const other = climb(b, limit);
    if (better(other, best)) best = other;
  }

  // Fresh dice: the luckiest of many tries looks better than it is.
  const seed = freshSeed(options.seed);
  const plan = full(best, seed);
  if (best === first) return plan;
  const plain = full(first, seed);
  return plain.score.chance > plan.score.chance ? plain : plan;
}
