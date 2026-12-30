import { useId, useState } from "preact/hooks";
import type { Family, From, Tier } from "../../craft/families.ts";
import { count, cx } from "../cx.ts";
import { matches, SearchField } from "./controls.tsx";
import type { Side } from "../views.ts";
import s from "./picker.module.css";

const FROM: Record<From, string> = { rolls: "", essence: "Only from an essence", bench: "Only from the bench" };

export interface ModPickerProps {
  /** null while the class file loads. */
  families: readonly Family[] | null;
  ilvl: number;
  /** Lowest tier picked so far, by family. */
  picked?: ReadonlyMap<string, number>;
  onPick?: (f: Family, t: Tier) => void;
  /** Why nothing more can be picked. */
  full?: string | null;
}

/** The base's own mods in two columns. A mod opens to its tiers, and a tier picks "this or better". */
export function ModPicker({ families, ilvl, picked, onPick, full }: ModPickerProps) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const found = families?.filter((f) => matches(query, `${f.name} ${f.tiers[0]!.text}`)) ?? [];

  const column = (side: Side, title: string) => {
    const rows = found.filter((f) => f.side === side);
    return (
      <div>
        <h3 class={s.columnTitle}>
          {title} <span class={s.num}>{rows.length}</span>
          <span class={s.weightHead}>Weight</span>
        </h3>
        <ul class={s.rows}>
          {rows.map((f, i) => {
            const isOpen = open === f.key || found.length === 1;
            const tier = picked?.get(f.key);
            const list = `${id}-${side}-${i}`;
            return (
              <li key={f.key}>
                <button type="button" class={cx(s.family, tier !== undefined && s.picked)} aria-expanded={isOpen} aria-controls={list} onClick={() => setOpen(isOpen ? null : f.key)}>
                  <span>
                    {f.name}
                    {tier !== undefined && <span class={s.note}>Picked, T{tier}</span>}
                    {f.from !== "rolls" && <span class={s.note}>{FROM[f.from]}</span>}
                  </span>
                  <span class={s.weight}>{f.from === "rolls" ? count(Math.round(f.tiers.reduce((a, t) => a + t.weight, 0))) : "–"}</span>
                </button>
                {isOpen && (
                  <ul id={list} class={cx(s.rows, s.tiers)}>
                    {f.tiers.map((t) => {
                      const low = t.level > ilvl;
                      return (
                        <li key={t.id}>
                          <button type="button" class={cx(s.tier, tier === t.tier && s.picked)} disabled={low || (full !== null && full !== undefined && tier === undefined)} onClick={() => onPick?.(f, t)}>
                            <span class={s.tierNo}>T{t.tier}</span>
                            <span>
                              {t.text}
                              {low && <span class={s.note}>Needs item level {t.level}</span>}
                            </span>
                            <span class={s.weight}>{t.weight > 0 ? count(Math.round(t.weight)) : "–"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div class={s.picker}>
      <SearchField label="Search this base's mods" value={query} onChange={setQuery} disabled={families === null} />
      {full && <p class={s.full}>{full}</p>}
      {families === null ? (
        <p class={s.quiet}>Loading the mods for this base</p>
      ) : found.length === 0 ? (
        <p class={s.quiet}>No mod on this base matches "{query}"</p>
      ) : (
        <div class={s.columns}>
          {column("prefix", "Prefixes")}
          {column("suffix", "Suffixes")}
        </div>
      )}
    </div>
  );
}
