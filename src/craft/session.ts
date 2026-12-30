// What was on the screen, kept in the browser so a reload carries on from it.

import type { Must, Pick } from "./target.ts";

export type ItemFrom = { paste: string } | { baseId: string; itemClass: string; ilvl: number };

export interface Session {
  item: ItemFrom | null;
  musts: Must[];
}

const KEY = "cortex-craft";

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isWhole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1;

function readItem(x: unknown): ItemFrom | null {
  if (!isRecord(x)) return null;
  if (typeof x.paste === "string") return { paste: x.paste };
  if (typeof x.baseId === "string" && typeof x.itemClass === "string" && isWhole(x.ilvl) && x.ilvl <= 100) return { baseId: x.baseId, itemClass: x.itemClass, ilvl: x.ilvl };
  return null;
}

function readMust(x: unknown): Must[] {
  if (!isRecord(x) || !Array.isArray(x.options) || !isWhole(x.need)) return [];
  const options = x.options.flatMap((o: unknown): Pick[] =>
    isRecord(o) && typeof o.group === "string" && typeof o.type === "string" && (o.side === "prefix" || o.side === "suffix") && isWhole(o.minTier) ? [{ group: o.group, type: o.type, side: o.side, minTier: o.minTier }] : []);
  return options.length > 0 ? [{ options, need: Math.min(x.need, options.length) }] : [];
}

/** Anything it does not know is dropped. A mod this base cannot hold is dropped later, by `carryOver`. */
export function readSession(text: string | null): Session {
  try {
    const raw: unknown = JSON.parse(text ?? "null");
    return isRecord(raw) ? { item: readItem(raw.item), musts: Array.isArray(raw.musts) ? raw.musts.slice(0, 4).flatMap(readMust) : [] } : { item: null, musts: [] };
  } catch {
    return { item: null, musts: [] };
  }
}

export function loadSession(store: { getItem(key: string): string | null }): Session {
  try {
    return readSession(store.getItem(KEY));
  } catch {
    return { item: null, musts: [] };
  }
}

/** A browser that blocks storage still gets a working page. */
export function saveSession(store: { setItem(key: string, value: string): void }, s: Session): void {
  try {
    store.setItem(KEY, JSON.stringify(s));
  } catch {
    // Nothing to do: the page works, it only forgets.
  }
}
