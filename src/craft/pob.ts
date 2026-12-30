// Reads a Path of Building code: the build's rare items, and which mods, at which tier, each line
// came from (BRIEF.md section 5). A line gives the value and not the mod, so the tier is the one whose
// range holds the value. Where a line could come from several mods, the likeliest by roll weight is
// taken, and the item says it was read that way.

import { craftedTier } from "../engine/craft.ts";
import { buildPool } from "../engine/pool.ts";
import type { BaseRecord, DataIndex, PoolFile } from "../engine/types.ts";
import type { Side } from "../parse/types.ts";
import type { Pick } from "./target.ts";

export class BuildError extends Error {}

export interface BuildLine {
  text: string;
  crafted: boolean;
  fractured: boolean;
}

export interface BuildItem {
  id: string;
  name: string;
  baseName: string;
  ilvl: number | null;
  /** Where the build wears it, or null. */
  slot: string | null;
  implicits: string[];
  lines: BuildLine[];
  corrupted: boolean;
  /** Mod ids, on an item made inside Path of Building. */
  modIds: string[];
}

const MAX_XML = 20_000_000;

/** The build's XML from the code Path of Building exports. */
export async function decodeBuild(code: string): Promise<string> {
  const wrong = "That is not a Path of Building code. In Path of Building choose Import/Export Build, then Generate, and copy the code.";
  const text = code.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (text.length < 40 || !/^[A-Za-z0-9+/]+=*$/.test(text)) throw new BuildError(wrong);
  let xml = "";
  try {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).pipeThrough(new TextDecoderStream()).getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      xml += part.value;
      if (xml.length > MAX_XML) break;
    }
  } catch {
    throw new BuildError(`${wrong} If you did, part of it is missing.`);
  }
  if (xml.length > MAX_XML) throw new BuildError("That build is too big to read.");
  if (!xml.includes("<PathOfBuilding")) throw new BuildError(wrong);
  return xml;
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string): string =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITY[name!] ?? all)));

const attribute = (tag: string, name: string): string | null => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

/** The slots of the item set the build has switched on. */
function slotsOf(xml: string): Map<string, string> {
  const on = /<Items\b[^>]*>/.exec(xml)?.[0];
  const active = on ? attribute(on, "activeItemSet") : null;
  const sets = [...xml.matchAll(/<ItemSet\b([^>]*)>([\s\S]*?)<\/ItemSet>/g)];
  const set = sets.find((m) => attribute(m[1]!, "id") === active) ?? sets[0];
  const out = new Map<string, string>();
  for (const m of (set?.[2] ?? xml).matchAll(/<Slot\b[^>]*>/g)) {
    const id = attribute(m[0], "itemId");
    if (id && id !== "0" && !out.has(id)) out.set(id, plain(attribute(m[0], "name") ?? ""));
  }
  return out;
}

const FOOTER = /^(Corrupted|Mirrored|Split|Synthesised Item|Fractured Item|(Shaper|Elder|Crusader|Hunter|Redeemer|Warlord|Searing Exarch|Eater of Worlds) Item)$/;

/**
 * Lines that 3.30 reworded, for builds saved before it. Found by setting the 3.29 data beside the 3.30
 * data, mod id by mod id.
 */
const REWORDED: readonly (readonly [RegExp, string])[] = [
  [/^\+?(.+?)% increased Rarity of Items found$/i, "+$1% to Item Rarity"],
  [/^\+?(.+?)% increased Rarity of Items Dropped by Slain Rare or Unique Enemies$/i, "+$1% to Item Rarity from Slain Rare or Unique Enemies"],
  [/Rare or Unique Enemy is Nearby$/i, "Rare or Unique Enemy is within 6 metres"],
  [/^(Prefix|Suffix)es Cannot Be Changed$/i, "$1 Modifiers Cannot Be Changed"],
];
const today = (line: string): string => REWORDED.reduce((l, [was, is]) => l.replace(was, is), line);

