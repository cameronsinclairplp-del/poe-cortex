// Runs one parity scenario on its own thread. parity.test.ts starts one of these per scenario so
// the suite takes as long as its slowest scenario, not the sum of all ten. The maths is the same
// single estimate() call, same sims and same seed, so the hits do not depend on the threading.
//
// Loaded by Node itself, not by vitest: Node strips the types, so everything this file imports at
// run time must keep to erasable syntax. That is why the parent passes the class file in.

import { parentPort, workerData } from "node:worker_threads";

import { fossilPool } from "../../src/engine/fossil.ts";
import { buildPool, essenceForBase, findBase } from "../../src/engine/pool.ts";
import { estimate, type Estimate } from "../../src/engine/roll.ts";
import type { PoolFile } from "../../src/engine/types.ts";
import type { Scenario } from "../helpers/data.ts";

export interface ScenarioJob {
  scenario: Scenario;
  file: PoolFile;
  sims: number;
  seed: number;
}

export interface ScenarioResult {
  result: Estimate;
  /** Wall time of estimate() alone. */
  seconds: number;
}

const { scenario, file, sims, seed } = workerData as ScenarioJob;
const base = findBase(file, scenario.base);
const plain = buildPool(file, base, scenario.ilvl);
const { method } = scenario;
const poolInfo = method.kind === "fossil" ? fossilPool(plain, file, method.fossils.map((n) => file.fossils.find((f) => f.name === n)!)) : plain;
const forcedIds = scenario.method.kind === "essence" ? [essenceForBase(file, scenario.method.essence, base)] : [];

const t0 = performance.now();
const result = estimate({ poolInfo, target: scenario.target, forcedIds, sims, seed });
const seconds = (performance.now() - t0) / 1000;

parentPort?.postMessage({ result, seconds } satisfies ScenarioResult);
