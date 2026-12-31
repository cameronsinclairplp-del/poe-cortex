import { describe, expect, it } from "vitest";
import { emptyProfile, loadProfile, readProfile, saveProfile, solveOptions, writeProfile, type Profile } from "../../src/profile/profile.ts";

const full: Profile = {
  version: 1, counts: { "Chaos Orb": 200, "Exalted Orb": 0 }, bases: { base1: 3 }, off: ["Divine Orb"], methodsOff: ["essence"],
  benchLocked: ["Sanctuary"], craftsLocked: ["SomeCraft1"], allow: ["bench-magic"], patience: "patient", mapTier: 11, skipReplay: true,
};
const store = (): Pick<Storage, "getItem" | "setItem"> => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

describe("the profile", () => {
  it("comes back the same after saving, and after export and import", () => {
    const s = store();
    expect(loadProfile(s)).toEqual(emptyProfile());
    expect(saveProfile(s, full)).toBe(true);
    expect(loadProfile(s)).toEqual(full);
    expect(readProfile(writeProfile(full))).toEqual({ profile: full });
  });

  it("starts at tier 6 maps, and keeps to tiers there are", () => {
    expect(emptyProfile().mapTier).toBe(6);
    for (const mapTier of [0, 18, 2.5, "9", null]) expect(readProfile(JSON.stringify({ version: 1, counts: {}, mapTier }))).toEqual({ profile: emptyProfile() });
  });

  it("drops what it does not know instead of trusting it", () => {
    const odd = { version: 1, counts: { "Chaos Orb": -4, "Orb of Alteration": 2.5, "Exalted Orb": "9", "Regal Orb": 7 }, off: [1, "Divine Orb", "Divine Orb"], methodsOff: ["magic", "nonsense"], allow: ["made-up", "scour-rarity"], patience: "never", extra: true };
    expect(readProfile(JSON.stringify(odd))).toEqual({ profile: { ...emptyProfile(), counts: { "Regal Orb": 7 }, off: ["Divine Orb"], methodsOff: ["magic"], allow: ["scour-rarity"] } });
  });

  it("says what is wrong with a file it cannot use", () => {
    for (const text of ["not json", "[]", "null", "{}", '{"counts":{}}']) expect(readProfile(text)).toHaveProperty("error");
    expect(readProfile('{"version":2,"counts":{}}')).toEqual({ error: "That profile was made by a newer Cortex. Reload the page, then import it again." });
    for (const version of ["0", "-3", '"1"', "null"]) expect(readProfile(`{"version":${version},"counts":{}}`)).toEqual({ error: "That is not a Cortex profile. Choose a file that Cortex exported." });
  });

  it("keeps a huge count as the most it can hold, and drops places that do not exist", () => {
    const read = readProfile(JSON.stringify({ version: 1, counts: { "Chaos Orb": 5_000_000 }, benchLocked: ["constructor", "Sanctuary"] }));
    expect(read).toEqual({ profile: { ...emptyProfile(), counts: { "Chaos Orb": 1_000_000 }, benchLocked: ["Sanctuary"] } });
    expect(solveOptions({ ...emptyProfile(), benchLocked: ["constructor"] }, "x").benchLocked).toEqual([]);
  });

  it("still works where the browser blocks storage", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(loadProfile(blocked)).toEqual(emptyProfile());
    expect(saveProfile(blocked, full)).toBe(false);
  });

  it("turns into what the solver takes, with spare bases for this base only", () => {
    const o = solveOptions(full, "base1");
    expect(o.stash).toEqual({ "Chaos Orb": 200, "Exalted Orb": 0, "Spare base": 3 });
    expect(solveOptions(full, "base2").stash).not.toHaveProperty("Spare base");
    expect(o.benchLocked).toContain("StrMasterItemGenerationCannotChangePrefixes");
    expect(o.benchLocked).toContain("SomeCraft1");
    expect(o.allow).toEqual(["bench-magic"]);
  });
});
