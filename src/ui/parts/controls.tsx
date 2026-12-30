import type { ComponentChildren, JSX } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cx } from "../cx.ts";
import s from "./controls.module.css";

export interface ButtonProps extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "size" | "loading"> {
  variant?: "primary" | "quiet" | "text";
  size?: "sm" | "md";
  busy?: boolean;
}

export function Button({ variant = "quiet", size = "sm", busy = false, disabled, children, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} class={cx(s.button, s[variant], s[size], busy && s.busy)} disabled={disabled || busy} aria-busy={busy || undefined}>
      {children}
    </button>
  );
}

export interface NumberFieldProps {
  label: string;
  value: number | null;
  onChange?: (value: number | null) => void;
  disabled?: boolean;
  /** Why the value cannot be used. */
  invalid?: string;
  hideLabel?: boolean;
}

export function NumberField({ label, value, onChange, disabled, invalid, hideLabel }: NumberFieldProps) {
  const id = useId();
  const step = (e: KeyboardEvent): void => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const by = (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
    onChange?.(Math.max(0, (value ?? 0) + by));
  };
  const read = (e: JSX.TargetedEvent<HTMLInputElement>): void => {
    const digits = e.currentTarget.value.replace(/\D/g, "").slice(0, 6);
    e.currentTarget.value = digits;
    onChange?.(digits === "" ? null : Number(digits));
  };
  return (
    <span class={s.field}>
      <label for={id} class={hideLabel ? "sr-only" : s.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        class={s.number}
        inputMode="numeric"
        autocomplete="off"
        placeholder="0"
        value={value ?? ""}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${id}-why` : undefined}
        onInput={read}
        onKeyDown={step}
      />
      {invalid && (
        <span id={`${id}-why`} class={s.invalid}>
          {invalid}
        </span>
      )}
    </span>
  );
}

export interface SegmentedProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** A radio group. The browser's own radios bring the arrow keys. */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset class={s.segmented}>
      <legend class="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.value} class={s.segment}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Opens on hover and on focus. Escape closes it. Drawn at the top of the page so no panel clips it. */
export function Tooltip({ text, children, class: cls }: { text: ComponentChildren; children: ComponentChildren; class?: string }) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open || !anchor.current || !pop.current) return;
    const a = anchor.current.getBoundingClientRect();
    const p = pop.current.getBoundingClientRect();
    const x = Math.min(innerWidth - p.width - 8, Math.max(8, a.left));
    const below = a.bottom + 8 + p.height < innerHeight;
    pop.current.style.transform = `translate(${Math.round(x)}px, ${Math.round(below ? a.bottom + 8 : a.top - 8 - p.height)}px)`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);
  return (
    <span
      ref={anchor}
      class={cx(s.anchor, cls)}
      tabIndex={0}
      aria-describedby={open ? id : undefined}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open &&
        createPortal(
          <span ref={pop} id={id} role="tooltip" class={s.tooltip}>
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

export function Dialog({ open, title, onClose, children, actions }: { open: boolean; title: string; onClose: () => void; children: ComponentChildren; actions?: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} class={s.dialog} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div class={s.dialogBody}>
        <h2 id={id} class={s.dialogTitle}>
          {title}
        </h2>
        {children}
        <div class={s.dialogActions}>
          {actions}
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </dialog>
  );
}

const TOAST_MS = 6_000;

export function Toast({ message, onGone }: { message: string | null; onGone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onGone, TOAST_MS);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <div role="status" class={s.toasts}>
      {message && <p class={s.toast}>{message}</p>}
    </div>
  );
}
