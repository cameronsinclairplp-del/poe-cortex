import { useEffect, useMemo, useState } from "preact/hooks";
import { loadIndex, loadPoolFile } from "../../data/load.ts";
import type { BaseRecord, DataIndex, PoolFile } from "../../engine/types.ts";
import { mapLevel, mapTierFor } from "../../sourcing/sourcing.ts";
import { Dialog, matches, NumberField, SearchField } from "../parts/controls.tsx";
import s from "./dialogs.module.css";

const SHOWN = 60;
const TOP_ILVL = 100;

/** What an item level asks of the maps being run. */
function reach(ilvl: number, mapTier: number): string {
  const own = mapLevel(mapTier);
  if (ilvl <= own) return `Your tier ${mapTier} maps are level ${own}, so they drop bases this good`;
  const tier = mapTierFor(ilvl);
  return `Your tier ${mapTier} maps are level ${own}. Level ${ilvl} ${tier === null ? "is above every map tier" : `takes tier ${tier} maps`}`;
}

export interface BaseDialogProps {
  ilvl: number;
  /** Highest map tier run so far. */
  mapTier: number;
  onUse: (file: PoolFile, base: BaseRecord, ilvl: number) => void;
  onClose: () => void;
}

/** Picks a fresh base and its item level. */
export function BaseDialog({ ilvl: first, mapTier, onUse, onClose }: BaseDialogProps) {
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [query, setQuery] = useState("");
  const [ilvl, setIlvl] = useState<number | null>(first);
  const [several, setSeveral] = useState<{ file: PoolFile; bases: BaseRecord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadIndex().then(setIndex, (e: Error) => setError(e.message));
  }, []);

  const bases = useMemo(() => {
    const classes = new Map(index?.classes.map((c) => [c.item_class, c.name]));
    const seen = new Map<string, { name: string; itemClass: string; className: string }>();
    for (const b of index?.bases ?? []) seen.set(`${b.name}|${b.item_class}`, { name: b.name, itemClass: b.item_class, className: classes.get(b.item_class) ?? b.item_class });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [index]);
  const found = bases.filter((b) => matches(query, `${b.name} ${b.className}`));
  const bad = ilvl === null || ilvl < 1 || ilvl > TOP_ILVL ? `Item levels run from 1 to ${TOP_ILVL}` : null;

  const choose = async (name: string, itemClass: string): Promise<void> => {
    setError(null);
    try {
      const file = await loadPoolFile(itemClass);
      const same = file.bases.filter((b) => b.name === name && !/Royale/.test(b.id));
      if (same.length === 1) onUse(file, same[0]!, ilvl!);
      else setSeveral({ file, bases: same });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const gives = (file: PoolFile, b: BaseRecord): string => b.implicits.map((i) => file.implicit_mods[i]?.text.replace(/\n/g, ", ")).filter(Boolean).join(", ") || `No implicit, drops from level ${b.drop_level}`;

  return (
    <Dialog open wide title={several ? `Which ${several.bases[0]!.name}?` : "Start from a fresh base"} onClose={onClose} closeLabel="Cancel">
      {error && <p class={s.error}>{error}</p>}
      <div class={s.baseTop}>
        {!several && <SearchField first label="Search bases" value={query} onChange={setQuery} />}
        <NumberField label="Item level" value={ilvl} onChange={setIlvl} {...(bad ? { invalid: bad } : {})} />
      </div>
      {!bad && <p class={ilvl! > mapLevel(mapTier) ? s.warn : s.reach}>{reach(ilvl!, mapTier)}</p>}
      <ul class={s.items}>
        {several
          ? several.bases.map((b) => (
              <li key={b.id}>
                <button type="button" class={s.itemRow} disabled={bad !== null} onClick={() => onUse(several.file, b, ilvl!)}>
                  <span class={s.wide}>{gives(several.file, b)}</span>
                </button>
              </li>
            ))
          : found.slice(0, SHOWN).map((b) => (
              <li key={b.name + b.itemClass}>
                <button type="button" class={s.itemRow} disabled={bad !== null} onClick={() => void choose(b.name, b.itemClass)}>
                  <span class={s.wide}>{b.name}</span>
                  <span class={s.slot}>{b.className}</span>
                </button>
              </li>
            ))}
      </ul>
      {!several && index && found.length === 0 && <p class={s.hint}>No base matches "{query}"</p>}
      {!several && found.length > SHOWN && <p class={s.hint}>{found.length - SHOWN} more. Type part of the name to narrow them down.</p>}
    </Dialog>
  );
}
