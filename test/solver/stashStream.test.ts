// The solve with a stash, and the profile's switches, as the screen sees them.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Held } from "../../src/engine/craft.ts";
import { ORBS } from "../../src/engine/currency.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import type { PriceSnapshot } from "../../src/prices/types.ts";
import { SPARE_BASE } from "../../src/solver/model.ts";
import { solve, type SolveRequest } from "../../src/solver/solve.ts";
import { seedWeights } from "../../src/solver/weights.ts";
import { STUCK, type SolveEvent } from "../../src/stream/events.ts";
import { foldEvents } from "../../src/stream/view.ts";
import { ROOT, loadPoolFileFor } from "../helpers/data.ts";

const prices = JSON.parse(readFileSync(resolve(ROOT, "public/prices/Covens.json"), "utf8")) as PriceSnapshot;
const { transmutation: T, alteration: A, augmentation: U, regal: R, alchemy: Y, chaos: C, exalted: X, annulment: N, scouring: S } = ORBS;

function run(name: string, ilvl: number, target: Target, more: Partial<SolveRequest> = {}): SolveEvent[] {
  const file = loadPoolFileFor(name);
  const base = findBase(file, name);
  const out: SolveEvent[] = [];
  let t = 0;
  solve({ file, baseId: base.id, ilvl, target, weights: seedWeights(prices, file, base, ilvl), patience: "normal", seed: 7, crafts: 6_000, ...more }, (e) => out.push(e), () => t++);
  return out;
}
const of = <K extends SolveEvent["kind"]>(events: SolveEvent[], kind: K) => events.filter((e): e is Extract<SolveEvent, { kind: K }> => e.kind === kind);

const JEWEL: Target = [{ group: "AbyssJewelLife", minTier: 2 }, { group: "MinionAttackSpeedAndCastSpeed", minTier: 1 }];
const stash = { [T]: 5, [A]: 150, [U]: 40, [R]: 10, [Y]: 10, [C]: 30, [X]: 1, [N]: 2, [S]: 20, [SPARE_BASE]: 2 };

describe("a solve with a stash", () => {
  const e = run("Ghastly Eye Jewel", 84, JEWEL, { stash });
  const v = foldEvents(e);

  it("gives the chance of finishing, and the crafts played show the same one", () => {
    expect(v.answer!.chance).toBeGreaterThan(0.05);
    expect(v.answer!.chance).toBeLessThan(0.99);
    expect(v.crafts.finished / v.crafts.done).toBeCloseTo(v.answer!.chance!, 9);
    expect(of(e, "search").length).toBeGreaterThan(5);
    expect(v.answer!.runsOutFirst).not.toBeNull();
    expect(of(e, "simulate").flatMap((x) => x.paths).some((p) => p.ranOut !== null)).toBe(true);
  });

  it("answers before the planner has finished, then improves on it", () => {
    const answers = of(e, "answer").map((x) => x.answer.chance);
    expect(answers[0]).toBeNull();
    expect(answers[1]).toBeGreaterThan(0);
    expect(answers.at(-1)!).toBeGreaterThan(answers[1]! - 0.03);
    expect(e.findIndex((x) => x.kind === "answer")).toBeLessThan(e.findIndex((x) => x.kind === "search"));
  });

  it("scores every method on the same stash, with one best and none ahead of it", () => {
    const rows = of(e, "critic");
    expect(rows.filter((r) => r.best).length).toBe(1);
    for (const r of rows) expect(r.chance!).toBeLessThan(v.answer!.chance! + 0.04);
    expect(v.answer!.runnerUp!.chance).not.toBeNull();
  });

  it("says what you have and where each ingredient comes from", () => {
    const { needs } = of(e, "needs")[0]!;
    expect(needs.length).toBeGreaterThan(0);
    for (const n of needs) {
      expect(n.have).toBe(stash[n.ingredient as keyof typeof stash]);
      expect(n.source, n.ingredient).not.toBeNull();
    }
  });

  it("passes its checks, says nothing odd, and is the same for the same seed", () => {
    expect(of(e, "check").filter((c) => c.result !== "passed")).toEqual([]);
    expect(JSON.stringify(of(e, "answer"))).not.toMatch(/undefined|NaN|Infinity/);
    expect(run("Ghastly Eye Jewel", 84, JEWEL, { stash })).toEqual(e);
  });
});

