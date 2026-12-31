import * as real from "../../src/engine/craft.ts";
import type { Rng } from "../../src/engine/rng.ts";
import type { Move } from "../../src/solver/model.ts";

/** Do a table's move to a real item. */
export function perform(wb: real.Workbench, item: real.Held, move: Omit<Move, "outcomes">, rng: Rng): real.Held {
  switch (move.kind) {
    case "transmute": return real.transmute(wb, item, rng);
    case "alteration": return real.alteration(wb, item, rng);
    case "augment": return real.augment(wb, item, rng);
    case "regal": return real.regal(wb, item, rng);
    case "alchemy": return real.alchemy(wb, item, rng);
    case "chaos": return real.chaos(wb, item, rng);
    case "exalt": return real.exalt(wb, item, rng);
    case "annul": return real.annul(wb, item, rng);
    case "scour": return real.scour(wb, item);
    case "remove-crafted": return real.removeCrafted(wb, item);
    case "spare-base": return real.bareItem();
    case "essence": return real.essence(wb, item, wb.file.essences.find((e) => e.id === move.variants[0]!.id)!, rng);
    case "fossil": return real.fossil(wb, item, move.variants[0]!.id.split(" + ").map((n) => wb.file.fossils.find((f) => f.name === n)!), rng);
    case "bench": {
      // A filler mod stands for any of its kind: use the first the real item can take.
      for (const v of move.variants) {
        try {
          return real.craft(wb, item, real.benchOption(wb, v.id));
        } catch (e) {
          if (!/group/.test(String(e))) throw e;
        }
      }
      throw new Error("no variant fits");
    }
  }
}
