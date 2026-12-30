// One test per fault the milestone 4 adversarial review reproduced.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Held, HeldMod } from "../../src/engine/craft.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import type { PriceSnapshot } from "../../src/prices/types.ts";
import { buildGraph } from "../../src/solver/graph.ts";
import { Model, SPARE_BASE } from "../../src/solver/model.ts";
import { solveGraph, visits, type Costs } from "../../src/solver/policy.ts";
import { rollout } from "../../src/solver/rollout.ts";
import { solve, type SolveRequest } from "../../src/solver/solve.ts";
import { routeSteps } from "../../src/solver/route.ts";
import { list, Words } from "../../src/solver/words.ts";
import { seedWeights } from "../../src/solver/weights.ts";
import type { SolveEvent } from "../../src/stream/events.ts";
import { chanceText } from "../../src/ui/cx.ts";
import { ROOT, loadPoolFileFor } from "../helpers/data.ts";

const prices = JSON.parse(readFileSync(resolve(ROOT, "public/prices/Covens.json"), "utf8")) as PriceSnapshot;
type More = Partial<SolveRequest> & { only?: string[] };

function run(baseName: string, ilvl: number, target: Target, more: More = {}): SolveEvent[] {
  const file = loadPoolFileFor(baseName);
  const base = findBase(file, baseName);
  const weights = { ...seedWeights(prices, file, base, ilvl), ...more.weights };
  const off = more.only ? Object.keys(weights).filter((n) => !more.only!.includes(n)) : (more.off ?? []);
  const out: SolveEvent[] = [];
  let t = 0;
  const { only: _, ...rest } = more;
  solve({ file, baseId: base.id, ilvl, target, patience: "normal", seed: 7, crafts: 2_000, ...rest, weights, off }, (e) => out.push(e), () => t++);
  return out;
}
const of = <K extends SolveEvent["kind"]>(events: SolveEvent[], kind: K) => events.filter((e): e is Extract<SolveEvent, { kind: K }> => e.kind === kind);
const answer = (e: SolveEvent[]) => of(e, "answer").at(-1)!.answer;

/** A mod as it would sit on an item, from the data. */
function mod(baseName: string, group: string, tier: number, fractured = false): HeldMod {
  const file = loadPoolFileFor(baseName);
  const m = buildPool(file, findBase(file, baseName), 100).pool.find((x) => x.group === group && x.tier === tier && !x.essenceOnly)!;
  return { id: m.id, side: m.side, groups: file.mods[m.index]!.groups, type: m.type, tier: m.tier, crafted: false, fractured, meta: null };
}
const rare = (...mods: HeldMod[]): Held => ({ rarity: 2, mods });

const T1 = (group: string) => ({ group, minTier: 1 });
const life = (minTier: number) => ({ group: "IncreasedLife", side: "prefix" as const, minTier });
const RING: Target = [T1("IncreasedLife"), T1("FireResistance"), T1("ColdResistance"), T1("ChaosResistance")];

function solved(baseName: string, ilvl: number, target: Target, costs: Costs, start?: Held) {
  const file = loadPoolFileFor(baseName);
  const model = new Model({ file, base: findBase(file, baseName), ilvl, target, ...(start ? { start } : {}) });
  const g = buildGraph(model, start ? [model.stateOf(start), model.fresh] : [model.fresh]);
  return { model, g, s: solveGraph(g, costs) };
}

