"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { DiscoverForm } from "@/app/(chrome)/settings/DiscoverForm";
import { SignInChoices } from "@/components/AuthChoices";
import { Logo } from "@/components/NavBar";
import { defaultSeason } from "@/lib/app-defaults";
import { useSession } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase";

/** Where the opening screen remembers it was skipped (this browser only): signing in's not asked for again. */
const SKIPPED_KEY = "commish:welcome-skipped";
const listeners = new Set<() => void>();
const readSkipped = () => {
  try {
    return localStorage.getItem(SKIPPED_KEY) === "1";
  } catch {
    return false;
  }
};
const setSkipped = (skipped: boolean) => {
  try {
    if (skipped) localStorage.setItem(SKIPPED_KEY, "1");
    else localStorage.removeItem(SKIPPED_KEY);
  } catch {
    // (Storage blocked: skipped for this page view only.)
  }
  listeners.forEach((l) => l());
};
function useSkipped(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readSkipped,
    () => false
  );
}

/**
 * What someone sees before they've a league: first, signing in — Google, Apple, or an email and password — or skipping
 * it for now (an account brings its leagues with it, from wherever they were added). Then, signed in or skipped and
 * still with no league, just their Sleeper username to find them by (any other site's in Settings). `onReady`: told
 * once their Sleeper leagues are found.
 */
export function Welcome({ onReady }: { onReady: () => void }) {
  const { session, loaded } = useSession();
  const skipped = useSkipped();
  if (!loaded) return null;
  const asking = supabaseConfigured && !session && !skipped;
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-6 px-1 py-8 md:py-16">
      <div className="flex flex-col items-center gap-2 text-center">
        <Logo className="h-14 text-ink-primary" />
        <h1 className="text-2xl font-extrabold tracking-wide text-ink-primary">Commi$h</h1>
      </div>
      {asking ? (
        <>
          <SignInChoices returnPath="/" />
          <button type="button" onClick={() => setSkipped(true)} className="text-xs font-bold uppercase tracking-wide text-ink-muted hover:text-ink-primary">
            Skip for now
          </button>
        </>
      ) : (
        <div className="flex w-full flex-col gap-3">
          <p className="text-center text-sm text-ink-secondary">Your Sleeper username, to find your leagues.</p>
          <DiscoverForm defaultUsername="" defaultSeason={defaultSeason()} onDiscovered={onReady} />
          <p className="text-center text-xs text-ink-muted">
            On ESPN, Yahoo, MyFantasyLeague or Fleaflicker?{" "}
            <Link href="/settings" className="text-ink-secondary underline decoration-dotted hover:text-ink-primary">
              Add those in Settings
            </Link>
            .
          </p>
          {!session && supabaseConfigured ? (
            <button type="button" onClick={() => setSkipped(false)} className="self-center text-xs text-ink-secondary hover:text-ink-primary">
              Have an account? <span className="font-bold underline decoration-dotted">Sign in</span>
            </button>
          ) : null}
        </div>
      )}
      <Link href="/privacy" className="text-[0.625rem] text-ink-muted underline decoration-dotted hover:text-ink-secondary">
        Privacy
      </Link>
    </div>
  );
}
