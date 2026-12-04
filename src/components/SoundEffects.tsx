"use client";

import { useEffect } from "react";
import { Cue, playSound, unlockSound } from "@/lib/sound";

/** What can be pressed: whatever's under a finger, its sound's picked from the nearest of these. (Not a label: a
 * click on one clicks its checkbox too, which sounds itself.) */
const PRESSABLE =
  'button, a[href], summary, select, input[type="checkbox"], input[type="radio"], [role="button"], [role="radio"], [role="tab"], [role="switch"], [role="checkbox"], [role="option"], [role="menuitem"]';

/** The pressable thing at `target`, if any — not one that's asked for no sound (data-sound="none", it or round it). */
function pressable(target: EventTarget | null): HTMLElement | SVGElement | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-sound="none"]')) return null;
  const el = target.closest(PRESSABLE);
  return el instanceof HTMLElement || el instanceof SVGElement ? el : null;
}

/** The sound pressing `el` makes: its own (data-sound), off for something switched off, a switch's way, a link's to
 * another page, or a button's. */
function cueFor(el: HTMLElement | SVGElement): Cue {
  const own = el.getAttribute("data-sound");
  if (own) return own as Cue;
  if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return "dud";
  // A switch, by the way it's about to go.
  const state = el.getAttribute("aria-pressed") ?? el.getAttribute("aria-checked");
  const input = el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? el : null;
  const role = el.getAttribute("role");
  if (role === "radio" || input?.type === "radio") return state === "true" || input?.checked ? "tap" : "toggleOn";
  if (state === "true" || state === "false" || input) return state === "true" || input?.checked ? "toggleOff" : "toggleOn";
  if (el instanceof HTMLAnchorElement) {
    // Another page of the app: the radio's chirp. Out of it, or this same page: a tap.
    const url = new URL(el.href, window.location.href);
    const elsewhere = url.origin === window.location.origin && url.pathname !== window.location.pathname;
    return elsewhere && el.target !== "_blank" ? "nav" : "tap";
  }
  if (role === "tab" || role === "option" || role === "menuitem") return "tap";
  return "press";
}

/**
 * The app's sounds for touching it (see sound.ts), heard everywhere from one place: every press — a button, a link,
 * a switch — sounded the instant it's pressed with a mouse (a touch: once it's a tap, not the start of a scroll), and
 * with a mouse, a whisper as it passes over each. Started (a browser only allows sound after a touch) by the first
 * touch, click or key.
 */
export function SoundEffects() {
  useEffect(() => {
    // The last press sounded on pointer down, so its click doesn't sound it again.
    let pressed: { el: Element; at: number } | null = null;
    let hovered: Element | null = null;

    const onDown = (e: PointerEvent) => {
      unlockSound();
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const el = pressable(e.target);
      if (!el) return;
      pressed = { el, at: performance.now() };
      playSound(cueFor(el));
    };
    // A touch (once it's a tap) or a key (Enter, Space) — or a mouse press already sounded.
    const onClick = (e: MouseEvent) => {
      unlockSound();
      const el = pressable(e.target);
      if (!el) return;
      if (pressed && pressed.el === el && performance.now() - pressed.at < 1500) {
        pressed = null;
        return;
      }
      playSound(cueFor(el));
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = pressable(e.target);
      if (el === hovered) return;
      hovered = el;
      if (el && cueFor(el) !== "dud") playSound("hover");
    };
    const onKey = () => unlockSound();

    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerover", onOver, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);
  return null;
}