describe("the solved value is exact (3, 4)", () => {
  it.each([[6, 2], [5, 3]])("when only one essence in a very long loop can do it: life %i, resists %i", (l, r) => {
    const only = ["Wailing Essence of Contempt", "Orb of Scouring", SPARE_BASE];
    const t0 = performance.now();
    const { g, s } = solved("Astral Plate", 86, [life(l), ...["FireResistance", "ColdResistance", "LightningResistance"].map((group) => ({ group, minTier: r }))], { of: (n) => (only.includes(n) ? 1 : Infinity), click: 0.1 });
    // One try is one essence and one scour or spare base, and the last try needs no clearing up.
    const essence = s.moveOf(0)!;
    expect(essence.move.kind).toBe("essence");
    const t = g.tables[essence.table]!;
    let p = 0;
    t.to.forEach((to, i) => { if (g.finished[to]) p += t.chance[i]!; });
    const bench = t.to.some((to) => s.moveOf(to)?.move.kind === "bench");
    expect(bench).toBe(false);
    expect(s.value[0]! / (1.1 / p + (1.1 * (1 - p)) / p)).toBeCloseTo(1, 9);
    expect(performance.now() - t0).toBeLessThan(5_000);
  });

  it("in seconds for a fractured rare with two or three perfect mods to add", () => {
    const start = rare(mod("Astral Plate", "IncreasedLife", 1, true));
    const file = loadPoolFileFor("Astral Plate");
    const w = seedWeights(prices, file, findBase(file, "Astral Plate"), 86);
    const costs = { of: (n: string) => (n === SPARE_BASE ? Infinity : (w[n] ?? 1)), click: 0.1 };
    for (const target of [[life(1), T1("FireResistance"), T1("ColdResistance")], [life(1), T1("FireResistance"), T1("ColdResistance"), T1("LightningResistance")]] as Target[]) {
      const t0 = performance.now();
      const { g, s } = solved("Astral Plate", 86, target, costs, start);
      const ms = performance.now() - t0;
      process.stdout.write(`fractured, ${target.length} mods: ${g.codes.length} states, ${ms.toFixed(0)} ms, value ${s.value[0]!.toFixed(1)}\n`);
      expect(s.worstGap).toBeLessThan(1e-7);
      expect(ms).toBeLessThan(5_000);
    }
  });

  it("and so is how often each state is used", () => {
    const { g, s } = solved("Two-Stone Ring", 84, [{ group: "IncreasedLife", minTier: 3 }, { group: "FireResistance", minTier: 4 }], { of: (n) => (/Divine/.test(n) ? 50 : /Alter/.test(n) ? 0.1 : 1), click: 0.1 });
    const n = visits(g, s, 0);
    let cost = 0;
    n.forEach((many, i) => { if (many > 0 && !g.finished[i]) cost += many * s.moveOf(i)!.cost; });
    expect(cost / s.value[0]!).toBeCloseTo(1, 9);
    const uses = new Map<string, number>();
    n.forEach((many, i) => { if (many > 0) for (const [name, k] of Object.entries(s.moveOf(i)!.variant.uses)) uses.set(name, (uses.get(name) ?? 0) + many * k); });
    const r = rollout(g, s, 0, { seed: 3, crafts: 40_000 });
    r.ingredients.forEach((name, k) => {
      const mean = r.used[k]!.reduce((a, b) => a + b, 0) / r.crafts;
      const sd = Math.sqrt(r.used[k]!.reduce((a, b) => a + (b - mean) ** 2, 0) / r.crafts / r.crafts);
      expect(Math.abs(mean - uses.get(name)!), name).toBeLessThan(4 * sd + 1e-9);
    });
  });
});

describe("the simulator (1, 8, 16)", () => {
  it.each([4, 9])("does not run out of room on a method that needs millions of steps: seed %i", (seed) => {
    const e = run("Two-Stone Ring", 86, RING, { seed });
    expect(e.at(-1)!.kind).toBe("done");
  });

  it("gives a method's average use from the odds, so no seed changes it", () => {
    const uses = [2, 3].map((seed) => of(run("Two-Stone Ring", 86, RING, { seed }), "critic").map((c) => `${c.method}: ${c.uses}`));
    expect(uses[0]).toEqual(uses[1]);
  });

  it("drops a craft it had to cut short", () => {
    const { g, s } = solved("Astral Plate", 86, [life(1), T1("FireResistance")], { of: () => 1, click: 0.1 });
    const r = rollout(g, s, 0, { seed: 1, crafts: 20_000, maxDraws: 50 });
    expect(r.crafts).toBeLessThan(51);
    for (const p of r.paths) expect(g.finished[p.states.at(-1)!]).toBe(1);
  });

  it("does not fail a check for want of crafts", () => {
    for (const crafts of [0, 1]) {
      const e = run("Astral Plate", 86, [life(4)], { crafts });
      expect(e.at(-1)!.kind).toBe("done");
      expect(of(e, "check").some((c) => c.result === "failed")).toBe(false);
      expect(JSON.stringify(e)).not.toMatch(/NaN/);
    }
  });
});

