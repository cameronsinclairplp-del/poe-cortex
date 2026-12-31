// Scarcity weights: how much it hurts to spend one of each ingredient (BRIEF.md section 7).
//
// Nothing has a price in solo self-found. The trade price is only a first guess at how rare a thing
// is; the stash planner moves the weights from there. They never appear on screen.

import { ORBS } from "../engine/currency.ts";
import { fossilsFor, RESONATORS } from "../engine/fossil.ts";
import type { BaseRecord, PoolFile } from "../engine/types.ts";
import type { PriceSnapshot } from "../prices/types.ts";
import { benchOptions } from "../engine/craft.ts";
import { currencyName } from "../engine/currency.ts";
import { SPARE_BASE } from "./model.ts";

export type Patience = "quick" | "normal" | "patient";

/** Added to every move, in the same measure as the weights. */
export const CLICK: Record<Patience, number> = { quick: 0.5, normal: 0.1, patient: 0.02 };

const middle = (list: number[]): number | undefined => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** A weight for every ingredient any move on this base can use. */
export function seedWeights(prices: PriceSnapshot, file: PoolFile, base: BaseRecord, ilvl: number): Record<string, number> {
  const out: Record<string, number> = {};
  const priceOf = (name: string): number | undefined => (prices.currency.items[name] ?? prices.essence.items[name] ?? prices.fossil.items[name] ?? prices.resonator.items[name])?.chaos;
  const names = new Set<string>(Object.values(ORBS));
  for (const o of benchOptions(file)) for (const id of Object.keys(o.cost)) names.add(currencyName(id));
  for (const f of fossilsFor(file)) names.add(f.name);
  for (const r of RESONATORS) names.add(r);
  for (const n of names) out[n] = priceOf(n) ?? 1;

  // Essences nobody trades take the middle price of their own tier.
  const byLevel = new Map<number, number[]>();
  for (const e of file.essences) {
    const p = priceOf(e.name);
    if (p !== undefined) byLevel.set(e.level, [...(byLevel.get(e.level) ?? []), p]);
  }
  for (const e of file.essences) {
    let p = priceOf(e.name);
    for (let level = e.level; p === undefined && level <= 8; level++) p = middle([...(byLevel.get(level) ?? [])]);
    out[e.name] = p ?? 1;
  }

  // The nearest item level that people list plenty of. A single odd listing says nothing.
  const lines = prices.base_types.lines.filter((l) => l.name === base.name && l.variant === null && l.count >= 5);
  lines.sort((a, b) => Math.abs(a.level_required - ilvl) - Math.abs(b.level_required - ilvl) || a.chaos - b.chaos);
  out[SPARE_BASE] = lines[0]?.chaos ?? 1;
  return out;
}
