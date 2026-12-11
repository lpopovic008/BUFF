"use client";

// The app's side of Commish Pro (see pro.ts, docs/payments.md): reading the signed-in account's subscription, and
// asking the billing function (supabase/functions/billing) to start, change or cancel one — it alone talks to Stripe and
// PayPal, with keys that never come here.

import { useEffect, useSyncExternalStore } from "react";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { useSession } from "@/lib/auth";
import { hasPro, paymentsOn, type PassKind, type Subscription } from "@/lib/pro";

/** Asks the billing function to do `action`; its answer, or the reason it couldn't. */
async function billing<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("billing", { method: "POST", body: { action, ...extra } });
  if (error) {
    // The function's own reason, where it gave one, over supabase-js's generic one.
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(said?.error ?? error.message ?? "Something went wrong.");
  }
  return data as T;
}

/** This page, to come back to from Stripe's. */
const here = () => window.location.href.split("#")[0].replace(/[?&]pro=welcome/, "");

export async function startCardCheckout(): Promise<void> {
  const { url } = await billing<{ url: string }>("stripe-checkout", { returnUrl: here() });
  window.location.href = url;
}

/** A pass (season or lifetime), bought once by card: off to Stripe's own checkout page, and back. */
export async function startPassCheckout(kind: PassKind): Promise<void> {
  const { url } = await billing<{ url: string }>("stripe-pass", { kind, returnUrl: here() });
  window.location.href = url;
}

/** A pass bought with PayPal: its order made (the price set by the billing function, not here), then taken once it's
 * approved — Pro saved there and then. */
export const createPayPalPass = (kind: PassKind) => billing<{ id: string }>("paypal-pass-create", { kind });
export const capturePayPalPass = (id: string) => billing<{ ok: true }>("paypal-pass-capture", { id });

export async function openCardPortal(): Promise<void> {
  const { url } = await billing<{ url: string }>("stripe-portal", { returnUrl: here() });
  window.location.href = url;
}

export const activatePayPal = (id: string) => billing<{ ok: true }>("paypal-activate", { id });
export const cancelSubscription = () => billing<{ ok: true }>("cancel");
export const resumeSubscription = () => billing<{ ok: true }>("resume");

// ---------- The account's subscription, shared by everything that asks ----------

type State = { userId: string | null; sub: Subscription | null; loaded: boolean };
let state: State = { userId: null, sub: null, loaded: false };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

/** Reads the account's subscription afresh (after a purchase, a cancellation, or signing in as someone else). */
export async function refreshSubscription(userId: string | null = state.userId): Promise<void> {
  if (!userId || !supabaseConfigured) return set({ userId, sub: null, loaded: true });
  const { data } = await supabase.from("subscriptions").select("provider, status, current_period_end, external_id").eq("user_id", userId).maybeSingle();
  if (state.userId === userId || state.userId === null) set({ userId, sub: (data as Subscription | null) ?? null, loaded: true });
}

/**
 * The signed-in account's Commish Pro: its subscription (null with none, or signed out), whether it has Pro now —
 * always, while nothing's locked behind it (no way to pay set up yet) — and whether that's been worked out yet.
 */
export function useProAccess(): { pro: boolean; sub: Subscription | null; loaded: boolean; signedIn: boolean; userId: string | null } {
  const { session, loaded: sessionLoaded } = useSession();
  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!sessionLoaded || !paymentsOn()) return;
    if (state.userId !== userId || !state.loaded) {
      state = { userId, sub: null, loaded: false };
      void refreshSubscription(userId);
    }
  }, [userId, sessionLoaded]);
  // Read again whenever the page is come back to — a subscription changed elsewhere (in Stripe's or PayPal's own pages,
  // or on another device) shows without reloading.
  useEffect(() => {
    if (!userId || !paymentsOn()) return;
    const back = () => {
      if (document.visibilityState === "visible") void refreshSubscription(userId);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [userId]);
  const snapshot = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state
  );
  const mine = snapshot.userId === userId ? snapshot : { sub: null, loaded: false };
  if (!paymentsOn()) return { pro: true, sub: null, loaded: true, signedIn: !!session, userId };
  return { pro: hasPro(mine.sub), sub: mine.sub, loaded: sessionLoaded && (userId === null || mine.loaded), signedIn: !!session, userId };
}

/**
 * Whether the signed-in account's a Commish Pro member — subscribed (or given it), not just let in while nothing's
 * locked — for the few touches that show it: the header's logo in the neon's colors, the page you're on lit in them.
 */
export function useProMember(): boolean {
  const { pro, sub } = useProAccess();
  return pro && sub !== null;
}

/** The plate lighting the page you're on (the header's tabs, the phone's tab bar): the neon's for a member, else the tag's. */
export const litPlate = (member: boolean) => (member ? "pro-plate" : "bg-[var(--map-tag)] text-[var(--map-tag-ink)]");
