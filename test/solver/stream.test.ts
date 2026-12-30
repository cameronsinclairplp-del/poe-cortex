// The solve as the screen sees it: one typed stream, in order, the same for the same seed.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import type { PriceSnapshot } from "../../src/prices/types.ts";
import { heldFromItem } from "../../src/solver/fromItem.ts";
import { solve, type SolveRequest } from "../../src/solver/solve.ts";
import { seedWeights } from "../../src/solver/weights.ts";
import type { SolveEvent } from "../../src/stream/events.ts";
import { foldEvents } from "../../src/stream/view.ts";
import { ROOT, loadOtherMods, loadPoolFileFor, loadPoolFileByClass, parseItemFromText, readFixture } from "../helpers/data.ts";

const prices = JSON.parse(readFileSync(resolve(ROOT, "public/prices/Covens.json"), "utf8")) as PriceSnapshot;

function request(baseName: string, ilvl: number, target: Target, more: Partial<SolveRequest> = {}): SolveRequest {
  const file = loadPoolFileFor(baseName);
  const base = findBase(file, baseName);
  return { file, baseId: base.id, ilvl, target, weights: seedWeights(prices, file, base, ilvl), patience: "normal", seed: 7, ...more };
}

function run(r: SolveRequest): SolveEvent[] {
  const out: SolveEvent[] = [];
  let t = 0;
  solve(r, (e) => out.push(e), () => t++);
  return out;
}
const of = <K extends SolveEvent["kind"]>(events: SolveEvent[], kind: K) => events.filter((e): e is Extract<SolveEvent, { kind: K }> => e.kind === kind);

const PLATE: Target = [
  { group: "IncreasedLife", side: "prefix", minTier: 2 },
  { group: "FireResistance", minTier: 4 },
  { group: "ColdResistance", minTier: 4 },
];
const events = run(request("Astral Plate", 86, PLATE));

describe("the stream", () => {
  it("runs from start to done with the answer before the checking", () => {
    expect(events[0]!.kind).toBe("start");
    expect(events.at(-1)!.kind).toBe("done");
    const first = (k: SolveEvent["kind"]) => events.findIndex((e) => e.kind === k);
    expect(first("states")).toBeLessThan(first("sweep"));
    expect(first("sweep")).toBeLessThan(first("answer"));
    expect(first("answer")).toBeLessThan(first("simulate"));
    expect(first("answer")).toBeLessThan(first("critic"));
    expect(first("answer")).toBeLessThan(first("check"));
  });

  it("is the same for the same seed", () => {
    expect(run(request("Astral Plate", 86, PLATE))).toEqual(events);
  });

  it("only names states it has counted, and counts each once", () => {
    let n = 0;
    for (const e of of(events, "states")) {
      expect(e.from).toBe(n);
      expect(e.hashes.length).toBe(e.codes.length);
      n += e.codes.length;
    }
    const ids = [...of(events, "sweep").flatMap((e) => [...e.changed]), ...of(events, "simulate").flatMap((e) => e.paths.flatMap((p) => p.states)), ...of(events, "plan").flatMap((e) => e.route), of(events, "origin")[0]!.state];
    expect(Math.max(...ids)).toBeLessThan(n);
    const plan = of(events, "plan")[0]!;
    expect(plan.best.length).toBe(n);
    for (const b of plan.best) if (b >= plan.moves.length) throw new Error(`state points at move ${b} of ${plan.moves.length}`);
  });

  it("passes every one of its own checks", () => {
    expect(of(events, "check").map((c) => [c.name, c.result])).toEqual(of(events, "check").map((c) => [c.name, "passed"]));
    expect(of(events, "check").at(-1)!.done).toBe(of(events, "check").at(-1)!.total);
  });

  it("gives an answer in words, with no price or weight in it", () => {
    const { answer } = foldEvents(events);
    process.stdout.write(`${JSON.stringify({ ...answer }, null, 1)}\n${of(events, "critic").map((c) => `${c.method}: ${c.times?.toFixed(2)} (${c.uses})`).join("\n")}\n${JSON.stringify(of(events, "needs")[0]!.needs)}\n`);
    expect(answer!.next.length).toBeGreaterThan(5);
    expect(answer!.route[0]!.outcomes.length).toBeGreaterThan(0);
    expect(answer!.lowestIlvl.level).toBe(81);
    expect(JSON.stringify(answer)).not.toMatch(/weight|price|divine orbs worth|undefined|NaN|Infinity/i);
    for (const step of answer!.route) {
      const sum = step.outcomes.reduce((a, o) => a + (o.chance ?? 0), 0);
      if (step.outcomes.some((o) => o.chance !== null)) expect(sum).toBeCloseTo(1, 6);
    }
    // No stash was given, so there is no chance to state.
    expect(answer!.chance).toBeNull();
  });

  it("says how much of each ingredient a craft takes", () => {
    const e = of(events, "needs")[0]!;
    expect(e.needs.length).toBeGreaterThan(0);
    for (const n of e.needs) if (n.typical !== null) expect(n.ninety!).toBeGreaterThanOrEqual(n.typical);
    for (let i = 1; i < e.curve.length; i++) expect(e.curve[i]!.chance).toBeGreaterThanOrEqual(e.curve[i - 1]!.chance);
    expect(e.curve.at(-1)!.chance).toBeGreaterThan(0.9);
  });
});

