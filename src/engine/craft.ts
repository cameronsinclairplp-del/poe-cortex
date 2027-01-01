// Every version 1 move, done to a real item one random draw at a time. The solver never calls this:
// it works from the odds tables in src/solver. This is the thing those tables are checked against,
// and it follows the same draw rules as roll.ts, which matches Craft of Exile.
//
// Where each rule comes from is in docs/moves-3.30.md. Every function returns a new item and throws
// when the game would refuse the click.

import { fossilPool } from "./fossil.ts";
import { ABYSS_JEWEL, buildPool } from "./pool.ts";
import type { Rng } from "./rng.ts";
import {
  AFFIX_COUNT_WEIGHTS, JEWEL_AFFIX_COUNT_WEIGHTS, RARE_JEWEL_SLOTS_PER_SIDE, RARE_SLOTS_PER_SIDE, pickAffixCount,
} from "./roll.ts";
import type { BaseRecord, BenchRecord, CraftedModRecord, EssenceRecord, FossilRecord, PoolFile, PoolInfo, PoolMod } from "./types.ts";

export type Meta = "prefixes-locked" | "suffixes-locked" | "no-attack" | "no-caster" | "multimod";

export interface HeldMod {
  id: string;
  side: "prefix" | "suffix";
  /** Every group it belongs to. No two mods on an item share one. */
  groups: readonly string[];
  type: string;
  /** The game's tier, or for a crafted or essence mod the tier its value reaches. null when unknown. */
  tier: number | null;
  crafted: boolean;
  fractured: boolean;
  meta: Meta | null;
}

export interface Held {
  /** 0 normal, 1 magic, 2 rare. */
  rarity: 0 | 1 | 2;
  mods: HeldMod[];
}

export interface Workbench {
  file: PoolFile;
  base: BaseRecord;
  ilvl: number;
  pool: PoolInfo;
}

export interface BenchOption {
  mod: CraftedModRecord;
  meta: Meta | null;
  /** Currency base id to count. */
  cost: Record<string, number>;
}

/** Craft of Exile gives a magic item one mod or two with equal chance (test/parity/scenarios-3.30.json). */
export const MAGIC_COUNT_WEIGHTS: ReadonlyArray<readonly [count: number, weight: number]> = [
  [1, 1],
  [2, 1],
];

export const bareItem = (): Held => ({ rarity: 0, mods: [] });

export function slotsPerSide(itemClass: string, rarity: 0 | 1 | 2): number {
  if (rarity === 0) return 0;
  if (rarity === 1) return 1;
  return itemClass === ABYSS_JEWEL ? RARE_JEWEL_SLOTS_PER_SIDE : RARE_SLOTS_PER_SIDE;
}

export const META_BY_STAT: Record<string, Meta> = {
  item_generation_cannot_change_prefixes: "prefixes-locked",
  item_generation_cannot_change_suffixes: "suffixes-locked",
  item_generation_cannot_roll_attack_affixes: "no-attack",
  item_generation_cannot_roll_caster_affixes: "no-caster",
  item_generation_can_have_multiple_crafted_mods: "multimod",
};

/** Bench mods that steer the bench or the roll but that no version 1 move uses yet (one and two mod locks). */
export const isPartialLock = (mod: CraftedModRecord): boolean => mod.stats.some((s) => /cannot_change_x_/.test(s.id));

// ---------------------------------------------------------------------------
// Tiers for mods the ladder does not rank
// ---------------------------------------------------------------------------

const ladders = new WeakMap<BaseRecord, PoolMod[]>();

/** Every mod that can roll on the base at any item level. */
function ladderOf(wb: Pick<Workbench, "file" | "base">): PoolMod[] {
  let all = ladders.get(wb.base);
  if (!all) ladders.set(wb.base, (all = buildPool(wb.file, wb.base, 1000).pool.filter((m) => !m.essenceOnly)));
  return all;
}