/** Every rare item in the build, worn ones first. */
export function rareItems(xml: string): BuildItem[] {
  const slots = slotsOf(xml);
  const out: BuildItem[] = [];
  for (const m of xml.matchAll(/<Item\b([^>]*)>([\s\S]*?)<\/Item>/g)) {
    const lines = plain(m[2]!.replace(/<[^>]*>/g, "")).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const at = lines.findIndex((l) => /^Rarity: RARE$/i.test(l));
    const implicitAt = lines.findIndex((l) => /^Implicits: \d+$/.test(l));
    if (at < 0 || implicitAt < 0) continue;
    const count = Number(lines[implicitAt]!.slice("Implicits: ".length));
    const bare = (l: string): string => valued(l).replace(/\{[^}]*\}/g, "").trim();
    const id = attribute(m[1]!, "id") ?? String(out.length);
    const level = lines.map((l) => /^Item Level: (\d+)$/.exec(l)?.[1]).find(Boolean);
    out.push({
      id,
      name: lines[at + 1] ?? "",
      baseName: (lines[at + 2] ?? "").replace(/^(Superior|Synthesised) /, ""),
      ilvl: level ? Number(level) : null,
      slot: slots.get(id) ?? null,
      implicits: lines.slice(implicitAt + 1, implicitAt + 1 + count).map(bare),
      lines: lines.slice(implicitAt + 1 + count).filter((l) => !FOOTER.test(l)).map((l) => ({ text: today(bare(l)), crafted: l.includes("{crafted}"), fractured: l.includes("{fractured}") })),
      corrupted: lines.includes("Corrupted"),
      modIds: lines.flatMap((l) => /^(?:Prefix|Suffix): (?:\{[^}]*\})?(\w+)$/.exec(l)?.[1] ?? []).filter((x) => x !== "None"),
    });
  }
  return out.sort((a, b) => Number(b.slot !== null) - Number(a.slot !== null));
}

/** Puts the value in for "{range:0.5}+(90-99) to maximum Life". */
function valued(line: string): string {
  const at = Number(/\{range:([\d.]+)\}/.exec(line)?.[1] ?? 0.5);
  return line.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a: string, b: string) => {
    const places = Math.max(...[a, b].map((x) => x.split(".")[1]?.length ?? 0));
    return (Number(a) + at * (Number(b) - Number(a))).toFixed(places);
  });
}

interface Shape {
  words: string;
  ranges: [number, number][];
}

const NUMBER = /\((-?[\d.]+)-(-?[\d.]+)\)|(-?\d+(?:\.\d+)?)/g;

function shapeOf(line: string): Shape {
  const ranges: [number, number][] = [];
  const words = line.replace(NUMBER, (_, a?: string, b?: string, n?: string) => {
    const [x, y] = n === undefined ? [Number(a), Number(b)] : [Number(n), Number(n)];
    ranges.push([Math.min(x!, y!), Math.max(x!, y!)]);
    return "#";
  });
  return { words: words.toLowerCase().replace(/\s+/g, " ").trim(), ranges };
}

/** The bases an item could be, by name, then by its implicit where several share the name. */
export function baseOf(item: { implicits: string[]; baseName: string }, file: PoolFile): BaseRecord | null {
  const named = file.bases.filter((b) => b.name === item.baseName && !/Royale/.test(b.id));
  if (named.length < 2) return named[0] ?? null;
  const has = new Set(item.implicits.map((l) => shapeOf(l).words));
  return named.find((b) => b.implicits.length > 0 && b.implicits.every((id) => (file.implicit_mods[id]?.text ?? "").split("\n").every((l) => has.has(shapeOf(l).words)))) ?? named[0]!;
}

/** The class of an item, or null when version 1 does not cover it. */
export const classOf = (item: BuildItem, index: DataIndex): string | null => index.bases.find((b) => b.name === item.baseName)?.item_class ?? null;

export interface ReadMod {
  /** The build's own lines. */
  text: string;
  side: Side;
  tier: number | null;
  /** What to ask the solver for, or null when nothing worked out here can put it on. */
  pick: Pick | null;
  why: string | null;
}

export interface ReadItem {
  mods: ReadMod[];
  /** Lines no mod in the data explains. */
  unread: string[];
  /** More than one set of mods gives these lines. The likeliest is shown. */
  unsure: boolean;
}

interface Candidate {
  id: string;
  side: Side;
  group: string;
  shapes: { line: number; ranges: [number, number][] }[];
  odds: number;
  tier: number | null;
  pick: Pick | null;
  why: string | null;
}

const LOOKS = 40_000;
/** What leaving a line unexplained costs, against a mod's log odds. */
const UNREAD = -60;

/** Which mods an item's lines came from. */
export function readMods(item: BuildItem, file: PoolFile, base: BaseRecord): ReadItem {
  const named = item.modIds.length > 0 ? readLines(item, file, base) : null;
  // A build saved before a patch can name mods whose ranges have moved since. Then the values decide.
  return named && named.unread.length === 0 ? named : readLines({ ...item, modIds: [] }, file, base);
}

