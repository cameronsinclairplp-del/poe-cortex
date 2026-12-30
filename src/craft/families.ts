// The mods a base can hold, gathered into families: one stat on one side, with its tiers, best first.

import { benchOptions, craftedTier } from "../engine/craft.ts";
import { buildPool } from "../engine/pool.ts";
import type { BaseRecord, PoolFile } from "../engine/types.ts";
import { shortText } from "../solver/words.ts";
import type { Side } from "../parse/types.ts";

export interface Tier {
  id: string;
  tier: number;
  /** Every line of the mod, joined with "and". */
  text: string;
  /** Lowest item level that can roll it. */
  level: number;
  /** 0: it never rolls. */
  weight: number;
}

/** Where the mod can come from. One that rolls may be on the bench or an essence too. */
export type From = "rolls" | "essence" | "bench";

export interface Family {
  key: string;
  group: string;
  side: Side;
  type: string;
  name: string;
  from: From;
  tiers: Tier[];
}

export const familyKey = (m: { group: string; side?: Side; type?: string }): string => `${m.group}|${m.side}|${m.type}`;

/** Tiers above the item level are kept, so the screen can say what they need. In data order. */
export function familiesOf(file: PoolFile, base: BaseRecord): Family[] {
  const out = new Map<string, Family>();
  const add = (from: From, m: { id: string; group: string; side: Side; type: string }, tier: Omit<Tier, "id">): void => {
    const key = familyKey(m);
    let f = out.get(key);
    if (!f) out.set(key, (f = { key, group: m.group, side: m.side, type: m.type, name: "", from, tiers: [] }));
    // What an essence or the bench gives counts as the tier it is worth, so a mod that rolls lists only its own.
    if (f.from === from) f.tiers.push({ id: m.id, ...tier, text: tier.text.replace(/\n/g, " and ") });
  };
  const pool = buildPool(file, base, 1000).pool.filter((m) => m.tier !== null);
  for (const essence of [false, true])
    for (const m of pool.filter((x) => x.essenceOnly === essence)) add(essence ? "essence" : "rolls", m, { tier: m.tier!, text: file.mods[m.index]!.text, level: essence ? 1 : m.level, weight: m.weight });
  const bench = benchOptions(file);
  // A lock steers a craft and is gone at the end, in part or in full, so it is not something to ask for.
  const locks = new Set(bench.flatMap((b) => (b.meta ? b.mod.groups : [])));
  for (const { mod } of bench) {
    const tier = craftedTier({ file, base }, mod);
    if (mod.groups.length === 1 && !locks.has(mod.groups[0]!) && tier !== null) add("bench", { id: mod.id, group: mod.groups[0]!, side: mod.side, type: mod.type }, { tier, text: mod.text, level: mod.required_level, weight: 0 });
  }
  for (const f of out.values()) {
    f.tiers.sort((a, b) => a.tier - b.tier);
    // One tier has one set of numbers, and a long line makes no sense without them.
    const only = f.tiers.length === 1 && f.from !== "rolls";
    const name = only ? f.tiers[0]!.text : shortText(f.tiers[0]!.text.replace(/ and /g, "\n")).replace(/^of /, "") || f.tiers[0]!.text;
    f.name = name.charAt(0).toUpperCase() + name.slice(1);
  }
  // Two families can read the same, such as flat and increased armour. Say which is which.
  const all = [...out.values()];
  const apart: ((f: Family) => string)[] = [
    (f) => (/^\S+% increased /.test(f.tiers[0]!.text) ? `Increased ${f.name}` : f.name),
    (f) => (f.from === "rolls" ? f.name : `${f.name}, ${f.from}`),
    (f) => `${f.name} (${f.side})`,
    (f) => f.tiers[0]!.text,
  ];
  for (const rename of apart) {
    const times = new Map<string, number>();
    for (const f of all) times.set(f.name, (times.get(f.name) ?? 0) + 1);
    for (const f of all) if (times.get(f.name)! > 1) f.name = rename(f);
  }
  return all;
}