/** The tier a crafted mod's best value reaches: the same rule pool.ts uses for essence mods. */ // VERIFY 3
export function craftedTier(wb: Pick<Workbench, "file" | "base">, mod: CraftedModRecord): number | null {
  const max = mod.stats[0]?.max;
  if (max === undefined) return null;
  const like = ladderOf(wb).filter((m) => m.group === mod.groups[0] && m.side === mod.side && m.type === mod.type);
  if (like.length > 0) return 1 + like.filter((m) => m.statMax !== null && m.statMax > max).length;
  // Nothing like it rolls, so it is ranked among the crafts of its own kind.
  const kin = wb.file.crafted_mods.filter((m) => m.groups[0] === mod.groups[0] && m.side === mod.side && m.type === mod.type);
  return 1 + kin.filter((m) => m.required_level > mod.required_level).length;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const fromPool = (m: PoolMod): HeldMod => ({
  id: m.id, side: m.side, groups: [m.group], type: m.type, tier: m.tier, crafted: false, fractured: false, meta: null,
});

const onSide = (item: Held, side: "prefix" | "suffix") => item.mods.reduce((n, m) => n + (m.side === side ? 1 : 0), 0);
const hasMeta = (item: Held, meta: Meta) => item.mods.some((m) => m.meta === meta);

const refuse = (why: string): never => {
  throw new Error(why);
};

/** One weighted draw from what can still land. Pool order, as roll.ts. null when nothing can. */
function draw(wb: Workbench, item: Held, rng: Rng, slots: number, maxLevel = Infinity): HeldMod | null {
  const openP = onSide(item, "prefix") < slots;
  const openS = onSide(item, "suffix") < slots;
  const noAttack = hasMeta(item, "no-attack");
  const noCaster = hasMeta(item, "no-caster");
  const used = new Set(item.mods.flatMap((m) => m.groups));
  const can: PoolMod[] = [];
  let total = 0;
  for (const m of wb.pool.pool) {
    if (m.essenceOnly || m.level > maxLevel || used.has(m.group)) continue;
    if (m.side === "prefix" ? !openP : !openS) continue;
    if (noAttack || noCaster) {
      const tags = wb.file.mods[m.index]!.implicit_tags;
      if ((noAttack && tags.includes("attack")) || (noCaster && tags.includes("caster"))) continue;
    }
    can.push(m);
    total += m.weight;
  }
  if (can.length === 0) return null;
  let r = rng() * total;
  for (const m of can) if ((r -= m.weight) < 0) return fromPool(m);
  return fromPool(can.at(-1)!);
}

/** What a reroll leaves in place: fractured mods, and a side under a full lock. */
function kept(item: Held): HeldMod[] {
  const p = hasMeta(item, "prefixes-locked");
  const s = hasMeta(item, "suffixes-locked");
  return item.mods.filter((m) => m.fractured || (m.side === "prefix" ? p : s));
}

/** Kept and forced mods count towards the number rolled. Forced is confirmed; kept is not. */ // VERIFY 21
function reroll(wb: Workbench, keep: HeldMod[], rarity: 1 | 2, rng: Rng, maxLevel?: number): Held {
  const jewel = wb.base.item_class === ABYSS_JEWEL;
  const n = pickAffixCount(rng, rarity === 1 ? MAGIC_COUNT_WEIGHTS : jewel ? JEWEL_AFFIX_COUNT_WEIGHTS : AFFIX_COUNT_WEIGHTS);
  const item: Held = { rarity, mods: [...keep] };
  const slots = slotsPerSide(wb.base.item_class, rarity);
  while (item.mods.length < n) {
    const m = draw(wb, item, rng, slots, maxLevel);
    if (!m) break;
    item.mods.push(m);
  }
  return item;
}

// ---------------------------------------------------------------------------
// Orbs and essences
// ---------------------------------------------------------------------------

export function transmute(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 0) refuse("needs a normal item");
  return reroll(wb, [], 1, rng);
}

export function alteration(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 1) refuse("needs a magic item");
  return reroll(wb, kept(item), 1, rng);
}

export function alchemy(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 0) refuse("needs a normal item");
  return reroll(wb, [], 2, rng);
}

export function chaos(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 2) refuse("needs a rare item");
  return reroll(wb, kept(item), 2, rng);
}

/** Below Screaming an essence only works on a normal item. The item text says so. */
export const essenceNeedsNormal = (e: EssenceRecord): boolean => e.level >= 1 && e.level <= 4;

/** The mod an essence forces, even one this base or item level cannot roll. */              // VERIFY 5
function forcedMod(wb: Workbench, id: string): HeldMod {
  const known = wb.pool.pool.find((m) => m.id === id) ?? buildPool(wb.file, wb.base, 1000).pool.find((m) => m.id === id);
  if (known) return fromPool(known);
  const m = wb.file.mods.find((x) => x.id === id) ?? refuse(`${id} is not in the data`);
  return { id, side: m.side, groups: m.groups, type: m.type, tier: null, crafted: false, fractured: false, meta: null };
}

