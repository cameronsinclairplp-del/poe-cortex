import { useEffect, useRef, useState } from "preact/hooks";
import type { Subject } from "../../craft/plan.ts";
import { baseOf, BuildError, classOf, decodeBuild, rareItems, readMods, type BuildItem, type ReadItem } from "../../craft/pob.ts";
import { addPick, type Must } from "../../craft/target.ts";
import { loadIndex, loadPoolFile } from "../../data/load.ts";
import type { DataIndex } from "../../engine/types.ts";
import { MAX_PICKS } from "../../solver/model.ts";
import { Button, Check, Dialog } from "../parts/controls.tsx";
import s from "./dialogs.module.css";

/** The level of a base when the build does not say. High enough for every tier. */
const TOP_LEVEL = 86;

export interface BuildDialogProps {
  /** A code pasted before the dialog was open. */
  code?: string | undefined;
  /** The item in hand, kept as the start when it is the same base. */
  subject: Subject | null;
  onUse: (start: Subject, musts: Must[]) => void;
  onClose: () => void;
}

interface Chosen {
  item: BuildItem;
  start: Subject;
  read: ReadItem;
}

/** Path of Building import: the code, then the build's rare items, then the mods to ask for. */
export function BuildDialog({ code, subject, onUse, onClose }: BuildDialogProps) {
  const [found, setFound] = useState<{ index: DataIndex; items: BuildItem[] } | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [ticked, setTicked] = useState<readonly number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLParagraphElement>(null);

  const attempt = async (job: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const read = (text: string): Promise<void> =>
    attempt(async () => {
      if (/^\s*https?:\/\//.test(text)) throw new BuildError("Cortex reads the code, not a link. Open the link, copy the Path of Building code from the page, and paste that.");
      const items = rareItems(await decodeBuild(text));
      if (items.length === 0) throw new BuildError("That build has no rare items. Add one in Path of Building, or pick the mods by hand.");
      setFound({ index: await loadIndex(), items });
    });

  const choose = (item: BuildItem, itemClass: string): Promise<void> =>
    attempt(async () => {
      const file = await loadPoolFile(itemClass);
      const base = baseOf(item, file)!;
      const start = subject && subject.base.id === base.id ? subject : { file, base, ilvl: item.ilvl ?? TOP_LEVEL, pasted: null };
      setTicked([]);
      setChosen({ item, start, read: readMods(item, file, base) });
    });

  useEffect(() => {
    if (code) void read(code);
  }, [code]);
  // A new step begins at its first line, for the eye and for a screen reader.
  useEffect(() => {
    if (found) top.current?.focus();
  }, [found, chosen]);

  const use = (): void => {
    const picks = ticked.map((i) => chosen!.read.mods[i]!.pick!);
    onUse(chosen!.start, picks.reduce<Must[]>((m, p) => addPick(m, p), []));
  };

  return (
    <Dialog
      open wide={found !== null} title={chosen ? `${chosen.item.name}, ${chosen.item.baseName}` : "Import from Path of Building"} onClose={onClose} closeLabel="Cancel"
      actions={
        <>
          {chosen && (
            <Button size="md" onClick={() => setChosen(null)}>
              Back to the build
            </Button>
          )}
          {chosen && (
            <Button variant="primary" size="md" disabled={ticked.length === 0} onClick={use}>
              Use {ticked.length === 1 ? "this mod" : "these mods"} as the target
            </Button>
          )}
        </>
      }
    >
      {!found && (
        <div class={s.code}>
          <label for="build-code">In Path of Building, choose Import/Export Build, then Generate, then Copy. Paste the code here</label>
          <textarea
            id="build-code" data-first spellcheck={false} aria-invalid={error ? true : undefined} aria-describedby={error ? "build-error" : undefined}
            onPaste={(e) => {
              e.preventDefault();
              void read(e.clipboardData?.getData("text/plain") ?? "");
            }}
          />
        </div>
      )}
      {error && (
        <p id="build-error" class={s.error}>
          {error}
        </p>
      )}
      {busy && <p class={s.hint}>Reading</p>}

      {found && !chosen && (
        <>
          <p ref={top} tabIndex={-1} class={s.hint}>
            Which item are you crafting?
          </p>
          <ul class={s.items}>
            {found.items.map((i) => {
              const itemClass = classOf(i, found.index);
              return (
                <li key={i.id}>
                  <button type="button" class={s.itemRow} disabled={itemClass === null || busy} onClick={() => void choose(i, itemClass!)}>
                    <span class={s.slot}>{i.slot ?? "Not worn"}</span>
                    <span>{i.name}</span>
                    <span class={s.slot}>{itemClass === null ? `${i.baseName}, not covered yet` : i.baseName}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {chosen && (
        <>
          <p ref={top} tabIndex={-1} class={s.hint}>
            Tick up to {MAX_PICKS} must-haves. Each tier is the one whose range holds the build's value, or better.
          </p>
          <div class={s.reads}>
            {chosen.read.mods.map((m, i) => {
              const on = ticked.includes(i);
              return (
                <Check
                  key={i} checked={on} disabled={m.pick === null || (!on && ticked.length >= MAX_PICKS)}
                  label={
                    <>
                      <span class={s.tier}>{m.pick ? `T${m.pick.minTier}` : "–"}</span>
                      {m.text}
                    </>
                  }
                  note={m.why ?? undefined}
                  onChange={(c) => setTicked(c ? [...ticked, i] : ticked.filter((x) => x !== i))}
                />
              );
            })}
          </div>
          {chosen.read.unread.length > 0 && <p class={s.warn}>No mod in the data gives: {chosen.read.unread.join(", ")}</p>}
          {chosen.read.unsure && <p class={s.warn}>These lines fit more than one set of mods. This is the likeliest, so check the tiers.</p>}
          <p class={s.hint}>{chosen.start.pasted ? `Starts from the ${chosen.start.base.name} you pasted.` : `Starts from a fresh ${chosen.start.base.name}, item level ${chosen.start.ilvl}. Paste your own to start from that.`}</p>
        </>
      )}
    </Dialog>
  );
}
