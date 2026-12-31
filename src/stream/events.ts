// The one typed stream the solver reports through (BRIEF.md section 8). The crew panel, the swarm,
// the tape and the answer read only this. If it is not in the stream, it is not on the screen.
//
// `t` is real milliseconds since the solve began. Playback may stretch it; the number itself never
// changes. Big lists are typed arrays so a worker can hand them over without copying.

export type BuilderId = "essence" | "fossil" | "chaos" | "magic" | "exalt" | "bench";
export type RoleId = "boss" | BuilderId | "simulators" | "critic" | "reviewer" | "quartermaster";

export const BUILDERS: readonly BuilderId[] = ["essence", "fossil", "chaos", "magic", "exalt", "bench"];
export const ROLES: readonly RoleId[] = ["boss", ...BUILDERS, "simulators", "critic", "reviewer", "quartermaster"];

// ---------------------------------------------------------------------------
// An item state, packed into one number so 150,000 of them are one array
// ---------------------------------------------------------------------------

export type RarityCode = 0 | 1 | 2;
/** 0 none, 1 prefixes locked, 2 suffixes locked, 3 both. */
export type LockCode = 0 | 1 | 2 | 3;

export interface ItemState {
  /** Wanted mods not on the item yet. 0 is finished. */
  missing: number;
  junkPrefixes: number;
  junkSuffixes: number;
  /** 0 normal, 1 magic, 2 rare. */
  rarity: RarityCode;
  lock: LockCode;
}

export function packState(s: ItemState): number {
  return s.missing | (s.junkPrefixes << 3) | (s.junkSuffixes << 5) | (s.rarity << 7) | (s.lock << 9);
}

export function unpackState(code: number): ItemState {
  return {
    missing: code & 7,
    junkPrefixes: (code >> 3) & 3,
    junkSuffixes: (code >> 5) & 3,
    rarity: ((code >> 7) & 3) as RarityCode,
    lock: ((code >> 9) & 3) as LockCode,
  };
}

// ---------------------------------------------------------------------------
// Parts of the answer
// ---------------------------------------------------------------------------

export interface Outcome {
  /** Chance of this outcome on one try, or null when it is not a matter of chance. */
  chance: number | null;
  when: string;
  then: string;
  ends?: "finished" | "stopped";
}

export interface RouteStep {
  id: string;
  action: string;
  /** Where a bench craft unlocks, when it is not there from the start. */
  unlock?: string;
  outcomes: Outcome[];
}

export interface Answer {
  /** The next step in a few words. */
  next: string;
  why: string;
  /** Chance of finishing with the stash entered. null until counts are entered. */
  chance: number | null;
  /** The ingredient a typical craft uses up first, or null when the stash covers it. */
  runsOutFirst: string | null;
  runnerUp: { method: string; chance: number | null; times: number | null } | null;
  route: RouteStep[];
  /** Chance from a fresh base, to set against the item in hand. null until counts are entered. */
  freshBaseChance: number | null;
  /**
   * What starting on a fresh base would take, the base included, against the item in hand: 2 is twice
   * as much. null when there is nothing to compare, and `freshBase` says why.
   */
  freshBaseTimes: number | null;
  freshBase: string | null;
  lowestIlvl: { level: number; because: string };
}

export interface Need {
  ingredient: string;
  /** Half of crafts finish within this many. null: the route only falls back on it. */
  typical: number | null;
  /** Nine in ten finish within this many. */
  ninety: number | null;
  have: number | null;
  source: Source | null;
}

export interface Source {
  text: string;
  cite: string | null;
  /** A second page, where the first does not say it all. */
  also?: string;
  /** When Cameron confirmed it in game. */
  checked: string | null;
}

/** Fossils that go in one resonator, and the chance that one roll with them finishes the target. */
export interface FossilTry {
  fossils: string[];
  resonator: string;
  hit: number;
  /** Where each fossil, then the resonator, comes from. */
  sources: { name: string; source: Source | null }[];
}

/** How a craft ended when nothing had run out, but no move led anywhere. */
export const STUCK = "no move left";

export interface CraftPath {
  /** Which simulated craft, from 1. */
  craft: number;
  /** States passed through, first to last. A sample when the craft was long. */
  states: number[];
  steps: number;
  /** null when it finished, the ingredient that ran out, or `STUCK`. */
  ranOut: string | null;
}

export type CheckResult = "passed" | "failed" | "unconfirmed";

/** One point of the odds curve: chance of having finished after this many of the main ingredient. */
export interface CurvePoint {
  used: number;
  chance: number;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export type SolveEvent = { t: number } & (
  | { kind: "start"; seed: number; wanted: number; crafts: number }
  /** States counted. Ids run on from the last batch: the first code here is state `from`. */
  | { kind: "states"; from: number; codes: Uint32Array; hashes: Uint32Array }
  /** Which counted state the item in hand is. */
  | { kind: "origin"; state: number }
  | { kind: "table"; role: BuilderId; label: string; done: number; total: number; hit: number | null }
  /** This builder has nothing to add, and why. */
  | { kind: "off"; role: BuilderId; reason: string; unconfirmed: boolean }
  /** One pass of the solve. `change` is the biggest move in any state's value, `changed` who moved. */
  | { kind: "sweep"; role: "boss" | BuilderId; sweep: number; change: number; changed: Uint32Array }
  /** The best fossils for this target at each size, and what a chaos orb does. Left out when none help. */
  | { kind: "fossils"; chaos: number; best: FossilTry[] }
  | { kind: "answer"; answer: Answer }
  /** One more way of spending the stash, tried: its chance, and the best so far. */
  | { kind: "search"; tried: number; chance: number; best: number }
  | { kind: "simulate"; done: number; total: number; finished: number; paths: CraftPath[] }
  /**
   * One method's own best route. `times` is what it takes against the best route: 2 is twice as much,
   * null when it cannot finish. `chance` is null until counts are entered.
   */
  | { kind: "critic"; method: string; role: BuilderId; chance: number | null; times: number | null; uses: string; close: boolean; best: boolean }
  | { kind: "check"; name: string; result: CheckResult; detail: string; done: number; total: number }
  | { kind: "needs"; needs: Need[]; curve: CurvePoint[]; curveOf: string }
  /** The settled plan: the route's states in order, and the best move in every state. */
  | { kind: "plan"; route: number[]; moves: string[]; best: Uint16Array }
  | { kind: "error"; message: string }
  | { kind: "done" }
);
