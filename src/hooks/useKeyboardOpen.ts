"use client";

import { useSyncExternalStore } from "react";

// Whether a phone's or tablet's on-screen keyboard is up: something's being typed into, on a touch screen, and the
// part of the page left to see has shrunk — by the keyboard — from the tallest it's been at this width. (A browser
// that shrinks the page itself for its keyboard is caught by the same, the page's height remembered from before.)
// Never on a screen worked by mouse and keys, nor with a keyboard plugged into a tablet (nothing shrinks).

/** Short of the tallest it's been by more than this share of it: the keyboard's up. */
const SHRUNK = 0.82;

let tallest = 0;
let atWidth = 0;

function typing(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  if (el.tagName !== "INPUT") return false;
  return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"].includes((el as HTMLInputElement).type);
}

function snapshot(): boolean {
  if (typeof window === "undefined") return false;
  // Turned, or a new window: the tallest it's been is counted again.
  if (window.innerWidth !== atWidth) {
    atWidth = window.innerWidth;
    tallest = 0;
  }
  const seen = window.visualViewport ? window.visualViewport.height * window.visualViewport.scale : window.innerHeight;
  tallest = Math.max(tallest, window.innerHeight, seen);
  if (!window.matchMedia("(pointer: coarse)").matches || !typing()) return false;
  return Math.min(seen, window.innerHeight) < tallest * SHRUNK;
}

function subscribe(changed: () => void): () => void {
  const vv = window.visualViewport;
  document.addEventListener("focusin", changed);
  document.addEventListener("focusout", changed);
  window.addEventListener("resize", changed);
  vv?.addEventListener("resize", changed);
  return () => {
    document.removeEventListener("focusin", changed);
    document.removeEventListener("focusout", changed);
    window.removeEventListener("resize", changed);
    vv?.removeEventListener("resize", changed);
  };
}

/** Whether the on-screen keyboard is up (see above), kept up to date. */
export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