function readLines(item: BuildItem, file: PoolFile, base: BaseRecord): ReadItem {
  const lines = item.lines.map((l) => ({ ...l, shape: shapeOf(l.text) }));
  const pool = buildPool(file, base, 1000).pool;
  const total = pool.reduce((a, m) => a + m.weight, 0);
  const ilvl = item.ilvl ?? 100;
  // Corrupting can leave a jewel with more mods than crafting can. Read them all; the solver says no.
  const slots = file.item_class === "AbyssJewel" && !item.corrupted ? 2 : 3;

  const candidates: Candidate[] = [];
  const add = (c: Omit<Candidate, "shapes">, text: string, may: (line: BuildLine) => boolean): void => {
    const shapes = text.split("\n").map((t) => {
      const s = shapeOf(t);
      return { line: lines.findIndex((l) => l.shape.words === s.words && l.shape.ranges.length === s.ranges.length && may(l)), ranges: s.ranges };
    });
    if (shapes.every((s) => s.line >= 0)) candidates.push({ ...c, shapes });
  };
  const wanted = new Set(item.modIds);
  const exact = item.modIds.length > 0 && item.modIds.every((id) => pool.some((m) => m.id === id));
  for (const m of pool) {
    if (m.level > ilvl && !m.essenceOnly) continue;
    if (exact && !wanted.has(m.id)) continue;
    const pick = m.tier === null ? null : { group: m.group, side: m.side, type: m.type, minTier: m.tier };
    add({ id: m.id, side: m.side, group: m.group, odds: Math.log(Math.max(m.weight, 1) / total), tier: m.tier, pick, why: null }, file.mods[m.index]!.text, (l) => !l.crafted);
  }
  for (const m of file.crafted_mods) {
    const tier = craftedTier({ file, base }, m);
    const pick = tier === null || m.groups.length > 1 ? null : { group: m.groups[0]!, side: m.side, type: m.type, minTier: tier };
    add({ id: m.id, side: m.side, group: m.groups[0]!, odds: 0, tier, pick, why: null }, m.text, (l) => l.crafted);
  }
  for (const m of file.unveiled_mods) add({ id: m.id, side: m.side, group: m.groups[0]!, odds: Math.log(0.5 / total), tier: null, pick: null, why: "Only unveiling gives this" }, m.text, (l) => !l.crafted);
  for (const m of file.influence_mods) add({ id: m.id, side: m.side, group: m.groups[0]!, odds: Math.log(0.5 / total), tier: null, pick: null, why: "Only an influenced base gives this" }, m.text, (l) => !l.crafted);

  // Every set of mods whose ranges add up to the lines, likeliest kept.
  const byLine = lines.map((_, i) => candidates.filter((c) => c.shapes.some((s) => s.line === i)).sort((a, b) => b.odds - a.odds));
  let best: { chosen: Candidate[]; skipped: number[]; score: number } | null = null;
  let second = -Infinity;
  let looks = 0;
  const state = (chosen: readonly Candidate[], i: number): "none" | "short" | "fits" | "over" => {
    const at = chosen.flatMap((c) => c.shapes.filter((s) => s.line === i));
    if (at.length === 0) return "none";
    const sums = lines[i]!.shape.ranges.map(([v], k) => [v, at.reduce((a, s) => a + s.ranges[k]![0], 0), at.reduce((a, s) => a + s.ranges[k]![1], 0)] as const);
    if (sums.every(([v, lo, hi]) => v >= lo - 1e-9 && v <= hi + 1e-9)) return "fits";
    return sums.some(([v, lo]) => v < lo - 1e-9) ? "over" : "short";
  };
  const search = (chosen: Candidate[], skipped: number[], score: number): void => {
    if (++looks > LOOKS || (best && score <= second)) return;
    let open = -1;
    for (let i = 0; i < lines.length; i++) {
      if (skipped.includes(i)) continue;
      const s = state(chosen, i);
      if (s === "over") return;
      if (s !== "fits" && open < 0) open = i;
    }
    if (open < 0) {
      // Two mods that share a line are met in both orders. That is one answer, not two.
      const same = best && best.chosen.length === chosen.length && best.chosen.every((c) => chosen.includes(c));
      if (same) return;
      if (!best || score > best.score) [second, best] = [best?.score ?? -Infinity, { chosen: [...chosen], skipped, score }];
      else second = Math.max(second, score);
      return;
    }
    for (const c of byLine[open]!) {
      if (chosen.some((x) => x.group === c.group) || chosen.filter((x) => x.side === c.side).length >= slots) continue;
      search([...chosen, c], skipped, score + c.odds);
    }
    if (state(chosen, open) === "none") search(chosen, [...skipped, open], score + UNREAD);
  };
  search([], [], 0);

  const found = best as { chosen: Candidate[]; skipped: number[]; score: number } | null;
  if (!found) return { mods: [], unread: lines.map((l) => l.text), unsure: false };
  const mods = found.chosen.map((c): ReadMod => ({ text: [...new Set(c.shapes.map((s) => lines[s.line]!.text))].join(" and "), side: c.side, tier: c.tier, pick: c.pick, why: c.why }));
  mods.sort((a, b) => Number(a.side === "suffix") - Number(b.side === "suffix"));
  return { mods, unread: found.skipped.map((i) => lines[i]!.text), unsure: second > found.score - Math.log(20) };
}
