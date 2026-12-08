"use client";

import { ComponentType, startTransition, SVGProps, useEffect, useRef, useSyncExternalStore } from "react";

/** One of a page's views (see PageViews): what it's called, and its icon in the phone's tab bar. */
export interface PageView {
  id: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/**
 * A page's views, for the app's own navigation to show under it — on a phone, each an icon flowing out of the page's
 * own in the tab bar; from tablet width up, each named under the page's title in the header: the page (`parent`, its
 * path), its views (the first its own — what it opens on, the page's icon standing for it), the one that's up, and
 * putting another up.
 */
export interface PageViews {
  parent: string;
  views: PageView[];
  active: string;
  pick: (id: string) => void;
}

let current: PageViews | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The views of the page that's up, if it has any — followed as they change. */
export function usePageViews(): PageViews | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  );
}

/**
 * Tells the app's navigation a page's views (see PageViews) while it's up — none (`views` null) while it's not showing
 * them, and gone with the page. Another view picked from the navigation is lit there at once, the page putting it up
 * after (as work that can wait, so the tap's never held up by it).
 */
export function usePublishPageViews(parent: string, views: PageView[] | null, active: string, pick: (id: string) => void): void {
  // (Its picker as it is now, without telling again every time it's a new function.)
  const picker = useRef(pick);
  useEffect(() => {
    picker.current = pick;
  });
  const key = views ? views.map((v) => v.id).join(",") : "";
  // Told as they change — the one up, or the views themselves — without being taken away in between (which would
  // have the navigation grow them out all over again).
  useEffect(() => {
    if (!views) return;
    current = {
      parent,
      views,
      active,
      pick: (id) => {
        if (current && current.active !== id) {
          current = { ...current, active: id };
          tell();
        }
        startTransition(() => picker.current(id));
      },
    };
    tell();
    // (The views stand for themselves by their ids: `key`.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parent, key, active]);
  // Gone with the page, or once it's not showing them.
  const shown = !!views;
  useEffect(() => {
    if (!shown) return;
    return () => {
      if (current?.parent === parent) {
        current = null;
        tell();
      }
    };
  }, [shown, parent]);
}
