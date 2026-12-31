// The sample stream: a scripted solve in the real event types, for the /design page and the tests
// until the solver exists (milestone 4). The product screen never reads it.
//
// The craft: an Astral Plate, item level 86. Wanted: life tier 2 or better, fire and cold
// resistance tier 4 or better. The two odds below are the real engine's (test/stream checks them),
// so the chance, the needs, the curve and the simulated crafts are true sums. The state count, the
// sweeps, the timings and the exalt and bench rows are made up.

import { makeRng } from "../engine/rng.ts";
import { packState, unpackState, type Answer, type BuilderId, type CraftPath, type CurvePoint, type LockCode, type Need, type RarityCode, type SolveEvent } from "./events.ts";

/** Chance per try, from estimate() with 400,000 rolls and seed 7. */
export const SAMPLE_ODDS = { greed: 0.01706, chaos: 0.00149 } as const;
export const SAMPLE_STASH = { greed: 24, chaos: 200 } as const;

const GREED = "Deafening Essence of Greed";
const CHAOS = "Chaos Orb";
const WANTED = 3;
const CRAFTS = 20_000;
const SAMPLE_NOTE = "Sample text. Real notes come with their source at milestone 5.";

export interface SampleOptions {
  seed: number;
  /** Lights in the swarm. The default is a craft of ordinary size. */
  states?: number;
}

const within = (p: number, tries: number): number => 1 - (1 - p) ** tries;
/** Tries by which a share `q` of crafts have finished. */
const triesFor = (p: number, q: number): number => Math.ceil(Math.log(1 - q) / Math.log(1 - p));

