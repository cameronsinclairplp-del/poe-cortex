import { useEffect, useState } from "preact/hooks";
import type { Subject } from "../craft/plan.ts";
import type { Must } from "../craft/target.ts";
import { LEAGUE, PATCH } from "../data/load.ts";
import { SPARE_BASE } from "../solver/model.ts";
import type { SwarmStats } from "../swarm/swarm.ts";
import { count } from "./cx.ts";
import { BaseDialog } from "./dialogs/BaseDialog.tsx";
import { BuildDialog } from "./dialogs/BuildDialog.tsx";
import { ProfileDialog, withCount } from "./dialogs/ProfileDialog.tsx";
import { TargetDialog } from "./dialogs/TargetDialog.tsx";
import { MainScreen } from "./MainScreen.tsx";
import { Toast } from "./parts/controls.tsx";
import { usePlanner } from "./usePlanner.ts";
import { useUpdate } from "./useUpdate.ts";
import s from "./App.module.css";

type Open = "target" | "build" | "base" | "profile";

/** The item level a fresh base starts at when nothing says otherwise. High enough for every tier. */
const FRESH_ILVL = 86;
const showSpeed = new URLSearchParams(location.search).has("fps");

/** A Path of Building code, or a link to one. An item from the game always starts with its class. */
const isBuild = (text: string): boolean => /^\s*https?:\/\//.test(text) || (text.trim().length > 200 && /^[\w+/=-]+$/.test(text.replace(/\s+/g, "")));

export function App() {
  const [open, setOpen] = useState<Open | null>(null);
  const [code, setCode] = useState<string | undefined>();
  const [stats, setStats] = useState<SwarmStats | null>(null);
  const p = usePlanner(open === "profile");
  const { subject, profile } = p;
  const update = useUpdate();
  const close = (): void => {
    setOpen(null);
    setCode(undefined);
  };

  const take = (text: string): void => {
    if (!isBuild(text)) return void p.pasteItem(text);
    setCode(text);
    setOpen("build");
  };
  // Pasting works anywhere on the page, except into a field or while a dialog is open.
  useEffect(() => {
    if (open) return;
    const on = (e: ClipboardEvent): void => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest("input, textarea, select"))) return;
      e.preventDefault();
      take(e.clipboardData?.getData("text/plain") ?? "");
    };
    document.addEventListener("paste", on);
    return () => document.removeEventListener("paste", on);
  }, [open]);

  const begin = (next: Subject, musts?: Must[]): void => {
    if (next === subject) p.setTarget(musts ?? p.musts);
    else p.start(next, { baseId: next.base.id, itemClass: next.file.item_class, ilvl: next.ilvl }, musts);
    close();
  };

  return (
    <>
      <MainScreen
        player={p.player} status={p.status} league={LEAGUE} patch={PATCH} dataDate={p.dates?.data ?? null} priceDate={p.dates?.prices ?? null}
        item={p.item} itemError={p.error} target={p.targets} stash={p.stash} skipReplay={profile.skipReplay}
        onPaste={take} onFresh={() => setOpen("base")} onImport={() => setOpen("build")} onProfile={() => setOpen("profile")}
        {...(subject ? { onTarget: () => setOpen("target") } : {})} onRemoveTarget={p.removeTarget}
        onStash={(name, n) => p.changeProfile(name === SPARE_BASE && subject ? { ...profile, bases: withCount(profile.bases, subject.base.id, n) } : { ...profile, counts: withCount(profile.counts, name, n) })}
        {...(update ? { onUpdate: update } : {})} {...(showSpeed ? { onStats: setStats } : {})}
      />
      {open === "target" && subject && p.families && (
        <TargetDialog base={subject.base.name} families={p.families} ilvl={subject.ilvl} musts={p.musts} onClose={close} onSave={(m) => { p.setTarget(m); close(); }} />
      )}
      {open === "build" && <BuildDialog code={code} subject={subject} onUse={begin} onClose={close} />}
      {open === "base" && <BaseDialog ilvl={subject?.ilvl ?? FRESH_ILVL} onClose={close} onUse={(file, base, ilvl) => begin({ file, base, ilvl, pasted: null })} />}
      {open === "profile" && <ProfileDialog profile={profile} subject={subject} kept={p.kept} onChange={p.changeProfile} onClose={close} />}
      <Toast message={p.note} onGone={p.clearNote} />
      {stats && (
        <p class={s.fps}>
          {(1000 / stats.frameMs).toFixed(0)} frames a second, {count(stats.drawn)} of {count(stats.lights)} lights
        </p>
      )}
    </>
  );
}