export function essence(wb: Workbench, item: Held, e: EssenceRecord, rng: Rng): Held {
  if (essenceNeedsNormal(e) ? item.rarity !== 0 : item.rarity === 1) refuse(essenceNeedsNormal(e) ? "needs a normal item" : "needs a normal or rare item");
  if (item.mods.some((m) => m.meta)) refuse("an essence cannot be used on an item with a steering bench mod");
  const forced = forcedMod(wb, e.mod_id);
  const keep = kept(item);
  if (keep.some((m) => m.groups.some((g) => forced.groups.includes(g)))) refuse("a mod of that group is already on it");
  if (keep.filter((m) => m.side === forced.side).length >= slotsPerSide(wb.base.item_class, 2)) refuse(`no room for a ${forced.side}`);
  return reroll(wb, [...keep, forced], 2, rng, e.item_level_restriction ?? undefined);
}

/**
 * A Chaotic Resonator full of fossils. The game lets one be used under a steering bench mod, which it
 * then ignores, so here that is refused: it would only waste the bench mod.
 */
export function fossil(wb: Workbench, item: Held, fossils: readonly FossilRecord[], rng: Rng): Held {
  if (item.rarity !== 2) refuse("needs a rare item");
  if (item.mods.some((m) => m.meta)) refuse("a resonator ignores a steering bench mod");
  return reroll({ ...wb, pool: fossilPool(wb.pool, wb.file, fossils) }, kept(item), 2, rng);
}

function addOne(wb: Workbench, item: Held, rarity: 1 | 2, rng: Rng): Held {
  const m = draw(wb, item, rng, slotsPerSide(wb.base.item_class, rarity));
  return m ? { rarity, mods: [...item.mods, m] } : refuse("no room for another mod");
}

export function augment(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 1) refuse("needs a magic item");
  return addOne(wb, item, 1, rng);
}

export function regal(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 1) refuse("needs a magic item");
  return addOne(wb, item, 2, rng);
}

export function exalt(wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity !== 2) refuse("needs a rare item");
  return addOne(wb, item, 2, rng);
}

export function annul(_wb: Workbench, item: Held, rng: Rng): Held {
  if (item.rarity === 0) refuse("needs a magic or rare item");
  const safe = new Set(kept(item));
  const can = item.mods.filter((m) => !safe.has(m));
  if (can.length === 0) refuse("nothing on it can be removed");
  const gone = can[Math.floor(rng() * can.length)]!;
  return { rarity: item.rarity, mods: item.mods.filter((m) => m !== gone) };
}

export function scour(_wb: Workbench, item: Held): Held {
  if (item.rarity === 0) refuse("needs a magic or rare item");
  const mods = kept(item);
  return { rarity: mods.length === 0 ? 0 : item.rarity, mods };
}

// ---------------------------------------------------------------------------
// The bench
// ---------------------------------------------------------------------------

function toOption(file: PoolFile, b: BenchRecord): BenchOption | null {
  const mod = file.crafted_mods.find((m) => m.id === b.actions.add_explicit_mod);
  if (!mod) return null;
  const meta = mod.stats.map((s) => META_BY_STAT[s.id]).find((m) => m !== undefined) ?? null;
  return { mod, meta, cost: b.cost };
}

/** Every bench mod this item class can take, in bench order. */
export const benchOptions = (file: PoolFile): BenchOption[] =>
  file.bench.filter((b) => b.actions.add_explicit_mod !== null).flatMap((b) => toOption(file, b) ?? []);

export function benchOption(wb: Workbench, modId: string): BenchOption {
  return benchOptions(wb.file).find((o) => o.mod.id === modId) ?? refuse(`no bench option adds ${modId}`);
}

export function craft(wb: Workbench, item: Held, option: BenchOption): Held {
  const { mod, meta } = option;
  // No source found for what a bench craft does to a magic item. The solver leaves it out
  // unless it is switched on.                                                              // VERIFY 24
  if (item.rarity === 0) refuse("needs a magic or rare item");
  if (mod.required_level > wb.ilvl) refuse("item level too low");
  const crafted = item.mods.filter((m) => m.crafted).length;
  if (crafted >= (hasMeta(item, "multimod") ? 3 : 1)) refuse("no crafted mod slot left");
  if (item.mods.some((m) => m.groups.some((g) => mod.groups.includes(g)))) refuse("a mod of that group is already on it");
  if (onSide(item, mod.side) >= slotsPerSide(wb.base.item_class, item.rarity)) refuse(`no room for a ${mod.side}`);
  const held: HeldMod = {
    id: mod.id, side: mod.side, groups: mod.groups, type: mod.type, tier: craftedTier(wb, mod), crafted: true, fractured: false, meta,
  };
  return { rarity: item.rarity, mods: [...item.mods, held] };
}

export function removeCrafted(_wb: Workbench, item: Held): Held {
  if (!item.mods.some((m) => m.crafted)) refuse("nothing crafted on it");
  return { rarity: item.rarity, mods: item.mods.filter((m) => !m.crafted) };
}
