// What Cameron has and does: counts, bench crafts not unlocked yet, methods and currency to leave
// alone, and any unconfirmed move switched on. Kept in the browser only (BRIEF.md section 13).

import { BENCH_PLACES, placesOf, TOP_TIER } from "../sourcing/sourcing.ts";
import { SPARE_BASE } from "../solver/model.ts";
import type { SolveRequest } from "../solver/solve.ts";
import { UNCONFIRMED, type UnconfirmedId } from "../solver/unconfirmed.ts";
import type { Patience } from "../solver/weights.ts";
import { BUILDERS, type BuilderId } from "../stream/events.ts";

export interface Profile {
  version: 1;
  /** How many of each ingredient there are to spend. One left out has not been entered. */
  counts: Record<string, number>;
  /** Spare bases, by base id, because one base is no use for another. */
  bases: Record<string, number>;
  /** Ingredients never to use. */
  off: string[];
  methodsOff: BuilderId[];
  /** Places not reached yet, so the bench crafts they unlock are left out. */
  benchLocked: string[];
  /** Bench crafts not unlocked yet, by mod id, where no source says which place unlocks them. */
  craftsLocked: string[];
  /** Unconfirmed moves switched on. */
  allow: UnconfirmedId[];
  patience: Patience;
  /** Highest map tier run so far. A fresh base starts at its level. */
  mapTier: number;
  /** Show the settled plan at once, without the replay. */
  skipReplay: boolean;
}

/** Where Cameron was on 31/12/2026: level 84, in tier 6 maps. */
const FIRST_TIER = 6;

export const emptyProfile = (): Profile => ({
  version: 1, counts: {}, bases: {}, off: [], methodsOff: [], benchLocked: [], craftsLocked: [], allow: [], patience: "normal", mapTier: FIRST_TIER, skipReplay: false,
});

const KEY = "cortex-profile";
const PATIENCE: readonly Patience[] = ["quick", "normal", "patient"];
const MAX_COUNT = 1_000_000;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
const counts = (x: unknown): Record<string, number> =>
  isRecord(x) ? Object.fromEntries(Object.entries(x).filter((e): e is [string, number] => isCount(e[1])).map(([name, n]) => [name, Math.min(n, MAX_COUNT)])) : {};
const texts = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === "string"))] : []);
const known = <T extends string>(x: unknown, all: readonly T[]): T[] => texts(x).filter((v): v is T => (all as readonly string[]).includes(v));

/** Reads a saved or imported profile. Anything it does not know is dropped, never guessed at. */
export function readProfile(text: string): { profile: Profile } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: "That is not a Cortex profile. Choose a file that Cortex exported." };
  }
  if (!isRecord(raw) || typeof raw.version !== "number" || raw.version < 1 || !("counts" in raw)) return { error: "That is not a Cortex profile. Choose a file that Cortex exported." };
  if (raw.version !== 1) return { error: "That profile was made by a newer Cortex. Reload the page, then import it again." };
  return {
    profile: {
      version: 1,
      counts: counts(raw.counts),
      bases: counts(raw.bases),
      off: texts(raw.off),
      methodsOff: known(raw.methodsOff, BUILDERS),
      benchLocked: known(raw.benchLocked, BENCH_PLACES),
      craftsLocked: texts(raw.craftsLocked),
      allow: known(raw.allow, UNCONFIRMED.flatMap((u) => u.id ?? [])),
      patience: known([raw.patience], PATIENCE)[0] ?? "normal",
      mapTier: isCount(raw.mapTier) && raw.mapTier >= 1 && raw.mapTier <= TOP_TIER ? raw.mapTier : FIRST_TIER,
      skipReplay: raw.skipReplay === true,
    },
  };
}

export const writeProfile = (p: Profile): string => JSON.stringify(p, null, 2);

type Store = Pick<Storage, "getItem" | "setItem">;

/** The saved profile, or an empty one. A browser that blocks storage still gets a working page. */
export function loadProfile(store: Store): Profile {
  try {
    const text = store.getItem(KEY);
    const read = text === null ? null : readProfile(text);
    return read && "profile" in read ? read.profile : emptyProfile();
  } catch {
    return emptyProfile();
  }
}

/** Whether it was kept. */
export function saveProfile(store: Store, p: Profile): boolean {
  try {
    store.setItem(KEY, writeProfile(p));
    return true;
  } catch {
    return false;
  }
}

/** The parts of a solve the profile decides. */
export function solveOptions(p: Profile, baseId: string): Pick<SolveRequest, "stash" | "off" | "methodsOff" | "benchLocked" | "allow" | "patience"> {
  const bases = p.bases[baseId];
  return {
    stash: { ...p.counts, ...(bases === undefined ? {} : { [SPARE_BASE]: bases }) },
    off: p.off, methodsOff: p.methodsOff, allow: p.allow, patience: p.patience,
    benchLocked: [...p.benchLocked.flatMap(placesOf), ...p.craftsLocked],
  };
}
