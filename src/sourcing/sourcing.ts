// Where to get each ingredient (BRIEF.md section 10). Two kinds, kept apart: what the game data
// says, worked out here, and what was written by hand from a cited page in data/sourcing.json.
// Nothing is filled in from memory. An ingredient with no source says so.

import book from "../../data/sourcing.json" with { type: "json" };
import type { BaseRecord, EssenceRecord, PoolFile } from "../engine/types.ts";
import type { Need } from "../stream/events.ts";

export type Source = NonNullable<Need["source"]>;

interface Entry {
  ways: string[];
  cite: string;
  checked: string;
}
const currency: Record<string, Entry> = book.currency;
const essence: Record<"any" | "shrieking" | "deafening" | "corruption", Entry> = book.essence;

/** Essence tiers in the game data. */
const SHRIEKING = 6;
const DEAFENING = 7;
const CORRUPTION = 8;

const family = (name: string): string => name.slice(name.indexOf("Essence of"));
/** Names with no source: ingredients, and whole essence families. */
export const MISSING: readonly string[] = book.missing;
const isMissing = (name: string): boolean => MISSING.includes(name) || MISSING.includes(family(name));

const source = (ways: readonly string[], e: Omit<Entry, "ways">): Source => ({ text: ways.join(". "), cite: e.cite, checked: e.checked || null });

const { fossils, resonators } = book.delve;

/** Fossils and resonators, from Delve. A fossil's price is on a page of its own. */
function delveSource(name: string): Source | null {
  if (Object.hasOwn(fossils.ways, name)) return { ...source((fossils.ways as Record<string, string[]>)[name]!, fossils), also: fossils.also };
  return Object.hasOwn(resonators.ways, name) ? source((resonators.ways as Record<string, string[]>)[name]!, resonators) : null;
}

/** Where the Sulphite that Delving runs on comes from. */
export const SULPHITE: Source = source(book.delve.sulphite.ways, book.delve.sulphite);

/** The highest map tier there is a level for. */
export const TOP_TIER = book.maps.levels.length;
export const mapLevel = (tier: number): number => book.maps.levels[Math.max(1, Math.min(TOP_TIER, tier)) - 1]!;
/** The lowest map tier of at least this area level. null: below maps, or above all of them. */
export function mapTierFor(level: number): number | null {
  const at = level < mapLevel(1) ? -1 : book.maps.levels.findIndex((l) => l >= level);
  return at < 0 ? null : at + 1;
}
/** An area level in words, with the maps that have it. */
const areas = (level: number): string => {
  const tier = mapTierFor(level);
  return `Look in areas of level ${level} and up${tier === null ? "" : `, which is tier ${tier} maps and up`}`;
};

/** Where an essence comes from: its cited ways, with the levels and tiers read from the game data. */
function essenceSource(e: EssenceRecord, all: readonly EssenceRecord[]): Source {
  if (e.level === CORRUPTION) return source(essence.corruption.ways, essence.corruption);
  const lower = all.find((x) => family(x.name) === family(e.name) && x.level === e.level - 1);
  const upgrade = lower ? [`Three ${lower.name} make one at a vendor`] : [];
  if (e.level === DEAFENING) return source(upgrade.length > 0 ? upgrade : essence.deafening.ways, essence.deafening);
  if (e.level === SHRIEKING) return source([...upgrade, "Or corrupt the tier below with a Remnant of Corruption"], essence.shrieking);
  const found = `${essence.any.ways[0]!}, from area level ${Math.max(1, e.spawn_level_min)}`;
  return source([found, ...upgrade], essence.any);
}

/** Where to get one ingredient, or null when no source has been found. */
export function sourceOf(ingredient: string, file: PoolFile): Source | null {
  if (isMissing(ingredient)) return null;
  const c = Object.hasOwn(currency, ingredient) ? currency[ingredient] : undefined;
  if (c) return source(c.ways, c);
  const delve = delveSource(ingredient);
  if (delve) return delve;
  const e = file.essences.find((x) => x.name === ingredient);
  return e ? essenceSource(e, file.essences) : null;
}

/** Where an ordinary base comes from. All of it is game data, so there is no page to cite. */
export function baseSource(base: BaseRecord, lowestIlvl: number): Source {
  // A drop level says nothing about a base that only one part of the game gives.
  if (base.tags.some((t) => book.missingBases.includes(t))) return { text: `Where ${base.name} drops is not known here yet. This target needs item level ${lowestIlvl}`, cite: null, checked: null };
  const level = Math.max(base.drop_level, lowestIlvl);
  const text = lowestIlvl > base.drop_level
    ? `${base.name} drops from level ${base.drop_level}, but this target needs item level ${lowestIlvl}. ${areas(level)}`
    : `${base.name} drops from level ${base.drop_level}. ${areas(level)}`;
  return { text, cite: null, checked: null };
}

/** Places that unlock bench crafts, and what each unlocks. */
export const BENCH_PLACES: readonly string[] = Object.keys(book.bench.unlocks);
export const placesOf = (place: string): readonly string[] => (Object.hasOwn(book.bench.unlocks, place) ? (book.bench.unlocks as Record<string, string[]>)[place]! : []);

const placeOf = new Map(Object.entries(book.bench.unlocks).flatMap(([place, ids]) => ids.map((id) => [id, place] as const)));

/** Where a bench craft unlocks, or null when no source has been found. `place` is null for one there from the start. */
export function unlockOf(modId: string): (Source & { place: string | null }) | null {
  const place = placeOf.get(modId);
  if (!place) return null;
  return { place: place === "Default" ? null : place, text: place === "Default" ? "On the bench from the start" : `Unlocks in ${place}`, cite: book.bench.cite, checked: book.bench.checked || null };
}
