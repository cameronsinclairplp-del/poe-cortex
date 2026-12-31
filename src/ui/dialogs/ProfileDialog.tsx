import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Subject } from "../../craft/plan.ts";
import { loadPoolFile, PATCH } from "../../data/load.ts";
import { benchOptions } from "../../engine/craft.ts";
import { currencyName, ORBS } from "../../engine/currency.ts";
import { fossilsFor, RESONATORS } from "../../engine/fossil.ts";
import type { PoolFile } from "../../engine/types.ts";
import { readProfile, writeProfile, type Profile } from "../../profile/profile.ts";
import { MAX_FOSSILS } from "../../solver/model.ts";
import { UNCONFIRMED } from "../../solver/unconfirmed.ts";
import { BENCH_PLACES, mapLevel, TOP_TIER, unlockOf } from "../../sourcing/sourcing.ts";
import { BUILDERS } from "../../stream/events.ts";
import { ROLE_NAMES } from "../../stream/view.ts";
import { count } from "../cx.ts";
import { Button, Check, Dialog, matches, NumberField, SearchField, SegmentedControl } from "../parts/controls.tsx";
import s from "./dialogs.module.css";

export interface ProfileDialogProps {
  profile: Profile;
  subject: Subject | null;
  /** false: the browser would not keep the last change. */
  kept: boolean;
  onChange: (p: Profile) => void;
  onClose: () => void;
}

const FILE_NAME = "cortex-profile.json";
const tierOk = (n: number | null): n is number => n !== null && n >= 1 && n <= TOP_TIER;

type Pane = "stash" | "bench" | "ways";

const toggled = <T,>(list: readonly T[], x: T, on: boolean): T[] => (on ? [...list.filter((y) => y !== x), x] : list.filter((y) => y !== x));

/** Everything the solver can spend, orbs first. */
function ingredients(file: PoolFile): string[] {
  const bench = benchOptions(file).flatMap((o) => Object.keys(o.cost).map(currencyName));
  return [...new Set([...Object.values(ORBS), ...bench, ...RESONATORS.slice(0, MAX_FOSSILS), ...fossilsFor(file).map((f) => f.name).sort(), ...file.essences.map((e) => e.name)])];
}

