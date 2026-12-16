"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDownIcon } from "@/components/ui/Icon";
import type { Cue } from "@/lib/sound";

// Every dropdown in the app, one look: its options floating apart from each other over the page, no box round them —
// each on a background of its own, just behind it, of the page dimmed and blurred as the header's is (what's behind it
// still seen, softly, between and through them).

/** An option's own background: the page behind it dimmed and blurred, as the header's. */
export const FLOAT_BACKDROP = "bg-page/70 backdrop-blur-[3px]";
// An option's row: its text, and anything on its right (a note).
const OPTION_ROW = "flex w-full items-center justify-between gap-3 border px-3 py-1.5 text-left text-xs font-semibold transition-colors";
// The one picked (or lit from the keyboard): lit as the header's page tabs are.
const OPTION_LIT = "border-[var(--map-tag)] bg-[var(--map-tag)] text-[var(--map-tag-ink)]";
// The rest: each its edge a hairline, as the header's is, so it reads as its own over a bare page too.
const OPTION_UNLIT = `${FLOAT_BACKDROP} border-border text-ink-primary hover:border-ink-primary disabled:opacity-40 disabled:hover:border-border`;
/** How far a list is from what it drops from, and kept in from the screen's edges (px). */
const GAP = 6;
const MARGIN = 8;

/**
 * A dropdown's options, floating under (or, without the room, over) what it drops from (`anchor`) — drawn over the
 * whole page (into its body), so nothing it's in clips it or keeps its options from blurring what's behind them. At
 * least as wide as `anchor`, lined up with its `align` side, kept on the screen; as tall as there's room for (up to
 * `maxHeight`), then scrolled. Put away (`onClose`) by a tap anywhere but on it or `anchor`, or Escape. `takeFocus`: the picked option
 * (else the first) focused as it opens, the arrow keys moving through them — not for a list typed into (a combobox).
 */
export function FloatingList({
  anchor,
  open,
  onClose,
  children,
  align = "start",
  role = "listbox",
  label,
  id,
  takeFocus = true,
  maxHeight = 360,
}: {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "start" | "center" | "end";
  role?: "listbox" | "menu";
  label?: string;
  id?: string;
  takeFocus?: boolean;
  /** The most it's ever drawn (px), however much room there is — then scrolled. */
  maxHeight?: number;
}) {
  const list = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // Placed against its anchor, and again as the page scrolls or resizes, or its options change.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !anchor || !el) return;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      el.style.minWidth = `${Math.min(a.width, vw - 2 * MARGIN)}px`;
      el.style.maxWidth = `${vw - 2 * MARGIN}px`;
      const below = vh - a.bottom - GAP - MARGIN;
      const above = a.top - GAP - MARGIN;
      const down = below >= Math.min(el.scrollHeight, 200) || below >= above;
      el.style.maxHeight = `${Math.min(maxHeight, Math.max(80, down ? below : above))}px`;
      el.style.top = down ? `${a.bottom + GAP}px` : "";
      el.style.bottom = down ? "" : `${vh - a.top + GAP}px`;
      const w = el.offsetWidth;
      const left = align === "start" ? a.left : align === "end" ? a.right - w : a.left + a.width / 2 - w / 2;
      el.style.left = `${Math.max(MARGIN, Math.min(vw - MARGIN - w, left))}px`;
    };
    place();
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener("resize", soon);
    window.addEventListener("scroll", soon, true);
    const watch = new ResizeObserver(soon);
    watch.observe(el);
    watch.observe(anchor);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", soon);
      window.removeEventListener("scroll", soon, true);
      watch.disconnect();
    };
  }, [open, anchor, align, maxHeight]);

  // Opened with the picked option in the middle of the list, focused (when it takes focus).
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const picked = el.querySelector<HTMLElement>('[data-option][aria-selected="true"], [data-option][data-picked]');
    if (picked) el.scrollTop = picked.offsetTop - (el.clientHeight - picked.offsetHeight) / 2;
    if (takeFocus) (picked ?? el.querySelector<HTMLElement>("[data-option]:not(:disabled)"))?.focus({ preventScroll: true });
  }, [open, takeFocus]);

  // A finger dragging the list scrolls the list and nothing else: dragged on past its top or its bottom, or on a list
  // too short to scroll, the page under it isn't dragged along (as a phone's browser does, more so with its keyboard
  // up — its own scroll chaining, past what overscroll-behavior stops).
  useEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    let lastY = 0;
    const start = (e: TouchEvent) => {
      lastY = e.touches[0]?.clientY ?? 0;
    };
    const move = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? lastY;
      const down = y > lastY;
      lastY = y;
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((down && atTop) || (!down && atBottom)) e.preventDefault();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
    };
  }, [open]);

  // A tap anywhere else, or Escape, puts it away.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !anchor?.contains(t)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Focus back on what it dropped from, if it was in the list.
      if (list.current?.contains(document.activeElement)) (anchor?.querySelector<HTMLElement>("button, input") ?? anchor)?.focus();
      close.current();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key);
    };
  }, [open, anchor]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={list}
      id={id}
      role={role}
      aria-label={label}
      // Up and down through its options from the keyboard; Tab away puts it away.
      onKeyDown={(e) => {
        if (e.key === "Tab") return close.current();
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        const options = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-option]:not(:disabled)")];
        if (options.length === 0) return;
        e.preventDefault();
        const at = options.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? options.length - 1 : Math.max(0, Math.min(options.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
        options[next].focus();
        options[next].scrollIntoView({ block: "nearest" });
      }}
      className="fixed z-[70] flex w-max flex-col gap-1.5 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 [&>*]:animate-[dropdown_0.12s_ease-out]"
    >
      {children}
    </div>,
    document.body
  );
}

