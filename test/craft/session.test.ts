import { describe, expect, it } from "vitest";
import { loadSession, readSession, saveSession, type Session } from "../../src/craft/session.ts";

const LIFE = { group: "IncreasedLife", type: "IncreasedLife", side: "prefix" as const, minTier: 2 };
const kept: Session = { item: { baseId: "x", itemClass: "Ring", ilvl: 84 }, musts: [{ options: [LIFE], need: 1 }] };

describe("what a reload brings back", () => {
  it("is what was saved", () => {
    let text = "";
    saveSession({ setItem: (_, v) => void (text = v) }, kept);
    expect(loadSession({ getItem: () => text })).toEqual(kept);
  });

  it.each(["", "null", "[]", "{", '{"item":4,"musts":{}}', '{"musts":[{"options":[{"group":1}],"need":1},{"options":[],"need":1}]}'])("is nothing when what is there makes no sense: %s", (text) => {
    expect(readSession(text)).toEqual({ item: null, musts: [] });
  });

  it("is nothing when the browser blocks storage", () => {
    const blocked = { getItem: (): string => { throw new Error("blocked"); }, setItem: (): void => { throw new Error("blocked"); } };
    expect(loadSession(blocked)).toEqual({ item: null, musts: [] });
    expect(() => saveSession(blocked, kept)).not.toThrow();
  });

  it("never asks for more than there is to pick from", () => {
    expect(readSession(JSON.stringify({ item: null, musts: [{ options: [LIFE], need: 3 }] })).musts[0]!.need).toBe(1);
  });
});
