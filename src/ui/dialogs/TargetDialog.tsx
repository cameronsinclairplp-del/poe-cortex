import { useMemo, useState } from "preact/hooks";
import { familyKey, type Family } from "../../craft/families.ts";
import { quickTargets } from "../../craft/quick.ts";
import { addPick, removePick, type Must, type Pick } from "../../craft/target.ts";
import { MAX_OPTIONS, MAX_PICKS } from "../../solver/model.ts";
import { Button, Dialog } from "../parts/controls.tsx";
import { ModPicker } from "../parts/picker.tsx";
import s from "./dialogs.module.css";

export interface TargetDialogProps {
  base: string;
  families: readonly Family[];
  ilvl: number;
  musts: readonly Must[];
  onSave: (musts: Must[]) => void;
  onClose: () => void;
}

/** Picks the target from the base's own mods. Nothing is solved until it is saved. */
export function TargetDialog({ base, families, ilvl, musts, onSave, onClose }: TargetDialogProps) {
  const [draft, setDraft] = useState<Must[]>([...musts]);
  /** The must-have the next pick can stand in for. null: a new one. */
  const [into, setInto] = useState<number | null>(null);
  const known = useMemo(() => new Map(families.map((f) => [f.key, f])), [families]);
  const picked = new Map(draft.flatMap((m) => m.options.map((o) => [familyKey(o), o.minTier] as const)));
  const quick = useMemo(() => quickTargets(families, ilvl), [families, ilvl]);
  const names = (m: Must): string => m.options.map((o) => known.get(familyKey(o))?.name ?? o.group).join(" or ");
  const total = draft.reduce((n, m) => n + m.options.length, 0);
  const full =
    total >= MAX_OPTIONS ? `${MAX_OPTIONS} mods is the most a target can name. Remove one to add another.`
    : into === null && draft.length >= MAX_PICKS ? `${MAX_PICKS} must-haves is the most. Remove one, or let a mod stand in for one you have.`
    : null;

  const setTier = (o: Pick, minTier: number): void => setDraft(addPick(draft, { ...o, minTier }));
  const remove = (o: Pick): void => {
    setDraft(removePick(draft, o.group));
    setInto(null);
  };

  return (
    <Dialog
      open wide title={`What the ${base} must have`} onClose={onClose} closeLabel="Cancel"
      actions={
        <Button variant="primary" size="md" disabled={draft.length === 0 && musts.length === 0} onClick={() => onSave(draft)}>
          {draft.length > 0 || musts.length === 0 ? "Use this target" : "Clear the target"}
        </Button>
      }
    >
      <div class={s.target}>
        <section aria-label="Must-haves">
          {draft.length === 0 ? (
            <>
              <p class={s.hint}>Open a mod, then choose the lowest tier you will take. Up to {MAX_PICKS} must-haves.</p>
              {quick.length > 0 && (
                <div class={s.quick}>
                  <p class={s.hint}>Or start from one of these, then change what you like.</p>
                  {quick.map((q) => (
                    <Button key={q.name} onClick={() => setDraft(q.musts)}>
                      {q.name}
                    </Button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <ol class={s.musts}>
              {draft.map((m, i) => (
                <li key={m.options[0]!.group} class={into === i ? s.into : undefined}>
                  {m.options.length > 1 && (
                    <label class={s.need}>
                      Any
                      <select value={m.need} onChange={(e) => setDraft(draft.map((x, k) => (k === i ? { ...x, need: Number(e.currentTarget.value) } : x)))}>
                        {m.options.map((_, k) => (
                          <option key={k} value={k + 1}>
                            {k + 1}
                          </option>
                        ))}
                      </select>
                      of these {m.options.length}
                    </label>
                  )}
                  <ul class={s.options}>
                    {m.options.map((o) => {
                      const f = known.get(familyKey(o));
                      const name = f?.name ?? o.group;
                      return (
                        <li key={o.group}>
                          <span class={s.optionName}>{name}</span>
                          <select aria-label={`Lowest tier of ${name}`} value={o.minTier} onChange={(e) => setTier(o, Number(e.currentTarget.value))}>
                            {[...new Map(f?.tiers.map((t) => [t.tier, t])).values()].map((t) => (
                              <option key={t.tier} value={t.tier} disabled={t.level > ilvl}>
                                {t.tier === 1 ? "T1" : `T${t.tier} or better`}
                                {t.level > ilvl ? `, needs level ${t.level}` : ""}
                              </option>
                            ))}
                          </select>
                          <Button variant="text" aria-label={`Remove ${name}`} onClick={() => remove(o)}>
                            Remove
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                  <Button variant="text" aria-pressed={into === i} onClick={() => setInto(into === i ? null : i)}>
                    {into === i ? "Done adding stand-ins" : "Let another mod stand in"}
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section aria-label="Mods this base can have">
          {into !== null && draft[into] && (
            <p class={s.adding} role="status">
              The next mod you pick can stand in for {names(draft[into])}
            </p>
          )}
          <ModPicker families={families} ilvl={ilvl} picked={picked} full={full} onPick={(f, t) => setDraft(addPick(draft, { group: f.group, side: f.side, type: f.type, minTier: t.tier }, into))} />
        </section>
      </div>
    </Dialog>
  );
}
