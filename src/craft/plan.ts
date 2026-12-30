// The item in hand and the target, turned into what the solver is asked and what the screen shows.

import { slotsPerSide, type Held, type HeldMod } from "../engine/craft.ts";
import type { BaseRecord, DataIndex, OtherModsFile, PoolFile } from "../engine/types.ts";
import { ParseError } from "../parse/errors.ts";
import { detectItemClass, parseItem } from "../parse/itemText.ts";
import type { PriceSnapshot } from "../prices/types.ts";
import { solveOptions, type Profile } from "../profile/profile.ts";
import { CannotPlanError, heldFromItem } from "../solver/fromItem.ts";
import type { SolveRequest } from "../solver/solve.ts";
import { seedWeights } from "../solver/weights.ts";
import type { ItemView, ModView, Slot, TargetView } from "../ui/views.ts";
import { familyKey, type Family } from "./families.ts";
import { meets, toTarget, type Must, type Pick } from "./target.ts";

/** What is being crafted: an item that was pasted, or a fresh base. */
export interface Subject {
  file: PoolFile;
  base: BaseRecord;
  ilvl: number;
  /** null: a fresh base. `texts` are the mods as pasted, in the order of `held.mods`. */
  pasted: { name: string; held: Held; texts: string[]; warnings: string[] } | null;
}

export interface Files {
  index(): Promise<DataIndex>;
  pool(itemClass: string): Promise<PoolFile>;
  other(): Promise<OtherModsFile>;
}

/** Why a paste could not be used, in words for the page. The line that failed is always named. */
export class PasteError extends Error {}

const HOW = "Hover the item in game, press Ctrl+Alt+C, then paste";

function explain(e: ParseError): string {
  const at = e.line === null ? "" : ` Line ${e.line} reads "${e.lineText}".`;
  switch (e.code) {
    case "empty":
      return `Nothing was pasted. ${HOW}.`;
    case "no-item-class":
      return `That is not an item copied from the game. ${HOW}.${at}`;
    case "bad-header":
    case "malformed":
      return `This item could not be read. ${HOW}: Ctrl+C alone leaves out the mod names.${at}`;
    case "unidentified":
      return `This item is not identified. Identify it, then copy it again.${at}`;
    case "unsupported-class":
      return `Cortex does not cover this kind of item yet.${at}`;
    default:
      return `This item could not be read: ${e.message.replace(/ \(line \d+: .*\)$/s, "")}.${at}`;
  }
}

export async function subjectFromPaste(text: string, files: Files): Promise<Subject> {
  try {
    const index = await files.index();
    const { itemClass } = detectItemClass(text, index);
    const [file, otherMods] = await Promise.all([files.pool(itemClass), files.other()]);
    const item = parseItem(text, { index, classFile: file, otherMods });
    const base = file.bases.find((b) => b.id === item.base.id)!;
    const held = heldFromItem(item, file, base, otherMods);
    return { file, base, ilvl: item.ilvl, pasted: { name: item.name ?? item.base.name, held, texts: item.mods.map((m) => m.lines.join(" and ")), warnings: item.warnings } };
  } catch (e) {
    if (e instanceof ParseError) throw new PasteError(explain(e));
    if (e instanceof CannotPlanError) throw new PasteError(e.message);
    throw e;
  }
}

const nameOf = (p: Pick, families: ReadonlyMap<string, Family>): string => families.get(familyKey(p))?.name ?? p.group;

/** Must-haves the item already has. */
const isMet = (m: Must, mods: readonly HeldMod[]): boolean => m.options.filter((o) => mods.some((x) => meets(o, x))).length >= m.need;

const RARITY = ["Normal", "Magic", "Rare"] as const;

export function itemView({ base, file, ilvl, pasted }: Subject, musts: readonly Must[]): ItemView {
  const mods = pasted?.held.mods ?? [];
  const locked = { prefix: mods.some((m) => m.meta === "prefixes-locked"), suffix: mods.some((m) => m.meta === "suffixes-locked") };
  const picks = musts.flatMap((m) => m.options);
  const standing = (m: HeldMod): ModView["standing"] => (picks.some((p) => meets(p, m)) ? "wanted" : picks.length === 0 || m.meta ? "plain" : "junk");
  const slots = (side: "prefix" | "suffix"): Slot[] => {
    const on = mods.filter((m) => m.side === side);
    const room = slotsPerSide(file.item_class, 2);
    const used = on.map((m): Slot => (standing(m) === "wanted" ? "wanted" : locked[side] || m.meta ? "locked" : "junk"));
    return [...used, ...Array.from({ length: Math.max(0, room - on.length) }, (): Slot => "open")];
  };
  return {
    name: pasted?.name ?? `Fresh ${base.name}`,
    base: base.name,
    ilvl,
    rarity: RARITY[pasted?.held.rarity ?? 0]!,
    prefixes: slots("prefix"),
    suffixes: slots("suffix"),
    mods: mods.map((m, i): ModView => ({
      side: m.side, text: pasted!.texts[i]!, tier: m.crafted ? null : m.tier, standing: standing(m),
      flags: [...(m.crafted ? (["crafted"] as const) : []), ...(m.fractured ? (["fractured"] as const) : []), ...(locked[m.side] && !m.meta ? (["locked"] as const) : [])],
    })).sort((a, b) => Number(a.side === "suffix") - Number(b.side === "suffix")),
  };
}

export function targetViews(musts: readonly Must[], families: readonly Family[], subject: Subject | null): TargetView[] {
  const known = new Map(families.map((f) => [f.key, f]));
  return musts.map((m) => {
    const same = new Set(m.options.map((o) => o.minTier)).size === 1;
    // The level the pick needs: enough of its mods at the tier asked for.
    const level = m.options.map((o) => Math.min(...(known.get(familyKey(o))?.tiers ?? []).filter((t) => t.tier <= o.minTier).map((t) => t.level))).sort((a, b) => a - b)[m.need - 1]!;
    return {
      id: m.options[0]!.group,
      mods: m.options.map((o) => nameOf(o, known) + (same ? "" : ` T${o.minTier}`)),
      need: m.need,
      minTier: same ? m.options[0]!.minTier : null,
      met: isMet(m, subject?.pasted?.held.mods ?? []),
      ...(subject && level > subject.ilvl && level < Infinity ? { overCap: `Needs item level ${level}` } : {}),
    };
  });
}

/** One seed for every solve, so the same item and stash always give the same answer. */
const SEED = 7;

export function requestFor(subject: Subject, musts: readonly Must[], profile: Profile, prices: PriceSnapshot): SolveRequest | null {
  if (musts.length === 0) return null;
  const { file, base, ilvl, pasted } = subject;
  return { file, baseId: base.id, ilvl, target: toTarget(musts), weights: seedWeights(prices, file, base, ilvl), seed: SEED, ...solveOptions(profile, base.id), ...(pasted ? { start: pasted.held } : {}) };
}