describe("names (2, 10, 11)", () => {
  it("comes from the mod that can roll on this base", () => {
    expect(answer(run("Astral Plate", 86, [{ group: "DefencesPercent", minTier: 3 }])).lowestIlvl.because).toMatch(/Armour/);
  });

  it("tells two mods with the same words apart", () => {
    const text = JSON.stringify(answer(run("Two-Stone Ring", 84, [{ group: "ItemFoundRarityIncrease", minTier: 3 }, { group: "ItemFoundRarityIncreasePrefix", minTier: 3 }])));
    expect(text).toMatch(/prefix/i);
    expect(text).toMatch(/suffix/i);
  });

  it("says which rank of a bench craft to use", () => {
    const e = run("Astral Plate", 86, [life(3), { group: "FireResistance", minTier: 4 }]);
    const bench = answer(e).route.filter((r) => /^Bench craft/.test(r.action) && /Fire/.test(r.action));
    expect(bench.length).toBeGreaterThan(0);
    for (const b of bench) expect(b.action).toMatch(/29.35/);
  });
});

describe("reasons (5, 6, 7, 12)", () => {
  const partMet = rare(mod("Astral Plate", "IncreasedLife", 1), mod("Astral Plate", "FireResistance", 1), mod("Astral Plate", "BaseLocalDefences", 1));

  it("credits the method that makes the moves, and calls the rest the same route", () => {
    const e = run("Astral Plate", 86, [life(2), { group: "FireResistance", minTier: 4 }, { group: "ColdResistance", minTier: 6 }], { start: partMet });
    expect(answer(e).next).toMatch(/^Bench craft/);
    expect(of(e, "critic").find((c) => c.best)!.role).toBe("bench");
    expect(answer(e).runnerUp).toBeNull();
  });

  it("has no contest for a finished item, and says a fresh base is not needed", () => {
    const e = run("Astral Plate", 86, [life(2)], { start: partMet });
    expect(of(e, "critic")).toEqual([]);
    expect(answer(e).freshBase).toMatch(/finished/i);
  });

  it("compares a fresh base with its own cost counted", () => {
    const start = rare(mod("Astral Plate", "BaseLocalDefences", 5, true), mod("Astral Plate", "ColdResistance", 8, true));
    const a = answer(run("Astral Plate", 86, [life(2), { group: "FireResistance", minTier: 4 }], { start, weights: { [SPARE_BASE]: 500 } }));
    expect(a.freshBaseTimes).toBeGreaterThanOrEqual(1);
  });

  it("does not say infinity when a fresh base is no use", () => {
    const start = rare(mod("Astral Plate", "IncreasedLife", 1), mod("Astral Plate", "FireResistance", 1));
    const file = loadPoolFileFor("Astral Plate");
    const off = ["Orb of Alchemy", "Orb of Transmutation", "Chaos Orb", ...file.essences.map((x) => x.name)];
    const a = answer(run("Astral Plate", 86, [life(2), { group: "FireResistance", minTier: 4 }, { group: "ColdResistance", minTier: 6 }], { start, off }));
    expect(a.freshBaseTimes).toBeNull();
    expect(a.freshBase).toMatch(/not sure to finish/i);
  });

  it("does not say never when it means not for certain", () => {
    const e = run("Astral Plate", 86, [life(4), { group: "FireResistance", minTier: 4 }, { group: "ColdResistance", minTier: 5 }], { off: ["Orb of Scouring", SPARE_BASE] });
    const lost = of(e, "critic").filter((c) => c.times === null);
    expect(lost.length).toBeGreaterThan(0);
    for (const c of lost) expect(c.uses).toMatch(/not sure to finish/i);
  });

  it.each<[string, number, Target, RegExp]>([
    ["item level", 60, [life(1)], /item level/i],
    ["too many suffixes", 86, ["FireResistance", "ColdResistance", "LightningResistance", "ChaosResistance"].map((group) => ({ group, minTier: 5 })), /suffix/i],
    ["no such tier", 86, [life(0)], /tier/i],
    ["half a mod", 86, [{ kOf: 1.5, options: [life(3), T1("FireResistance")] }], /1\.5/],
  ])("names the cause of an impossible target: %s", (_, ilvl, target, why) => {
    const e = run("Astral Plate", ilvl, target);
    expect(e.at(-1)!.kind).toBe("error");
    expect(of(e, "error")[0]!.message).toMatch(why);
  });
});