describe("a method that cannot be sure to finish alone", () => {
  it("is scored on its own moves only", () => {
    const three: Target = [{ group: "IncreasedLife", side: "prefix", minTier: 4 }, { group: "FireResistance", minTier: 3 }, { group: "ColdResistance", minTier: 3 }];
    const file = loadPoolFileFor("Astral Plate");
    const some = { ...Object.fromEntries(file.essences.map((x) => [x.name, 0])), ...stash, [X]: 6, [N]: 8, "Shrieking Essence of Hatred": 20, "Deafening Essence of Greed": 12 };
    const e = run("Astral Plate", 86, three, { stash: some, crafts: 1_000 });
    expect(foldEvents(e).error).toBeNull();
    expect(of(e, "critic").length).toBeGreaterThan(3);
    expect(e.at(-1)!.kind).toBe("done");
  });
});

describe("counts not entered, or not enough", () => {
  it("gives no chance until everything a typical craft uses has a count, and asks for those", () => {
    const e = run("Ghastly Eye Jewel", 84, JEWEL, { stash: { [C]: 5 } });
    expect(foldEvents(e).answer!.chance).toBeNull();
    expect(of(e, "needs")[0]!.needs.some((n) => n.typical !== null && n.have === null)).toBe(true);
    expect(foldEvents(e).crew.quartermaster.line).toMatch(/^Needs your count/);
  });

  it("says to repeat a step only while it lasts, when there may not be enough", () => {
    const none = Object.fromEntries(Object.keys(stash).map((k) => [k, 0]));
    const repeats = (chaos: number) =>
      foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { methodsOff: ["essence", "fossil"], stash: { ...none, [Y]: 1, [C]: chaos } }))
        .answer!.route.flatMap((r) => r.outcomes.map((o) => o.then)).filter((t) => t.startsWith("Do it again"));
    expect(repeats(3)).toEqual(["Do it again while you have one"]);
    expect(repeats(90_000)).toEqual(["Do it again"]);
  });

  it("says so when the stash cannot finish, and still shows the route", () => {
    const none = Object.fromEntries(Object.keys(stash).map((k) => [k, 0]));
    const { answer } = foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { stash: none }));
    expect(answer!.chance).toBe(0);
    expect(answer!.why).toMatch(/cannot finish/);
    expect(answer!.route.length).toBeGreaterThan(0);
  });

  it("works out a gamble that nothing makes sure", () => {
    // One exalt on a jewel with one mod, and nothing that could start it again.
    const file = loadPoolFileFor("Ghastly Eye Jewel");
    const { pool } = buildPool(file, findBase(file, "Ghastly Eye Jewel"), 84);
    const mod = (group: string) => {
      const m = pool.find((x) => x.group === group && x.tier === 1)!;
      return { id: m.id, side: m.side, groups: [m.group], type: m.type, tier: m.tier, crafted: false, fractured: false, meta: null };
    };
    const start: Held = { rarity: 2, mods: [mod("AbyssJewelLife")] };
    const off = [T, A, U, R, Y, C, N, S, SPARE_BASE];
    const e = run("Ghastly Eye Jewel", 84, JEWEL, { start, off, methodsOff: ["fossil"], stash: { [X]: 2 } });
    const v = foldEvents(e);
    expect(v.error).toBeNull();
    expect(v.answer!.next).toMatch(/Exalted/);
    expect(v.answer!.chance).toBeGreaterThan(0);
    expect(v.answer!.chance).toBeLessThan(0.5);
    expect(v.answer!.route[0]!.outcomes.length).toBeGreaterThan(1);
    expect(foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { start, off, methodsOff: ["fossil"] })).error).not.toBeNull();
  });
});

