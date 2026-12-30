// What is on the bench: the item, the target and the profile, and the solve they add up to.

import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { familiesOf } from "../craft/families.ts";
import { itemView, requestFor, subjectFromPaste, targetViews, type Subject } from "../craft/plan.ts";
import { loadSession, saveSession, type ItemFrom } from "../craft/session.ts";
import { carryOver, type Must } from "../craft/target.ts";
import { dateOf, loadIndex, loadOtherMods, loadPoolFile, loadPrices } from "../data/load.ts";
import type { PriceSnapshot } from "../prices/types.ts";
import { loadProfile, saveProfile, solveOptions, type Profile } from "../profile/profile.ts";
import { SPARE_BASE } from "../solver/model.ts";
import type { StashView } from "./parts/stash.tsx";
import { useSolve } from "./useSolve.ts";

const FILES = { index: loadIndex, pool: loadPoolFile, other: loadOtherMods };
/** How long to wait after the last key before solving again. */
const TYPING_MS = 700;

const many = (n: number): string => (n === 1 ? "1 mod" : `${n} mods`);
const mods = (musts: readonly Must[]): number => musts.reduce((n, m) => n + m.options.length, 0);

/** `hold` waits with solving again while a dialog that changes the profile is open. */
export function usePlanner(hold: boolean) {
  const [dates, setDates] = useState<{ data: string; prices: string } | null>(null);
  const [prices, setPrices] = useState<PriceSnapshot | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [musts, setMusts] = useState<readonly Must[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [profile, setProfile] = useState(() => loadProfile(localStorage));
  const [kept, setKept] = useState(true);
  const [settled, setSettled] = useState(profile);
  const from = useRef<ItemFrom | null>(null);
  const target = useRef(musts);
  const paste = useRef(0);

  /** Puts an item on the bench. A target already picked comes along where the new base can hold it. */
  const start = useCallback((next: Subject, source: ItemFrom, wanted: readonly Must[] = target.current): void => {
    const moved = carryOver(wanted, familiesOf(next.file, next.base));
    const lost = mods(wanted) - mods(moved);
    from.current = source;
    target.current = moved;
    setSubject(next);
    setMusts(moved);
    setError(null);
    setNote(lost > 0 ? `${next.base.name} cannot have ${many(lost)} of your target, so ${lost === 1 ? "it was" : "they were"} taken out` : null);
  }, []);

  const pasteItem = useCallback(async (text: string): Promise<void> => {
    const mine = ++paste.current;
    try {
      const next = await subjectFromPaste(text, FILES);
      // A later paste wins, whichever file loads first.
      if (mine === paste.current) start(next, { paste: text });
    } catch (e) {
      if (mine === paste.current) setError((e as Error).message);
    }
  }, []);

  const setTarget = useCallback((next: readonly Must[]): void => {
    target.current = next;
    setMusts(next);
  }, []);

  useEffect(() => {
    Promise.all([loadIndex(), loadPrices()]).then(([index, p]) => {
      setPrices(p);
      setDates({ data: dateOf(index.generated), prices: dateOf(p.generated) });
    }, (e: Error) => setError(e.message));

    const was = loadSession(localStorage);
    target.current = was.musts;
    if (was.item && "paste" in was.item) void pasteItem(was.item.paste);
    else if (was.item) {
      const { itemClass, baseId, ilvl } = was.item;
      loadPoolFile(itemClass).then((file) => {
        const base = file.bases.find((b) => b.id === baseId);
        if (base && paste.current === 0) start({ file, base, ilvl, pasted: null }, was.item!);
      }, (e: Error) => setError(e.message));
    }
  }, []);

  useEffect(() => {
    if (subject) saveSession(localStorage, { item: from.current, musts: [...musts] });
  }, [subject, musts]);

  const changeProfile = useCallback((p: Profile): void => {
    setProfile(p);
    setKept(saveProfile(localStorage, p));
  }, []);
  useEffect(() => {
    if (hold || profile === settled) return;
    const wait = setTimeout(() => setSettled(profile), TYPING_MS);
    return () => clearTimeout(wait);
  }, [profile, hold]);

  // Only what a solve reads starts a new one.
  const asks = subject ? JSON.stringify(solveOptions(settled, subject.base.id)) : "";
  const req = useMemo(() => (subject && prices ? requestFor(subject, musts, settled, prices) : null), [subject, musts, prices, asks]);
  const { player, status } = useSolve(req);

  const families = useMemo(() => (subject ? familiesOf(subject.file, subject.base) : null), [subject?.file, subject?.base]);
  const item = useMemo(() => subject && itemView(subject, musts), [subject, musts]);
  const targets = useMemo(() => targetViews(musts, families ?? [], subject), [musts, families, subject]);

  // While a new solve runs the rows stay, so a count can be typed without its field going away.
  // `last` is the needs list still up from the craft before.
  const rows = useRef<{ of: unknown; last: unknown; names: string[]; need: Map<string, number | null> }>({ of: null, last: null, names: [], need: new Map() });
  const craft = useMemo(() => ({}), [musts, subject?.base]);
  const needs = player.now.value.needs;
  if (rows.current.of !== craft) rows.current = { of: craft, last: needs, names: [], need: new Map() };
  if (needs.length > 0 && needs !== rows.current.last) {
    const now = needs.map((n) => n.ingredient);
    rows.current.names = [...rows.current.names.filter((n) => now.includes(n)), ...now.filter((n) => !rows.current.names.includes(n))];
    rows.current.need = new Map(needs.map((n) => [n.ingredient, n.typical]));
  }
  const haveOf = (name: string): number | null => (name === SPARE_BASE ? profile.bases[subject?.base.id ?? ""] : profile.counts[name]) ?? null;
  const stash = rows.current.names.map((ingredient): StashView => ({ ingredient, have: haveOf(ingredient), need: rows.current.need.get(ingredient) ?? null }));

  return {
    player, status, dates, subject, families, musts, item, targets, stash, profile, kept, error, note,
    pasteItem, start, setTarget, changeProfile,
    removeTarget: (id: string): void => setTarget(musts.filter((m) => m.options[0]!.group !== id)),
    clearNote: useCallback(() => setNote(null), []),
  };
}
