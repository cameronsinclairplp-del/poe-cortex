// The plan as steps a person can follow: each different move once, and what to do on each result.
// Everything here is read off the solved route and how often the simulated crafts used it.

import type { Outcome, RouteStep } from "../stream/events.ts";
import type { Graph } from "./graph.ts";
import type { Solution } from "./policy.ts";
import type { Rollout } from "./rollout.ts";
import { list, type Words } from "./words.ts";

const MAX_STEPS = 12;

export function routeSteps(g: Graph, s: Solution, r: Rollout, start: number, words: Words): RouteStep[] {
  const stepOf = (i: number): number => (s.act[i]! < 0 ? -1 : g.actMove[s.act[i]!]!);

  // How often each move is made, and where it leads, over the simulated crafts.
  const made = new Map<number, number>();
  const leads = new Map<number, Map<number, number>>();
  const uses = new Map<string, { step: number; table: number; many: number }>();
  for (let i = 0; i < r.moves.length; i++) {
    const many = r.moves[i]!;
    if (many === 0) continue;
    const step = stepOf(i);
    made.set(step, (made.get(step) ?? 0) + many);
    const table = g.actTable[s.act[i]!]!;
    const u = uses.get(`${step}|${table}`);
    if (u) u.many += many;
    else uses.set(`${step}|${table}`, { step, table, many });
  }
  for (const { step, table, many } of uses.values()) {
    const share = many / made.get(step)!;
    let to = leads.get(step);
    if (!to) leads.set(step, (to = new Map()));
    const t = g.tables[table]!;
    t.to.forEach((x, k) => to.set(x, (to.get(x) ?? 0) + share * t.chance[k]!));
  }
  if (made.size === 0) return [];

  // First come, first listed: follow the likeliest results out from the item.
  const order: number[] = [stepOf(start)];
  for (let k = 0; k < order.length; k++) {
    const next = new Map<number, number>();
    for (const [x, p] of leads.get(order[k]!) ?? []) {
      const step = stepOf(x);
      if (step >= 0 && made.has(step)) next.set(step, (next.get(step) ?? 0) + p);
    }
    for (const [step] of [...next].sort((a, b) => b[1] - a[1])) if (!order.includes(step)) order.push(step);
  }
  // A move made in fewer than one craft in 200 is noise on the page. Pasting the item covers it.
  const kept = order.filter((step, k) => k === 0 || made.get(step)! >= r.crafts / 200).slice(0, MAX_STEPS);
  const number = new Map(kept.map((step, k) => [step, k + 1]));

  return kept.map((step) => {
    const here = number.get(step)!;
    const groups = new Map<number, Group>();
    for (const [x, p] of leads.get(step)!) {
      const to = g.finished[x] ? 0 : (number.get(stepOf(x)) ?? PASTE);
      let group = groups.get(to);
      if (!group) groups.set(to, (group = { p: 0, states: [] }));
      group.p += p;
      group.states.push([x, p]);
    }
    const m = s.moveOf(firstWith(g, s, step))!;
    const action = words.move(m.move, m.variant);
    const go = (to: number): string => (to === 0 ? "Finished" : to === here ? "Do it again" : to === PASTE ? "Paste the item again" : `Go to step ${to}`);
    if (groups.size === 1) {
      const [to] = groups.keys();
      const only: Outcome = { chance: null, when: to === 0 ? "Then it is done" : "Then", then: go(to!), ...(to === 0 ? { ends: "finished" as const } : {}) };
      return { id: String(step), action, outcomes: [only] };
    }
    const told = tellApart(g, groups, words);
    // The result with the most to describe is the one left as "anything else".
    let rest = -2;
    let most = 1;
    for (const [to, t] of told) {
      if (to !== 0 && (t.when.length > most || (t.when.length === most && to === here))) {
        rest = to;
        most = t.when.length;
      }
    }
    const last = (to: number): number => (to === 0 ? 0 : to === rest ? 2 : 1);
    const outcomes = [...told]
      .sort(([a, x], [b, y]) => last(a) - last(b) || y.p - x.p)
      .map(([to, t]): Outcome => ({
        chance: t.p,
        when: to === 0 ? "Every mod you asked for is on it" : to === rest ? "Anything else" : sentence(t.when),
        then: go(to),
        ...(to === 0 ? { ends: "finished" as const } : {}),
      }));
    return { id: String(step), action, outcomes };
  });
}

/** Where to go when the page has no step for a result. */
const PASTE = -1;

interface Group {
  p: number;
  states: [state: number, p: number][];
}

type Seen = ReturnType<Graph["model"]["seen"]>;
interface Row {
  to: number;
  p: number;
  seen: Seen;
  /** How many of the wanted mods are on it, and which. */
  on: number;
  mods: string;
}
const plural = (n: number, one: string, many = `${one}s`): string => (n === 0 ? `no ${many}` : `${n} ${n === 1 ? one : many}`);