/**
 * One of a dropdown's options (see FloatingList): its own blurred backdrop just behind it, lit while it's the one
 * picked (`selected`) or lit from the keyboard (`lit`), anything on its right (`note`).
 */
export function FloatingOption({
  selected = false,
  lit = false,
  onSelect,
  children,
  note,
  role = "option",
  disabled = false,
  onPointerEnter,
  keepFocus = false,
  sound,
  className = "",
}: {
  selected?: boolean;
  lit?: boolean;
  onSelect: () => void;
  children: ReactNode;
  note?: ReactNode;
  role?: "option" | "menuitem";
  disabled?: boolean;
  onPointerEnter?: () => void;
  /** Leaves the focus where it is (a combobox's, in what's typed into) when it's pressed. */
  keepFocus?: boolean;
  /** Its own sound when pressed (see SoundEffects): "toggleOn" for one that adds something, "none" for none. */
  sound?: Cue | "none";
  className?: string;
}) {
  return (
    <button
      type="button"
      data-option
      data-sound={sound}
      data-picked={selected || undefined}
      role={role}
      aria-selected={role === "option" ? selected || lit : undefined}
      disabled={disabled}
      onPointerDown={keepFocus ? (e) => e.preventDefault() : undefined}
      onPointerEnter={onPointerEnter}
      onClick={onSelect}
      className={`${OPTION_ROW} ${selected || lit ? OPTION_LIT : OPTION_UNLIT} ${className}`}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {note != null && note !== "" ? <span className="shrink-0">{note}</span> : null}
    </button>
  );
}

/** A heading over some of a dropdown's options (or a word about them): small, on its own blurred backdrop. */
export function FloatingHeading({ children, className = "text-ink-muted" }: { children: ReactNode; className?: string }) {
  return <div className={`${FLOAT_BACKDROP} px-3 py-1 text-[0.625rem] font-bold uppercase tracking-wide ${className}`}>{children}</div>;
}

/** One of a Select's choices: what it reads, and (optionally) the heading it's under. */
export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  group?: string;
  /** Shown, but not to be picked. */
  disabled?: boolean;
  /** Its label's own look in the list (your own team's, lit). */
  className?: string;
}

/**
 * A choice of one from a few, in place of the browser's own select: a button reading the one picked (a small arrow
 * after it, unless `chevron` is off), dropping its options down as every dropdown in the app does (see FloatingList).
 * `className` styles the button as the select it stands in for was; `placeholder` reads while nothing's picked.
 */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  className = "",
  chevron = true,
  align = "start",
  placeholder,
  optionSound,
  autoOpen = false,
  "aria-label": ariaLabel,
}: {
  value: T | null;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  chevron?: boolean;
  align?: "start" | "center" | "end";
  placeholder?: string;
  /** Its options' own sound (see FloatingOption): "toggleOn" where picking one adds something. */
  optionSound?: Cue;
  /** Its options dropped down as soon as it's drawn (it's read then, not after) — for a choice to be made straight away. */
  autoOpen?: boolean;
  "aria-label"?: string;
}) {
  // (Dropped down from the start, where it's to be: its list placed under it once it's drawn.)
  const [open, setOpen] = useState(autoOpen);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const picked = options.find((o) => o.value === value);
  return (
    <>
      <button
        ref={setButton}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`inline-flex items-center justify-between gap-1 text-left ${className}`}
      >
        <span className="min-w-0 truncate">{picked?.label ?? placeholder ?? ""}</span>
        {chevron ? <ChevronDownIcon width={12} height={12} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden /> : null}
      </button>
      <FloatingList anchor={button} open={open} onClose={() => setOpen(false)} align={align} label={ariaLabel}>
        {options.map((o, i) => (
          <Fragment key={String(o.value)}>
            {o.group && o.group !== options[i - 1]?.group ? <FloatingHeading>{o.group}</FloatingHeading> : null}
            <FloatingOption
              selected={o.value === value}
              disabled={o.disabled}
              sound={o.value === "" ? undefined : optionSound}
              onSelect={() => {
                setOpen(false);
                button?.focus({ preventScroll: true });
                if (o.value !== value) onChange(o.value);
              }}
            >
              {o.className ? <span className={o.className}>{o.label}</span> : o.label}
            </FloatingOption>
          </Fragment>
        ))}
      </FloatingList>
    </>
  );
}