describe("the item in hand against a fresh base", () => {
  it("gives a chance for each, taking one spare base for the fresh one", () => {
    const start: Held = { rarity: 2, mods: [] };
    const { answer } = foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { start, stash }));
    expect(answer!.freshBaseChance).toBeGreaterThan(0);
    expect(foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { start, stash: { ...stash, [SPARE_BASE]: 0 } })).answer!).toMatchObject({ freshBaseChance: null, freshBase: "You have no spare base" });
  });
});

describe("the profile's switches", () => {
  const PLATE: Target = [{ group: "IncreasedLife", side: "prefix", minTier: 4 }, { group: "FireResistance", minTier: 4 }];
  const steps = (e: SolveEvent[]) => foldEvents(e).answer!.route.map((r) => r.action).join(" | ");

  it("leaves out a method that is switched off", () => {
    expect(steps(run("Astral Plate", 86, PLATE))).toMatch(/Essence/);
    const e = run("Astral Plate", 86, PLATE, { methodsOff: ["essence"] });
    expect(steps(e)).not.toMatch(/Essence/);
    expect(of(e, "off").find((x) => x.role === "essence")!.reason).toBe("Switched off");
  });

  it("leaves out bench crafts that are not unlocked", () => {
    const file = loadPoolFileFor("Astral Plate");
    const all = file.crafted_mods.map((m) => m.id);
    expect(steps(run("Astral Plate", 86, PLATE, { benchLocked: all }))).not.toMatch(/bench/i);
  });

  it("flags a route that rests on an unconfirmed rule, and only when it was switched on", () => {
    const file = loadPoolFileFor("Astral Plate");
    const m = buildPool(file, findBase(file, "Astral Plate"), 86).pool.find((x) => x.group === "FireResistance" && x.tier === 1)!;
    const start: Held = { rarity: 2, mods: [{ id: m.id, side: m.side, groups: [m.group], type: m.type, tier: 1, crafted: false, fractured: true, meta: null }] };
    const plain = of(run("Astral Plate", 86, PLATE, { start }), "check").filter((c) => c.result !== "passed").map((c) => c.name);
    expect(plain).toEqual(["Rerolls left out for a fractured item"]);
    const on = of(run("Astral Plate", 86, PLATE, { start, allow: ["fractured-reroll"] }), "check").filter((c) => c.result !== "passed");
    expect(on.map((c) => c.name)).toEqual(["Not confirmed for 3.30: Rerolls on a fractured item"]);
    expect(on[0]!.detail).toBe("You switched this on. Taken as: the fractured mod counts as one of the mods the reroll gives");
  });
});