/** Things a player can check at a glance, plainest first. */
const FACTS: ((x: Seen) => string)[] = [
  (x) => (x.roomSuffix + x.roomPrefix > 0 ? "room for more" : "no room left"),
  (x) => (x.roomSuffix > 0 ? "a free suffix" : "no free suffix"),
  (x) => (x.roomPrefix > 0 ? "a free prefix" : "no free prefix"),
  (x) => (x.low > 0 ? "a low roll in the way" : "no low roll in the way"),
  (x) => plural(x.badSuffix + x.badPrefix, "other mod"),
  (x) => plural(x.badSuffix, "other suffix", "other suffixes"),
  (x) => plural(x.badPrefix, "other prefix", "other prefixes"),
  (x) => plural(x.bench, "bench craft"),
];
/** Sets of up to three facts, fewest first. More than three is not something to check at a glance. */
const FACT_SETS = Array.from({ length: 2 ** FACTS.length }, (_, bits) => FACTS.filter((_, i) => bits & (1 << i)))
  .filter((f) => f.length <= 3)
  .sort((a, b) => a.length - b.length);

/**
 * Words for each result that no other result shares, so nobody has to guess which one they are
 * looking at. Results that cannot be told apart in a few words are sent back to a paste.
 */
function tellApart(g: Graph, groups: Map<number, Group>, words: Words): Map<number, Told> {
  const rows = new Map<string, Row>();
  for (const [to, { states }] of groups) {
    if (to === 0) continue;
    for (const [x, p] of states) {
      const progress = g.model.progress(g.codes[x]!);
      const seen = g.model.seen(g.codes[x]!);
      const mods = modsOn(progress, words);
      const key = `${to}|${mods}|${Object.values(seen).join()}`;
      const row = rows.get(key);
      if (row) row.p += p;
      else rows.set(key, { to, p, seen, mods, on: progress.reduce((a, c) => a + c.on, 0) });
    }
  }

  const out = new Map<number, Told>();
  const told = (to: number, p: number): Told => {
    let t = out.get(to);
    if (!t) out.set(to, (t = { p: 0, when: [] }));
    t.p += p;
    return t;
  };
  if (groups.has(0)) told(0, groups.get(0)!.p);
  const say = (list: Row[], name: (r: Row) => string): boolean => {
    let best: Map<string, number> | null = null;
    let size = 0;
    for (const facts of FACT_SETS) {
      if (best && facts.length > size) break;
      const goes = wordsFor(list, facts, name);
      if (goes && (!best || goes.size < best.size)) {
        best = goes;
        size = facts.length;
      }
    }
    if (!best) return false;
    for (const r of list) told(r.to, r.p);
    for (const [text, to] of best) {
      const [name, ...facts] = text.split(SPLIT);
      const { when } = told(to, 0);
      const same = when.find((w) => w.facts === facts.join(""));
      if (same) same.names.push(name!);
      else when.push({ names: [name!], facts: facts.join("") });
    }
    return true;
  };
  for (const [on, some] of groupBy([...rows.values()], (r) => r.on)) {
    // How many is enough to go on, most of the time. If not, which ones.
    if (say(some, () => (on === 0 ? "None of your mods" : `${on} of your mods`))) continue;
    for (const [mods, same] of groupBy(some, (r) => r.mods)) {
      if (say(same, () => mods)) continue;
      const paste = told(PASTE, same.reduce((a, r) => a + r.p, 0));
      paste.when.push({ names: [mods], facts: "" });
    }
  }
  return out;
}

interface Told {
  p: number;
  /** Mods on it, and what else to check. */
  when: { names: string[]; facts: string }[];
}
const SPLIT = "|";
const sentence = (when: Told["when"]): string => {
  const text = when.map(({ names, facts }) => names.join(", or ") + (facts && `, with ${facts}`)).join("; or ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** What to call each row under these facts, or null when two results would sound the same. */
function wordsFor(rows: readonly Row[], facts: readonly ((x: Seen) => string)[], name: (r: Row) => string): Map<string, number> | null {
  const goes = new Map<string, number>();
  for (const r of rows) {
    const text = facts.length === 0 ? name(r) : `${name(r)}${SPLIT}${list(facts.map((f) => f(r.seen)))}`;
    const known = goes.get(text);
    if (known !== undefined && known !== r.to) return null;
    goes.set(text, r.to);
  }
  return goes;
}

function groupBy<K>(rows: readonly Row[], key: (r: Row) => K): Map<K, Row[]> {
  const out = new Map<K, Row[]>();
  for (const r of rows) {
    const k = key(r);
    const some = out.get(k);
    if (some) some.push(r);
    else out.set(k, [r]);
  }
  return out;
}

/** Which of the wanted mods are on the item. */
function modsOn(clusters: { options: readonly number[]; on: number }[], words: Words): string {
  const on = clusters.flatMap((c) => {
    if (c.on === 0) return [];
    const names = c.options.map((i) => words.option(i));
    return c.on === names.length ? names : [`${c.on} of ${list(names, "or")}`];
  });
  return on.length === 0 ? "None of your mods" : list(on);
}

function firstWith(g: Graph, s: Solution, step: number): number {
  for (let i = 0; i < s.act.length; i++) if (s.act[i]! >= 0 && g.actMove[s.act[i]!] === step) return i;
  throw new Error("a step with no state");
}