describe("the route in words (9, 13, 14)", () => {
  const crafts: [string, () => SolveEvent[]][] = [
    ["four perfect mods on a ring", () => run("Two-Stone Ring", 86, RING)],
    ["four perfect mods on a plate", () => run("Astral Plate", 86, [life(1), T1("FireResistance"), T1("ColdResistance"), T1("ChaosResistance")])],
    ["eight options", () => run("Two-Stone Ring", 86, [["IncreasedLife", "IncreasedMana"], ["FireResistance", "ColdResistance"], ["LightningResistance", "ChaosResistance"], ["Strength", "Dexterity"]].map((o) => ({ kOf: 1, options: o.map((group) => ({ group, minTier: 3 })) })))],
  ];
  it.each(crafts)("stays short enough to read, and adds to 1: %s", (_, get) => {
    const { route } = answer(get());
    const longest = Math.max(...route.flatMap((r) => r.outcomes.map((o) => o.when.length)));
    const paste = Math.max(...route.flatMap((r) => r.outcomes.filter((o) => /Paste/.test(o.then)).map((o) => o.chance ?? 0)), 0);
    process.stdout.write(`longest ${longest}, most sent to a paste ${(paste * 100).toFixed(1)}%\n`);
    expect(longest).toBeLessThan(420);
    for (const r of route) {
      const sum = r.outcomes.reduce((a, o) => a + (o.chance ?? 1), 0);
      expect(sum).toBeCloseTo(1, 6);
      expect(new Set(r.outcomes.map((o) => o.when)).size).toBe(r.outcomes.length);
    }
  });

  // Reads the page the way a person would, item in hand, and checks it sends them where the solve goes.
  const FACT: Record<string, (x: ReturnType<Model["seen"]>) => boolean> = {
    "room for more": (x) => x.roomPrefix > 0 || x.roomSuffix > 0, "no room left": (x) => x.roomPrefix === 0 && x.roomSuffix === 0,
    "a free suffix": (x) => x.roomSuffix > 0, "no free suffix": (x) => x.roomSuffix === 0,
    "a free prefix": (x) => x.roomPrefix > 0, "no free prefix": (x) => x.roomPrefix === 0,
    "a low roll in the way": (x) => x.low > 0, "no low roll in the way": (x) => x.low === 0,
  };
  const counts = (fact: string, x: ReturnType<Model["seen"]>): boolean => {
    const m = /^(no|\d) (other mod|other suffix|other prefix|bench craft)(e?s)?$/.exec(fact);
    if (!m) throw new Error(`cannot read "${fact}"`);
    const n = m[1] === "no" ? 0 : Number(m[1]);
    return n === { "other mod": x.badPrefix + x.badSuffix, "other suffix": x.badSuffix, "other prefix": x.badPrefix, "bench craft": x.bench }[m[2]!];
  };
  it.each<[string, string, number, Target]>([
    ["plate, three mods", "Astral Plate", 86, [life(2), { group: "FireResistance", minTier: 4 }, { group: "ColdResistance", minTier: 4 }]],
    ["ring, four perfect mods", "Two-Stone Ring", 86, RING],
    ["ring, two of four", "Two-Stone Ring", 84, [life(3), { kOf: 2, options: ["FireResistance", "ColdResistance", "LightningResistance", "ChaosResistance"].map((group) => ({ group, minTier: 3 })) }]],
    ["jewel", "Ghastly Eye Jewel", 84, [{ group: "AbyssJewelLife", minTier: 2 }, { group: "MinionAttackSpeedAndCastSpeed", minTier: 1 }]],
  ])("sends every result where the solve goes: %s", (_, name, ilvl, target) => {
    const file = loadPoolFileFor(name);
    const w = seedWeights(prices, file, findBase(file, name), ilvl);
    const { model, g, s } = solved(name, ilvl, target, { of: (n) => w[n] ?? 1, click: 0.1 });
    const words = new Words(file, model);
    const many = visits(g, s, 0);
    const route = routeSteps(g, s, many, 0, words);
    const stepAt = (i: number): number => route.findIndex((r) => r.id === String(g.actMove[s.act[i]!])) + 1;
    let checked = 0;
    let pasted = 0;
    for (let i = 0; i < many.length; i++) {
      if (many[i]! === 0) continue;
      const from = stepAt(i);
      if (from === 0) continue;
      const { outcomes } = route[from - 1]!;
      for (const to of g.tables[g.actTable[s.act[i]!]!]!.to) {
        const seen = model.seen(g.codes[to]!);
        const progress = model.progress(g.codes[to]!);
        const on = progress.reduce((a, c) => a + c.on, 0);
        const named = progress.flatMap((c) => (c.on === 0 ? [] : c.on === c.options.length ? c.options.map((o) => words.option(o)) : [`${c.on} of ${list(c.options.map((o) => words.option(o)), "or")}`]));
        const isName = (text: string): boolean => [on === 0 ? "none of your mods" : `${on} of your mods`, list(named).toLowerCase()].includes(text.toLowerCase());
        const fits = (when: string): boolean => {
          if (/^(Then|Then it is done)$/.test(when)) return true;
          if (when === "Every mod you asked for is on it") return g.finished[to] === 1;
          return when.split("; or ").some((clause) => {
            const [names, facts] = clause.split(", with ");
            const parts = names!.split(", or ");
            if (!parts.some(isName)) return false;
            return !facts || facts.split(/, | and /).every((f) => (FACT[f] ? FACT[f](seen) : counts(f, seen)));
          });
        };
        const listed = outcomes.filter((o) => !/not listed here|Anything else/.test(o.when) && fits(o.when));
        if (g.finished[to]) expect(listed[0]!.then).toBe("Finished");
        else {
          const others = listed.filter((o) => o.then !== "Finished");
          expect(others.length).toBeLessThanOrEqual(1);
          const row = others[0] ?? outcomes.find((o) => /not listed here/.test(o.when) && o.when.split(", but not listed here").some((x) => isName(x.replace(/^, or /, "")))) ?? outcomes.find((o) => o.when === "Anything else")!;
          const goes = stepAt(to);
          if (row.then === "Paste the item again") pasted++;
          else if (row.then !== (goes === from ? "Do it again" : `Go to step ${goes}`)) throw new Error(`step ${from}, ${model.describe(g.codes[to]!)}: page says "${row.when}" ${row.then}, solve goes to step ${goes}`);
        }
        checked++;
      }
    }
    process.stdout.write(`${name}: ${checked} results read back, ${pasted} to a paste\n`);
    expect(checked).toBeGreaterThan(50);
  });

  it("does not round a real chance to nothing", () => {
    expect(chanceText(8.7e-9)).toBe("1 in 110 million");
    expect(chanceText(2e-5)).toBe("1 in 50,000");
    expect(chanceText(0)).toBe("0%");
    expect(chanceText(0.0028)).toBe("0.28%");
  });
});
