// Abyss jewels against Craft of Exile's 3.30 calculator (BRIEF.md section 11, item 7). These three
// readings are what confirm how many mods a rare jewel gets and how many fit on a side.
// The alteration readings in the same file wait for the magic item roll at milestone 3.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Worker } from "node:worker_threads";

import { describe, expect, it } from "vitest";
import { ROOT, loadPoolFileFor, type Scenario } from "../helpers/data.ts";
import type { ScenarioJob, ScenarioResult } from "./scenarioWorker.ts";

const file = JSON.parse(readFileSync(resolve(ROOT, "test/parity/scenarios-3.30.json"), "utf8")) as { jewels: (Scenario & { coe_p: number })[] };

function run(scenario: Scenario): Promise<ScenarioResult> {
  const job: ScenarioJob = { scenario, file: loadPoolFileFor(scenario.base), sims: scenario.sims ?? 200_000, seed: 7 };
  return new Promise((done, fail) => {
    const worker = new Worker(new URL("./scenarioWorker.ts", import.meta.url), { workerData: job });
    worker.once("message", done);
    worker.once("error", fail);
    worker.once("exit", (code) => fail(new Error(`${scenario.id}: worker exited (${code}) with no result`)));
  });
}

describe("abyss jewels against Craft of Exile", () => {
  it.concurrent.each(file.jewels)("$id is within 5%", async (sc) => {
    const { result } = await run(sc);
    process.stdout.write(`${sc.id}: ours ${(result.p * 100).toFixed(3)}%, Craft of Exile ${(sc.coe_p * 100).toFixed(3)}%\n`);
    expect(Math.abs(result.p - sc.coe_p) / sc.coe_p).toBeLessThanOrEqual(0.05);
  });
});