describe("what the review of the planner found", () => {
  const LIFE = (minTier: number): Target => [{ group: "IncreasedLife", side: "prefix", minTier }];
  const THREE: Target = [{ group: "IncreasedLife", side: "prefix", minTier: 1 }, { group: "FireResistance", minTier: 1 }, { group: "ColdResistance", minTier: 1 }];
  const none = Object.fromEntries([T, A, U, R, Y, C, X, N, S, SPARE_BASE, "Divine Orb"].map((n) => [n, 0]));
  const essences = (name: string) => Object.fromEntries(loadPoolFileFor(name).essences.map((x) => [x.name, 0]));
  const held = (name: string, ilvl: number, group: string, tier: number, fractured: boolean): Held => {
    const file = loadPoolFileFor(name);
    const m = buildPool(file, findBase(file, name), ilvl).pool.find((x) => x.group === group && x.tier === tier)!;
    return { rarity: 2, mods: [{ id: m.id, side: m.side, groups: [m.group], type: m.type, tier, crafted: false, fractured, meta: null }] };
  };

  it("flags an unconfirmed rule that only comes in once something runs out", () => {
    const e = run("Astral Plate", 86, LIFE(5), {
      start: held("Astral Plate", 86, "FireResistance", 7, true), allow: ["fractured-reroll"], seed: 3, crafts: 20_000,
      stash: { ...essences("Astral Plate"), ...none, [T]: 5, [U]: 6, [R]: 5, [Y]: 6, [C]: 4, [X]: 7, [N]: 1, [S]: 10, "Divine Orb": 2 },
    });
    expect(foldEvents(e).answer!.chance).toBeGreaterThan(0.5);
    expect(of(e, "check").map((c) => c.name)).toContain("Not confirmed for 3.30: Rerolls on a fractured item");
  });

  it("sends the planned answer before the rivals are set against it", () => {
    const e = run("Ghastly Eye Jewel", 84, JEWEL, { stash });
    const critic = e.findIndex((x) => x.kind === "critic");
    const before = e.slice(0, critic).filter((x) => x.kind === "answer").at(-1)!;
    expect(before.answer.chance).toBe(foldEvents(e).answer!.chance);
    expect(foldEvents(e.slice(0, critic + 6)).crew.critic.line).not.toMatch(/-\d/);
  });

  it("says a craft is stuck when nothing ran out but no move is left", () => {
    const e = run("Ghastly Eye Jewel", 84, JEWEL, { start: held("Ghastly Eye Jewel", 84, "AbyssJewelLife", 1, false), stash: { ...essences("Ghastly Eye Jewel"), ...none, [X]: 9 } });
    const paths = of(e, "simulate").flatMap((x) => x.paths);
    expect(paths.some((p) => p.ranOut === STUCK)).toBe(true);
    // Three exalts fill the item, so nine are never used up.
    expect(paths.every((p) => p.ranOut === null || p.ranOut === STUCK)).toBe(true);
    expect(foldEvents(e).answer!.runsOutFirst).toBeNull();
  });

  it("lists everything the route shown spends", () => {
    const e = run("Ghastly Eye Jewel", 84, [{ group: "AbyssJewelLife", minTier: 2 }], { stash: { ...essences("Ghastly Eye Jewel"), ...none, [Y]: 11, [R]: 16, [N]: 1 } });
    expect(of(e, "needs")[0]!.needs.map((n) => n.ingredient)).toContain(Y);
  });

  it("does not call a craft impossible because none of the simulated ones finished", () => {
    const e = run("Astral Plate", 86, THREE, { crafts: 500, stash: { ...essences("Astral Plate"), ...none, [Y]: 1, [C]: 1 } });
    const { answer } = foldEvents(e);
    expect(answer!.chance).toBe(0);
    expect(answer!.why).toBe("None of 500 simulated crafts finished with what you have. This is the route once you have more");
  });

  it("tells no spare base entered from none left", () => {
    const start: Held = { rarity: 2, mods: [] };
    const { [SPARE_BASE]: _, ...rest } = stash;
    expect(foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { start, stash: rest })).answer!.freshBase).toBe("No spare base counted");
    expect(foldEvents(run("Ghastly Eye Jewel", 84, JEWEL, { start, stash: { ...stash, [SPARE_BASE]: 0 } })).answer!.freshBase).toBe("You have no spare base");
  });

  it("never lets a weight or a price reach the screen", () => {
    const file = loadPoolFileFor("Ghastly Eye Jewel");
    const base = findBase(file, "Ghastly Eye Jewel");
    const plain = seedWeights(prices, file, base, 84);
    const text = (e: SolveEvent[]) => JSON.stringify(e.filter((x) => ["answer", "needs", "critic", "plan"].includes(x.kind)).map((x) => ({ ...x, t: 0 })));
    const all = text(run("Ghastly Eye Jewel", 84, JEWEL, { stash }));
    expect(all).not.toMatch(/weight|price|divine value|chaos value/i);
    const odd = Object.values(plain).map(String).filter((w) => w.length >= 5);
    expect(odd.length).toBeGreaterThan(5);
    for (const w of odd) expect(all).not.toContain(w);
  });
});