describe("the route, as steps to follow", () => {
  const RES = ["FireResistance", "ColdResistance", "LightningResistance", "ChaosResistance"].map((group) => ({ group, minTier: 3 }));
  const cases: [string, SolveEvent[]][] = [
    ["three mods", events],
    ["two of four resists", run(request("Astral Plate", 86, [PLATE[0]!, { kOf: 2, options: RES }], { crafts: 500 }))],
    ["a ring", run(request("Two-Stone Ring", 84, [{ group: "IncreasedLife", minTier: 2 }, { group: "ChaosResistance", minTier: 3 }], { crafts: 500 }))],
  ];

  it.each(cases)("never gives one result two different next steps: %s", (_, e) => {
    const { route } = of(e, "answer")[0]!.answer;
    route.forEach((step, k) => process.stdout.write(`${k + 1}. ${step.action}\n${step.outcomes.map((o) => `     ${o.chance === null ? "" : `${(o.chance * 100).toFixed(1)}% `}${o.when} -> ${o.then}`).join("\n")}\n`));
    for (const step of route) {
      const when = step.outcomes.map((o) => o.when);
      expect(new Set(when).size, `${step.action}: ${when.join(" | ")}`).toBe(when.length);
      expect(when.every((w) => w.length > 0)).toBe(true);
      expect(when.filter((w) => w === "Anything else").length).toBeLessThanOrEqual(1);
    }
  });

  it.each(cases)("only sends you to steps that are on the page: %s", (_, e) => {
    const { route } = of(e, "answer")[0]!.answer;
    for (const o of route.flatMap((s) => s.outcomes)) {
      const to = /step (\d+)/.exec(o.then);
      if (to) expect(Number(to[1])).toBeLessThanOrEqual(route.length);
    }
  });
});

describe("other crafts", () => {
  it("says why a method has nothing to add", () => {
    const e = run(request("Ghastly Eye Jewel", 84, [{ group: "AbyssJewelLife", minTier: 2 }, { group: "MinionAttackSpeedAndCastSpeed", minTier: 1 }], { crafts: 500 }));
    expect(of(e, "off").map((x) => x.role)).toContain("essence");
    expect(e.at(-1)!.kind).toBe("done");
  });

  it("turns a bad target into one error in plain words, and stops", () => {
    const e = run(request("Astral Plate", 86, [{ group: "NoSuchGroup", minTier: 1 }]));
    expect(e.at(-1)!.kind).toBe("error");
    expect(of(e, "done").length).toBe(0);
  });

  it("says so when the item is already finished", () => {
    const item = parseItemFromText(readFixture("magic-body-armour-prefix-suffix").text);
    const file = loadPoolFileByClass("Body Armour");
    const base = findBase(file, item.base.name);
    const start = heldFromItem(item, file, base, loadOtherMods());
    const e = run(request("Titan Plate", 85, [{ group: "IncreasedLife", minTier: 3 }], { start, crafts: 500 }));
    expect(foldEvents(e).answer!.next).toMatch(/finished/i);
    expect(e.at(-1)!.kind).toBe("done");
  });

  it("flags what is left out for a fractured item", () => {
    const item = parseItemFromText(readFixture("rare-body-armour-fractured-delve-eldritch-heist-enchant").text);
    const file = loadPoolFileByClass("Body Armour");
    const base = findBase(file, item.base.name);
    const start = heldFromItem(item, file, base, loadOtherMods());
    const e = run(request("Twilight Regalia", 88, [{ group: "FireResistance", minTier: 3 }], { start, crafts: 500 }));
    expect(of(e, "check").some((c) => c.result === "unconfirmed")).toBe(true);
    expect(e.at(-1)!.kind).toBe("done");
  });

  it("leaves out an ingredient that is switched off", () => {
    const e = run(request("Astral Plate", 86, PLATE, { off: ["Chaos Orb"], crafts: 500 }));
    expect(of(e, "needs")[0]!.needs.map((n) => n.ingredient)).not.toContain("Chaos Orb");
  });

  it("says it cannot be done when everything that could do it is off", () => {
    const file = loadPoolFileFor("Astral Plate");
    const all = [...Object.keys(seedWeights(prices, file, findBase(file, "Astral Plate"), 86))];
    const e = run(request("Astral Plate", 86, PLATE, { off: all }));
    expect(e.at(-1)!.kind).toBe("error");
  });
});