export function sampleStream({ seed, states = 4_812 }: SampleOptions): SolveEvent[] {
  const rng = makeRng(seed);
  const int = (n: number): number => Math.floor(rng() * n);
  const out: SolveEvent[] = [];

  out.push({ kind: "start", t: 0, seed, wanted: WANTED, crafts: CRAFTS });

  // --- States -------------------------------------------------------------
  const codes = new Uint32Array(states);
  const hashes = new Uint32Array(states);
  const byMissing: number[][] = [[], [], [], []];
  for (let i = 0; i < states; i++) {
    const roll = rng();
    const rarity: RarityCode = roll < 0.03 ? 0 : roll < 0.12 ? 1 : 2;
    const life = rng() < 0.42 ? 1 : 0;
    const resists = rarity === 2 ? [0, 0, 1, 1, 1, 2][int(6)]! : rarity === 1 ? int(2) : 0;
    const got = rarity === 0 ? 0 : life + resists;
    const roomP = rarity === 2 ? 3 - life : rarity === 1 ? 1 - life : 0;
    const roomS = rarity === 2 ? 3 - resists : rarity === 1 ? 1 - Math.min(1, resists) : 0;
    const lock: LockCode = rarity === 2 && rng() < 0.12 ? (rng() < 0.5 ? 1 : 2) : 0;
    const missing = WANTED - got;
    codes[i] = packState({ missing, junkPrefixes: int(roomP + 1), junkSuffixes: int(roomS + 1), rarity, lock });
    hashes[i] = int(2 ** 32);
    byMissing[missing]!.push(i);
  }
  const batches = 24;
  for (let b = 0; b < batches; b++) {
    const from = Math.floor((b * states) / batches);
    const to = Math.floor(((b + 1) * states) / batches);
    out.push({ kind: "states", t: 20 + b * 17, from, codes: codes.slice(from, to), hashes: hashes.slice(from, to) });
  }
  const anyWith = (missing: number): number => byMissing[missing]![int(byMissing[missing]!.length)]!;
  // The item in hand: rare, one wanted mod on it, junk on both sides.
  const origin = byMissing[2]!.find((id) => {
    const s = unpackState(codes[id]!);
    return s.rarity === 2 && s.lock === 0 && s.junkPrefixes === 2 && s.junkSuffixes === 1;
  }) ?? anyWith(2);
  out.push({ kind: "origin", t: 430, state: origin });

  // --- Tables ---------------------------------------------------------------
  const table = (role: BuilderId, label: string, at: number, total: number, hit: number | null): void => {
    for (let k = 1; k <= 6; k++) out.push({ kind: "table", t: at + k * 85, role, label, done: Math.round((k / 6) * total), total, hit: k === 6 ? hit : null });
  };
  table("essence", "Rolling Greed", 440, 100_000, SAMPLE_ODDS.greed);
  table("chaos", "Rolling chaos", 470, 100_000, SAMPLE_ODDS.chaos);
  table("exalt", "Adding and removing", 500, 9_240, null);
  table("bench", "Pricing bench crafts", 520, 61, null);
  out.push({ kind: "off", t: 550, role: "fossil", reason: "Switched off", unconfirmed: false });
  out.push({ kind: "off", t: 560, role: "magic", reason: "Off until its odds are confirmed", unconfirmed: true });

  // --- Sweeps: change runs outward from the core, and fades --------------------
  const SWEEPS = 37;
  for (let k = 1; k <= SWEEPS; k++) {
    const t = 1_080 + k * 23;
    const changed: number[] = [];
    for (let m = 1; m <= WANTED; m++) {
      const since = k - (m - 1) * 5 - 1;
      if (since < 0) continue;
      const share = 0.85 * Math.exp(-since / 6.5);
      for (const id of byMissing[m]!) if (rng() < share) changed.push(id);
    }
    out.push({ kind: "sweep", t, role: "boss", sweep: k, change: Number((9.6 * Math.exp(-k / 4.76)).toFixed(3)), changed: Uint32Array.from(changed) });
    if (k <= 18) for (const role of ["essence", "chaos", "exalt", "bench"] as const) if ((k + role.length) % 3 === 0) out.push({ kind: "sweep", t, role, sweep: k, change: Number((7 * Math.exp(-k / 3)).toFixed(3)), changed: new Uint32Array(0) });
  }

  // --- The answer ----------------------------------------------------------
  const greedOnly = within(SAMPLE_ODDS.greed, SAMPLE_STASH.greed);
  const chaosOnly = within(SAMPLE_ODDS.chaos, SAMPLE_STASH.chaos);
  const chance = 1 - (1 - greedOnly) * (1 - chaosOnly);
  const typical = triesFor(SAMPLE_ODDS.greed, 0.5);
  const ninety = triesFor(SAMPLE_ODDS.greed, 0.9);
  const answer: Answer = {
    next: `Use a ${GREED}`,
    why: "It always brings the life mod, so only the two resistances are left to luck",
    chance,
    runsOutFirst: GREED,
    runnerUp: { method: "Chaos and alchemy", chance: chaosOnly, times: null },
    route: [
      {
        id: "greed",
        action: `Use a ${GREED}`,
        outcomes: [
          { chance: SAMPLE_ODDS.greed, when: "Both resistances land", then: "Finished", ends: "finished" },
          { chance: 1 - SAMPLE_ODDS.greed, when: "Either one misses", then: "Use another" },
          { chance: null, when: "None left", then: "Go to step 2" },
        ],
      },
      {
        id: "chaos",
        action: `Use a ${CHAOS}`,
        outcomes: [
          { chance: SAMPLE_ODDS.chaos, when: "All three land", then: "Finished", ends: "finished" },
          { chance: 1 - SAMPLE_ODDS.chaos, when: "Anything misses", then: "Use another" },
          { chance: null, when: "None left", then: "Stop and restock", ends: "stopped" },
        ],
      },
    ],
    freshBaseChance: chance,
    freshBaseTimes: null,
    freshBase: null,
    lowestIlvl: { level: 81, because: "Life tier 2 starts there" },
  };
  out.push({ kind: "answer", t: 1_960, answer });

  // --- Simulated crafts --------------------------------------------------------
  let finished = 0;
  const simBatches = 40;
  const perBatch = CRAFTS / simBatches;
  for (let b = 0; b < simBatches; b++) {
    const paths: CraftPath[] = [];
    for (let i = 0; i < perBatch; i++) {
      // Tries until the first hit, drawn in one go.
      const greedTries = Math.ceil(Math.log(1 - rng()) / Math.log(1 - SAMPLE_ODDS.greed));
      const chaosTries = Math.ceil(Math.log(1 - rng()) / Math.log(1 - SAMPLE_ODDS.chaos));
      const byGreed = greedTries <= SAMPLE_STASH.greed;
      const byChaos = !byGreed && chaosTries <= SAMPLE_STASH.chaos;
      const steps = byGreed ? greedTries : SAMPLE_STASH.greed + Math.min(chaosTries, SAMPLE_STASH.chaos);
      if (byGreed || byChaos) finished++;
      if (i % 50 === 0) {
        const hops = Math.min(5, steps - 1);
        const mid = Array.from({ length: hops }, () => anyWith(1 + int(byGreed ? 2 : 3)));
        paths.push({ craft: b * perBatch + i + 1, states: [origin, ...mid, byGreed || byChaos ? anyWith(0) : anyWith(1 + int(2))], steps, ranOut: byGreed || byChaos ? null : CHAOS });
      }
    }
    out.push({ kind: "simulate", t: 1_980 + b * 18, done: (b + 1) * perBatch, total: CRAFTS, finished, paths });
  }

  // --- Critic, quartermaster, reviewer -----------------------------------------
  out.push({ kind: "critic", t: 2_720, method: "Greed, then chaos", role: "essence", chance, times: null, uses: `${SAMPLE_STASH.greed} Greed`, close: false, best: true });
  out.push({ kind: "critic", t: 2_770, method: "Chaos and alchemy", role: "chaos", chance: chaosOnly, times: null, uses: `${SAMPLE_STASH.chaos} Chaos`, close: false, best: false });
  out.push({ kind: "critic", t: 2_810, method: "Exalt and annul", role: "exalt", chance: 0.004, times: null, uses: "3 Exalted", close: false, best: false });
  out.push({ kind: "critic", t: 2_850, method: "Bench and locks", role: "bench", chance: 0, times: null, uses: "Cannot reach life tier 2", close: false, best: false });

  const curve: CurvePoint[] = [];
  for (let used = 0; used <= ninety + 16; used += 2) curve.push({ used, chance: within(SAMPLE_ODDS.greed, used) });
  const needs: Need[] = [
    { ingredient: GREED, typical, ninety, have: SAMPLE_STASH.greed, source: { text: SAMPLE_NOTE, cite: null, checked: null } },
    { ingredient: CHAOS, typical: null, ninety: null, have: SAMPLE_STASH.chaos, source: { text: SAMPLE_NOTE, cite: null, checked: null } },
  ];
  out.push({ kind: "needs", t: 2_880, needs, curve, curveOf: GREED });

  const share = Math.abs(finished / CRAFTS - chance);
  out.push({ kind: "check", t: 2_900, name: "Odds add to 1", result: "passed", detail: "Every move, within one in a billion", done: 1, total: 4 });
  out.push({ kind: "check", t: 2_950, name: "Simulated crafts agree with the solve", result: "passed", detail: `Apart by ${(share * 100).toFixed(1)} points`, done: 2, total: 4 });
  out.push({ kind: "check", t: 3_000, name: "State count is under the limit", result: "passed", detail: `${states.toLocaleString("en-AU")} of 150,000`, done: 3, total: 4 });
  out.push({ kind: "check", t: 3_040, name: "Alteration and regal were left out", result: "unconfirmed", detail: "Their odds are not confirmed for 3.30, so a better route could exist", done: 4, total: 4 });

  // --- The settled plan ----------------------------------------------------------
  const moves = [`Use a ${GREED}`, "Finished", "Orb of Scouring, then an essence"];
  const best = new Uint16Array(states);
  for (let i = 0; i < states; i++) {
    const s = unpackState(codes[i]!);
    best[i] = s.missing === 0 ? 1 : s.rarity === 1 ? 2 : 0;
  }
  const stop1 = anyWith(2);
  const stop2 = anyWith(1);
  out.push({ kind: "plan", t: 3_080, route: [origin, stop1, stop2, anyWith(0)], moves, best });
  out.push({ kind: "done", t: 3_100 });

  return out.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i).map(({ e }) => e);
}
