import { useId, useState } from "preact/hooks";
import { count, cx } from "../cx.ts";
import { Button } from "./controls.tsx";
import { SlotPips, type Slot } from "./readouts.tsx";
import s from "./item.module.css";

export type Side = "prefix" | "suffix";

export interface ModView {
  side: Side;
  text: string;
  tier: number | null;
  standing: "wanted" | "junk" | "plain";
  flags?: readonly ("crafted" | "fractured" | "locked")[];
  /** Why no method here can roll it. */
  outOfReach?: string;
}

export interface ItemView {
  name: string;
  base: string;
  ilvl: number;
  rarity: "Normal" | "Magic" | "Rare";
  mods: readonly ModView[];
  prefixes: readonly Slot[];
  suffixes: readonly Slot[];
}

export interface PasteZoneProps {
  onPaste?: (text: string) => void;
  onImport?: () => void;
  error?: string | null;
  compact?: boolean;
}

export function PasteZone({ onPaste, onImport, error, compact }: PasteZoneProps) {
  const id = useId();
  return (
    <div class={s.paste}>
      <label for={id} class={s.pasteLabel}>
        {compact ? "Paste the item again after each step" : "Copy an item with Ctrl+Alt+C, then paste it here"}
      </label>
      <textarea
        id={id}
        class={cx(s.pasteBox, compact && s.compact)}
        spellcheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onPaste={(e) => {
          e.preventDefault();
          onPaste?.(e.clipboardData?.getData("text/plain") ?? "");
        }}
      />
      {error && (
        <p id={`${id}-error`} class={s.pasteError}>
          {error}
        </p>
      )}
      {onImport && (
        <Button variant="text" onClick={onImport}>
          Import a Path of Building target
        </Button>
      )}
    </div>
  );
}

export function ModRow({ mod }: { mod: ModView }) {
  return (
    <li class={cx(s.mod, s[mod.standing])}>
      <span class={s.side} title={mod.side === "prefix" ? "Prefix" : "Suffix"}>
        {mod.side === "prefix" ? "P" : "S"}
      </span>
      <span class={s.modText}>
        {mod.text}
        {mod.standing === "wanted" && <span class="sr-only">, wanted</span>}
        {mod.flags?.map((f) => (
          <span key={f} class={s.flag}>
            {f}
          </span>
        ))}
        {mod.outOfReach && <span class={s.reach}>{mod.outOfReach}</span>}
      </span>
      {mod.tier !== null && <span class={s.tier}>T{mod.tier}</span>}
    </li>
  );
}

export function ItemCard({ item }: { item: ItemView }) {
  return (
    <div class={s.item}>
      <div>
        <p class={s.itemName}>{item.name}</p>
        <p class={s.itemBase}>
          {item.rarity} {item.base}, item level <span class={s.num}>{item.ilvl}</span>
        </p>
      </div>
      <SlotPips prefixes={item.prefixes} suffixes={item.suffixes} />
      <ul class={s.mods}>
        {item.mods.map((m) => (
          <ModRow key={m.text} mod={m} />
        ))}
      </ul>
    </div>
  );
}

export interface TargetView {
  id: string;
  /** One mod, or the ones that can stand in for each other. */
  mods: readonly string[];
  /** How many of `mods` are needed when there is more than one. */
  need: number;
  minTier: number;
  met: boolean;
  overCap?: string;
}

export function TargetPick({ pick, onRemove }: { pick: TargetView; onRemove?: (id: string) => void }) {
  const name = pick.mods.length > 1 ? `Any ${pick.need} of ${pick.mods.join(", ")}` : pick.mods[0]!;
  return (
    <li class={cx(s.pick, pick.overCap && s.over)}>
      <span class={cx(s.met, pick.met && s.isMet)} aria-hidden="true" />
      <span class={s.pickName}>
        {name}
        <span class="sr-only">{pick.met ? ", on the item" : ", not on the item"}</span>
        {pick.overCap && <span class={s.reason}>{pick.overCap}</span>}
      </span>
      <span class={s.lowest}>
        <span class={s.num}>T{pick.minTier}</span>
        {pick.minTier > 1 && " or better"}
      </span>
      {onRemove && (
        <button type="button" class={s.remove} aria-label={`Remove ${name}`} onClick={() => onRemove(pick.id)}>
          <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
            <path d="M1 1l6 6M7 1L1 7" />
          </svg>
        </button>
      )}
    </li>
  );
}

export function TargetList({ picks, onRemove }: { picks: readonly TargetView[]; onRemove?: (id: string) => void }) {
  return (
    <ul class={s.picks}>
      {picks.map((p) => (
        <TargetPick key={p.id} pick={p} {...(onRemove ? { onRemove } : {})} />
      ))}
    </ul>
  );
}

export interface PickerMod {
  id: string;
  side: Side;
  text: string;
  tier: number;
  weight: number;
}

/** The base's own mods in two columns. `mods` is null while the class file loads. */
export function ModPicker({ mods, onPick }: { mods: readonly PickerMod[] | null; onPick?: (m: PickerMod) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = mods?.filter((m) => words.every((w) => m.text.toLowerCase().includes(w))) ?? [];
  const column = (side: Side, title: string) => {
    const rows = found.filter((m) => m.side === side);
    return (
      <div>
        <h3 class={s.columnTitle}>
          {title} <span class={s.num}>{rows.length}</span>
        </h3>
        <ul class={s.pickerRows}>
          {rows.map((m) => (
            <li key={m.id}>
              <button type="button" class={s.pickerRow} onClick={() => onPick?.(m)}>
                <span>{m.text}</span>
                <span class={s.tier}>T{m.tier}</span>
                <span class={s.weight}>
                  {count(m.weight)}
                  <span class="sr-only"> weight</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <div class={s.picker}>
      <label for={id} class={s.pasteLabel}>
        Search this base's mods
      </label>
      <input id={id} type="search" class={s.search} value={query} disabled={mods === null} onInput={(e) => setQuery(e.currentTarget.value)} />
      {mods === null ? (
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
