// The plan as steps a person can follow: each different move once, and what to do on each result.
// Everything here is read off the solved route and exactly how often it uses each state, so a result
// no simulated craft happened to land on still gets the right next step.

import type { Outcome, RouteStep } from "../stream/events.ts";
import { unlockOf } from "../sourcing/sourcing.ts";
import type { Graph } from "./graph.ts";
import type { Solution } from "./policy.ts";
import type { Stash } from "./stash.ts";
import { list, type Words } from "./words.ts";

const MAX_STEPS = 12;

/**
 * `visits` is how many times a craft makes each state's move, on average. With a stash, a step that
 * takes more on average than there is says to repeat it only while it lasts.
 */
export function routeSteps(g: Graph, s: Solution, visits: Float64Array, start: number, words: Words, stash?: Stash): RouteStep[] {
  const stepOf = (i: number): number => (s.act[i]! < 0 ? -1 : g.actMove[s.act[i]!]!);

  // How often each move is made, and where it leads.
  const made = new Map<number, number>();
  const leads = new Map<number, Map<number, number>>();
  const uses = new Map<string, { step: number; table: number; many: number }>();
  for (let i = 0; i < visits.length; i++) {
    const many = visits[i]!;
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
  const kept = order.filter((step, k) => k === 0 || made.get(step)! >= 1 / 200).slice(0, MAX_STEPS);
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
    const about = m.move.kind === "bench" ? { action, ...unlocks(m.variant.id) } : { action };
    const short = stash !== undefined && Object.entries(m.variant.uses).some(([n, k]) => made.get(step)! * k > (stash[n] ?? 0));
    const again = short ? "Do it again while you have one" : "Do it again";
    const go = (to: number): string => (to === 0 ? "Finished" : to === here ? again : to === PASTE ? "Paste the item again" : `Go to step ${to}`);
    if (groups.size === 1) {
      const [to] = groups.keys();
      const only: Outcome = { chance: null, when: to === 0 ? "Then it is done" : "Then", then: go(to!), ...(to === 0 ? { ends: "finished" as const } : {}) };
      return { id: String(step), ...about, outcomes: [only] };
    }
    const told = tellApart(g, groups, words);
    const rest = pickRest(told, here);
    const last = (to: number): number => (to === 0 ? 0 : to === rest ? 3 : to === PASTE ? 2 : 1);
    const outcomes = [...told]
      .sort(([a, x], [b, y]) => last(a) - last(b) || y.p - x.p)
      .map(([to, t]): Outcome => ({
        chance: t.p,
        when: to === 0 ? "Every mod you asked for is on it" : to === rest ? "Anything else" : sentence(t),
        then: go(to),
        ...(to === 0 ? { ends: "finished" as const } : {}),
      }));
    return { id: String(step), ...about, outcomes };
  });
}

function unlocks(modId: string): { unlock?: string } {
  const from = unlockOf(modId);
  if (!from) return { unlock: "Where this craft unlocks is not known here yet" };
  return from.place === null ? {} : { unlock: from.text };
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

/** The most ways of describing one result before it stops being something a person can check. */
const MAX_WAYS = 4;

interface Way {
  /** Mods on it. */
  name: string;
  /** How many of the wanted mods that is. */
  on: number;
  /** What else to check. */
  facts: string;
  p: number;
}
interface Told {
  p: number;
  ways: Way[];
}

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
  if (groups.has(0)) out.set(0, { p: groups.get(0)!.p, ways: [] });
  for (const [on, some] of groupBy([...rows.values()], (r) => r.on)) {
    // How many is enough to go on, most of the time. If not, which ones.
    const byCount = wordsFor(some);
    if (byCount.clash === 0) tell(out, howMany(on), on, byCount);
    else for (const [mods, same] of groupBy(some, (r) => r.mods)) tell(out, mods, on, wordsFor(same));
  }
  return out;
}

const howMany = (on: number): string => (on === 0 ? "None of your mods" : `${on} of your mods`);

function tell(out: Map<number, Told>, name: string, on: number, { goes }: Wording): void {
  for (const [facts, { to, p }] of goes) {
    let t = out.get(to);
    if (!t) out.set(to, (t = { p: 0, ways: [] }));
    t.p += p;
    t.ways.push({ name, on, facts, p });
  }
}

/**
 * Which result to leave as "anything else": the one with the most to describe. Where another still
 * has too much to read, its likeliest ways stay and the others go to a paste, which is never wrong.
 */
function pickRest(told: Map<number, Told>, here: number): number {
  let rest = -2;
  let most = 1;
  for (const [to, t] of told) {
    if (to > 0 && (t.ways.length > most || (t.ways.length === most && to === here))) {
      rest = to;
      most = t.ways.length;
    }
  }
  const long = [...told].filter(([to, t]) => to !== 0 && to !== rest && t.ways.length > MAX_WAYS);
  if (long.length === 0) return rest;
  const paste = told.get(PASTE) ?? { p: 0, ways: [] };
  told.delete(PASTE);
  const move = (t: Told, keep: (w: Way, k: number) => boolean): void => {
    t.ways.sort((a, b) => b.p - a.p);
    const kept = t.ways.filter(keep);
    paste.ways.push(...t.ways.filter((w) => !kept.includes(w)));
    t.ways = kept;
    const p = kept.reduce((a, w) => a + w.p, 0);
    paste.p += t.p - p;
    t.p = p;
  };
  for (const [to, t] of long) if (to !== PASTE) move(t, (_, k) => k < MAX_WAYS);
  // "2 of your mods, but not listed here" would cover some of the rest too, so those go with it.
  const counts = new Set(paste.ways.map((w) => w.on));
  if (rest > 0) {
    const t = told.get(rest)!;
    move(t, (w) => !counts.has(w.on));
    if (t.ways.length === 0) {
      told.delete(rest);
      rest = PASTE;
    }
  }
  paste.ways = [...counts].sort((a, b) => a - b).map((on) => ({ name: `${howMany(on)}, but not listed here`, on, facts: "", p: 0 }));
  told.set(PASTE, paste);
  return rest;
}

function sentence({ ways }: Told): string {
  const byFacts = new Map<string, string[]>();
  for (const w of ways) byFacts.set(w.facts, [...(byFacts.get(w.facts) ?? []), w.name]);
  const text = [...byFacts].map(([facts, names]) => names.join(", or ") + (facts && `, with ${facts}`)).join("; or ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface Wording {
  /** What to check, and where it sends you. */
  goes: Map<string, { to: number; p: number }>;
  /** How much of it these words cannot tell apart. Those go to a paste. */
  clash: number;
}

/** The fewest facts that tell these rows apart. */
function wordsFor(rows: readonly Row[]): Wording {
  let best: Wording | null = null;
  let size = 0;
  for (const facts of FACT_SETS) {
    if (best?.clash === 0 && facts.length > size) break;
    const goes = new Map<string, { to: number; p: number }>();
    const mixed = new Set<string>();
    for (const r of rows) {
      const text = list(facts.map((f) => f(r.seen)));
      const known = goes.get(text);
      if (!known) goes.set(text, { to: r.to, p: r.p });
      else {
        known.p += r.p;
        if (known.to !== r.to) mixed.add(text);
      }
    }
    // Any mix at all counts, however unlikely, so a clean set of words is always preferred.
    let clash = 0;
    for (const text of mixed) {
      clash += goes.get(text)!.p + 1e-12;
      goes.get(text)!.to = PASTE;
    }
    if (!best || clash < best.clash || (clash === best.clash && goes.size < best.goes.size)) {
      best = { goes, clash };
      size = facts.length;
    }
  }
  return best!;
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