export function ProfileDialog({ profile, subject, kept, onChange, onClose }: ProfileDialogProps) {
  const [pane, setPane] = useState<Pane>("stash");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [any, setAny] = useState<PoolFile | null>(null);
  const [tier, setTier] = useState<number | null>(profile.mapTier);
  useEffect(() => setTier(profile.mapTier), [profile.mapTier]);
  const picker = useRef<HTMLInputElement>(null);
  const file = subject?.file ?? any;
  useEffect(() => {
    // Any class file lists the same currency. One is enough to fill the page before there is an item.
    if (!subject) loadPoolFile("Body Armour").then(setAny, (e: Error) => setNote({ text: e.message, bad: true }));
  }, [subject]);
  const names = useMemo(() => (file ? ingredients(file) : []), [file]);
  const unplaced = useMemo(() => file?.crafted_mods.filter((m) => unlockOf(m.id) === null) ?? [], [file]);
  const set = (change: Partial<Profile>): void => onChange({ ...profile, ...change });
  const change = (p: Pane): void => {
    setPane(p);
    setQuery("");
  };

  const save = (): void => {
    const url = URL.createObjectURL(new Blob([writeProfile(profile)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = FILE_NAME;
    a.click();
    URL.revokeObjectURL(url);
    setNote({ text: `Saved as ${FILE_NAME}`, bad: false });
  };
  const load = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    const read = readProfile(await f.text());
    if ("error" in read) return setNote({ text: read.error, bad: true });
    onChange(read.profile);
    setNote({ text: `Imported ${f.name}. It replaced what was here`, bad: false });
  };

  return (
    <Dialog
      open wide title="Your profile" onClose={onClose} closeLabel="Done"
    >
      <div class={s.profileTop}>
        <SegmentedControl
          label="Part of the profile" value={pane} onChange={change}
          options={[
            { value: "stash", label: "Stash" },
            { value: "bench", label: "Crafting bench" },
            { value: "ways", label: "How you craft" },
          ]}
        />
        <p role="status" class={note?.bad || !kept ? s.error : s.hint}>
          {note?.text ?? (kept ? "Kept in this browser only" : "This browser would not save the last change. Export it to keep it")}
        </p>
        <div class={s.files}>
          <Button variant="text" onClick={() => picker.current?.click()}>
            Import
          </Button>
          <Button variant="text" onClick={save}>
            Export
          </Button>
          <input ref={picker} type="file" aria-label="Profile file" accept="application/json,.json" hidden onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
        </div>
      </div>

      {pane === "stash" && (
        <>
          <SearchField label="Search currency, fossils and essences" value={query} onChange={setQuery} />
          <table class={s.stash}>
            <thead>
              <tr>
                <th scope="col">Ingredient</th>
                <th scope="col">How many you will spend</th>
                <th scope="col">Never use it</th>
              </tr>
            </thead>
            <tbody>
              {subject && matches(query, `Spare ${subject.base.name}`) && (
                <tr>
                  <th scope="row">Spare {subject.base.name}</th>
                  <td>
                    <NumberField hideLabel label={`Spare ${subject.base.name}, how many you will spend`} value={profile.bases[subject.base.id] ?? null} onChange={(n) => set({ bases: withCount(profile.bases, subject.base.id, n) })} />
                  </td>
                  <td />
                </tr>
              )}
              {names.filter((n) => matches(query, n)).map((n) => {
                const off = profile.off.includes(n);
                return (
                  <tr key={n}>
                    <th scope="row">{n}</th>
                    <td>
                      <NumberField hideLabel label={`${n}, how many you will spend`} value={profile.counts[n] ?? null} disabled={off} onChange={(c) => set({ counts: withCount(profile.counts, n, c) })} />
                    </td>
                    <td>
                      <label class={s.boxCell}>
                        <input type="checkbox" class={s.box} aria-label={`Never use ${n}`} checked={off} onChange={(e) => set({ off: toggled(profile.off, n, e.currentTarget.checked) })} />
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {pane === "bench" && (
        <>
          <p class={s.lead}>Tick what you have not unlocked yet. Those crafts are left out of every route.</p>
          <SearchField label="Search places and crafts" value={query} onChange={setQuery} />
          <div class={s.checks}>
            {BENCH_PLACES.filter((p) => p !== "Default" && matches(query, p)).map((p) => (
              <Check key={p} label={p} checked={profile.benchLocked.includes(p)} onChange={(on) => set({ benchLocked: toggled(profile.benchLocked, p, on) })} />
            ))}
          </div>
          {unplaced.length > 0 && (
            <>
              <h3 class={s.subhead}>{subject ? `Crafts for ${subject.file.item_class}` : "Body armour crafts"} with no known place</h3>
              <div class={s.checks}>
                {unplaced.filter((m) => matches(query, m.text)).map((m) => (
                  <Check key={m.id} label={m.text.replace(/\n/g, " and ")} checked={profile.craftsLocked.includes(m.id)} onChange={(on) => set({ craftsLocked: toggled(profile.craftsLocked, m.id, on) })} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {pane === "ways" && (
        <div class={s.ways}>
          <section>
            <h3 class={s.subhead}>Where you are</h3>
            <NumberField
              label="Highest map tier you run" value={tier} onChange={(n) => { setTier(n); if (tierOk(n)) set({ mapTier: n }); }}
              {...(tierOk(tier) ? {} : { invalid: `Map tiers run from 1 to ${TOP_TIER}` })}
            />
            <p class={s.hint}>Tier {profile.mapTier} maps are level {mapLevel(profile.mapTier)}. A fresh base starts at that item level.</p>
          </section>
          <section>
            <h3 class={s.subhead}>Patience</h3>
            <SegmentedControl
              label="Patience" value={profile.patience} onChange={(patience) => set({ patience })}
              options={[
                { value: "quick", label: "Fewer clicks" },
                { value: "normal", label: "Balanced" },
                { value: "patient", label: "Least currency" },
              ]}
            />
          </section>
          <section>
            <h3 class={s.subhead}>Methods to use</h3>
            {BUILDERS.map((b) => (
              <Check key={b} label={ROLE_NAMES[b]} checked={!profile.methodsOff.includes(b)} onChange={(on) => set({ methodsOff: toggled(profile.methodsOff, b, !on) })} />
            ))}
          </section>
          <section>
            <h3 class={s.subhead}>Moves not confirmed for {PATCH}</h3>
            <p class={s.hint}>Off until someone checks them in game. Switch one on and the route may use it, with a flag.</p>
            {UNCONFIRMED.map((u) => (
              <Check
                key={u.name} label={u.name} checked={u.id !== null && profile.allow.includes(u.id)} disabled={u.id === null}
                note={u.id === null ? `Cannot be switched on. ${u.rule}` : `Off: not confirmed for ${PATCH}. If on: ${u.rule.charAt(0).toLowerCase()}${u.rule.slice(1)}`}
                onChange={(on) => set({ allow: toggled(profile.allow, u.id!, on) })}
              />
            ))}
          </section>
          <section>
            <h3 class={s.subhead}>The show</h3>
            <Check label="Skip the replay" note="Goes straight to the settled plan" checked={profile.skipReplay} onChange={(skipReplay) => set({ skipReplay })} />
          </section>
        </div>
      )}
      {pane === "stash" && names.length > 0 && <p class={s.hint}>{count(names.length)} ingredients. The planner only asks about the ones a route uses.</p>}
    </Dialog>
  );
}

/** Clearing a count takes it out, so it reads as not entered and not as none. */
export function withCount(counts: Record<string, number>, name: string, n: number | null): Record<string, number> {
  const { [name]: _, ...rest } = counts;
  return n === null ? rest : { ...rest, [name]: n };
}
