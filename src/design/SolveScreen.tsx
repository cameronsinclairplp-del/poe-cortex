// The main screen on the real solver, for three set crafts from a fresh base. The pickers and the
// paste box take over from these at milestone 7. In the address: ?craft=plate|jewel|ring, ?seed=, ?fps.

import { useEffect, useMemo, useState } from "preact/hooks";
import { dateOf, LEAGUE, loadIndex, loadPoolFile, loadPrices, PATCH } from "../data/load.ts";
import type { Target } from "../engine/types.ts";
import { SPARE_BASE } from "../solver/model.ts";
import type { SolveRequest } from "../solver/solve.ts";
import { seedWeights } from "../solver/weights.ts";
import type { SwarmStats } from "../swarm/swarm.ts";
import { MainScreen } from "../ui/MainScreen.tsx";
import type { ItemView, TargetView } from "../ui/parts/item.tsx";
import { useSolve } from "../ui/useSolve.ts";
import s from "./design.module.css";

interface Craft {
  itemClass: string;
  base: string;
  ilvl: number;
  slots: number;
  target: Target;
  names: string[];
}
const pick = (group: string, minTier: number, side?: "prefix" | "suffix") => ({ group, minTier, ...(side ? { side } : {}) });
const CRAFTS: Record<string, Craft> = {
  plate: {
    itemClass: "Body Armour", base: "Astral Plate", ilvl: 86, slots: 3, names: ["Maximum life", "Fire resistance", "Cold resistance"],
    target: [pick("IncreasedLife", 2, "prefix"), pick("FireResistance", 2), pick("ColdResistance", 2)],
  },
  jewel: {
    itemClass: "AbyssJewel", base: "Ghastly Eye Jewel", ilvl: 84, slots: 2, names: ["Maximum life", "Minion attack and cast speed"],
    target: [pick("AbyssJewelLife", 2), pick("MinionAttackSpeedAndCastSpeed", 1)],
  },
  ring: {
    itemClass: "Ring", base: "Two-Stone Ring", ilvl: 84, slots: 3, names: ["Maximum life", "Maximum mana", "Fire resistance", "Cold resistance", "Chaos resistance", "Lightning resistance", "Cast speed", "Strength"],
    target: [
      pick("IncreasedLife", 2, "prefix"), pick("IncreasedMana", 3),
      { kOf: 2, options: [pick("FireResistance", 2), pick("ColdResistance", 2), pick("ChaosResistance", 3), pick("LightningResistance", 2), pick("IncreasedCastSpeed", 2), pick("Strength", 3)] },
    ],
  },
};

const STASH: Record<string, number> = {
  "Orb of Transmutation": 40, "Orb of Alteration": 900, "Orb of Augmentation": 200, "Regal Orb": 25, "Orb of Alchemy": 60, "Chaos Orb": 300, "Exalted Orb": 6, "Orb of Annulment": 8,
  "Orb of Scouring": 80, [SPARE_BASE]: 3, "Divine Orb": 1, "Deafening Essence of Greed": 12, "Shrieking Essence of Hatred": 20,
};

const options = new URLSearchParams(typeof location === "undefined" ? "" : location.search);

export function SolveScreen() {
  const craft = CRAFTS[options.get("craft") ?? "plate"] ?? CRAFTS["plate"]!;
  const [req, setReq] = useState<SolveRequest | null>(null);
  const [dates, setDates] = useState<{ data: string; prices: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [stats, setStats] = useState<SwarmStats | null>(null);

  useEffect(() => {
    Promise.all([loadIndex(), loadPoolFile(craft.itemClass), loadPrices()]).then(([index, file, prices]) => {
      const base = file.bases.find((b) => b.name === craft.base)!;
      const none = Object.fromEntries(file.essences.map((e) => [e.name, 0]));
      setDates({ data: dateOf(index.generated), prices: dateOf(prices.generated) });
      setReq({ file, baseId: base.id, ilvl: craft.ilvl, target: craft.target, stash: { ...none, ...STASH }, weights: seedWeights(prices, file, base, craft.ilvl), patience: "normal", seed: Number(options.get("seed")) || 7 });
    }, (e: Error) => setFailed(e.message));
  }, []);

  const { player, status } = useSolve(req);
  const now = player.now.value;
  const open = Array.from({ length: craft.slots }, () => "open" as const);
  const item: ItemView = { name: `Fresh ${craft.base}`, base: craft.base, ilvl: craft.ilvl, rarity: "Normal", mods: [], prefixes: open, suffixes: open };
  const target = useMemo(() => {
    let at = 0;
    return craft.target.map((t, i): TargetView => {
      const all = "kOf" in t ? t.options : [t];
      return { id: String(i), mods: craft.names.slice(at, (at += all.length)), need: "kOf" in t ? t.kOf : 1, minTier: Math.max(...all.map((o) => o.minTier)), met: false };
    });
  }, []);

  return (
    <>
      <MainScreen
        player={player} item={item} itemError={failed} target={target} status={status} league={LEAGUE} patch={PATCH} dataDate={dates?.data ?? null} priceDate={dates?.prices ?? null}
        stash={now.needs.map((n) => ({ ingredient: n.ingredient, have: n.have, need: n.typical }))}
        onStats={setStats}
      />
      {options.has("fps") && stats && (
        <p class={s.fps}>
          {(1000 / stats.frameMs).toFixed(0)} frames a second, {stats.drawn.toLocaleString("en-AU")} of {stats.lights.toLocaleString("en-AU")} lights
        </p>
      )}
    </>
  );
}
