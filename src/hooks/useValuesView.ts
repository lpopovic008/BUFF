"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_VALUES_VIEW, getValuesView, onLocalWrite, saveValuesView, ValuesView } from "@/lib/localStore";

// The view as last read, so each read between changes is the same object.
let cached: ValuesView | null = null;

function subscribe(onChange: () => void): () => void {
  const changed = () => {
    cached = null;
    onChange();
  };
  // Changed here (any write — the account's copy pulled in, too), or in another tab.
  const stop = onLocalWrite(changed);
  window.addEventListener("storage", changed);
  return () => {
    stop();
    window.removeEventListener("storage", changed);
  };
}

/** How the Values page was left (see ValuesView) — followed as it changes. */
export function useValuesView(): ValuesView {
  return useSyncExternalStore(
    subscribe,
    () => (cached ??= getValuesView()),
    () => DEFAULT_VALUES_VIEW
  );
}

/** A setter for one part of it, kept as it's set: a value, or one worked out from what it was. */
export function valuesViewSetter<K extends keyof ValuesView>(key: K) {
  return (next: ValuesView[K] | ((was: ValuesView[K]) => ValuesView[K])) => {
    const view = getValuesView();
    const value = typeof next === "function" ? (next as (was: ValuesView[K]) => ValuesView[K])(view[key]) : next;
    saveValuesView({ ...view, [key]: value });
  };
}
