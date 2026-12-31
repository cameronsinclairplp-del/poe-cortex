// Fossils against Craft of Exile's 3.30 calculator. These readings are what confirm how several
// fossils combine on one mod (src/engine/fossil.ts).

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Worker } from "node:worker_threads";

import { describe, expect, it } from "vitest";
import { ROOT, loadPoolFileFor, type Scenario } from "../helpers/data.ts";
import type { ScenarioJob, ScenarioResult } from "./scenarioWorker.ts";

const file = JSON.parse(readFileSync(resolve(ROOT, "test/parity/scenarios-3.30.json"), "utf8")) as {
  fossils: (Scenario & { coe_p: number })[];
  fossils_simulated: (Scenario & { coe_p: number; coe_rolls: number })[];
};

function run(scenario: Scenario): Promise<ScenarioResult> {
  const job: ScenarioJob = { scenario, file: loadPoolFileFor(scenario.base), sims: scenario.sims ?? 200_000, seed: 7 };
  return new Promise((done, fail) => {
    const worker = new Worker(new URL("./scenarioWorker.ts", import.meta.url), { workerData: job });
    worker.once("message", done);
    worker.once("error", fail);
    worker.once("exit", (code) => fail(new Error(`${scenario.id}: worker exited (${code}) with no result`)));
  });
}

describe("fossils against Craft of Exile", () => {
  it.concurrent.each(file.fossils)("$id is within 5%", { timeout: 120_000 }, async (sc) => {
    const { result } = await run(sc);
    process.stdout.write(`${sc.id}: ours ${(result.p * 100).toFixed(3)}%, Craft of Exile ${(sc.coe_p * 100).toFixed(3)}%\n`);
    expect(Math.abs(result.p - sc.coe_p) / sc.coe_p).toBeLessThanOrEqual(0.05);
  });

  // Where a fossil leaves too few mods to fill the item, only the Simulator there rolls it right.
  it.concurrent.each(file.fossils_simulated)("$id is within noise of its simulator", { timeout: 120_000 }, async (sc) => {
    const { result } = await run(sc);
    const spread = Math.sqrt((sc.coe_p * (1 - sc.coe_p)) / sc.coe_rolls);
    const off = (result.p - sc.coe_p) / spread;
    process.stdout.write(`${sc.id}: ours ${(result.p * 100).toFixed(3)}%, Craft of Exile's simulator ${(sc.coe_p * 100).toFixed(3)}%, ${off.toFixed(1)} sigma\n`);
    expect(Math.abs(off)).toBeLessThan(3);
  });
});
