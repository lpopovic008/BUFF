"use client";

import { useEffect, useRef, useState } from "react";
import { PRO_PRICE, payMethods, subscriptionLine, venmoPayUrl } from "@/lib/pro";
import {
  activatePayPal,
  approveVenmo,
  cancelSubscription,
  openCardPortal,
  pendingVenmo,
  refreshSubscription,
  resumeSubscription,
  startCardCheckout,
  useProAccess,
  venmoClaim,
} from "@/lib/billing";
import { openExternal, useIsNativeApp } from "@/lib/native";
import { SITE_URL } from "@/lib/site";

const BUTTON = "border border-ink-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-primary transition-colors hover:bg-[var(--map-tag)] hover:text-[var(--map-tag-ink)] disabled:opacity-40";
const QUIET = "text-xs font-bold uppercase tracking-wide text-ink-muted underline decoration-dotted hover:text-ink-primary disabled:opacity-40";

/** What Pro unlocks, as the section lists it. */
const PERKS = ["AI-written recaps", "Every export theme, and exports split for group chats", "Payouts: rules, ledger and the payouts view"];

/**
 * Commish Pro in Settings (see pro.ts, docs/payments.md): what it unlocks and its price, and — not subscribed — a way
 * to pay by each method that's set up: card (Stripe's own checkout page), PayPal (its own button) or Venmo (a code in
 * the payment's note, turned on by the owner once it's in). Subscribed: when it renews or ends, a card's update, and
 * cancelling in one tap (to the end of what's paid for), or taking that back. In the iPhone app, paying's on the
 * website. The owner (ADMIN_USER_IDS) also gets the Venmo payments waiting for them to turn on.
 */
export function ProSection() {
  const { pro, sub, loaded, signedIn, userId } = useProAccess();
  const native = useIsNativeApp();
  const methods = payMethods();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [welcome, setWelcome] = useState(false);

  // Back from Stripe's checkout: thanked, and read again for a few seconds while its word reaches the app.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("pro") !== "welcome") return;
    url.searchParams.delete("pro");
    window.history.replaceState(null, "", url.toString());
    queueMicrotask(() => setWelcome(true));
    let tries = 0;
    const timer = setInterval(() => {
      void refreshSubscription();
      if (++tries >= 10) clearInterval(timer);
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
      await refreshSubscription();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (!signedIn) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <Pitch />
        <p className="text-ink-secondary">Sign in (Account, above) to subscribe.</p>
      </div>
    );
  }
  if (!loaded) return <p className="text-sm text-ink-secondary">Loading…</p>;

  const subscribed = !!sub && sub.status !== "canceled" && pro;
  return (
    <div className="flex flex-col gap-3 text-sm">
      {welcome && subscribed ? <p className="font-bold text-status-good">Welcome to Commish Pro.</p> : null}
      {subscribed && sub ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-bold text-ink-primary">Commish Pro</span>
            <span className={sub.status === "past_due" ? "font-bold text-status-critical" : "text-ink-secondary"}>{subscriptionLine(sub)}</span>
          </div>
          {sub.provider === "venmo" ? (
            <p className="text-xs text-ink-secondary">Venmo doesn&rsquo;t renew by itself: pay again any time to add a month.</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            {sub.provider === "stripe" ? (
              <button type="button" className={QUIET} disabled={busy} onClick={() => run(openCardPortal)}>
                {sub.status === "past_due" ? "Update card" : "Card & invoices"}
              </button>
            ) : null}
            {sub.provider === "paypal" && sub.status === "past_due" ? (
              <button type="button" className={QUIET} onClick={() => openExternal("https://www.paypal.com/myaccount/autopay/")}>
                Update in PayPal
              </button>
            ) : null}
            {sub.provider === "stripe" && sub.status === "canceling" ? (
              <button type="button" className={QUIET} disabled={busy} onClick={() => run(resumeSubscription)}>
                Keep my subscription
              </button>
            ) : null}
            {sub.provider !== "comp" && sub.status !== "canceling" ? (
              confirming ? (
                <span className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-ink-secondary">Cancel? You keep Pro until it runs out.</span>
                  <button
                    type="button"
                    className={BUTTON}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await cancelSubscription();
                        setConfirming(false);
                      })
                    }
                  >
                    Yes, cancel
                  </button>
                  <button type="button" className={QUIET} onClick={() => setConfirming(false)}>
                    Never mind
                  </button>
                </span>
              ) : (
                <button type="button" className={QUIET} onClick={() => setConfirming(true)}>
                  Cancel subscription
                </button>
              )
            ) : null}
          </div>
          {sub.provider === "venmo" && methods.includes("venmo") && !native ? <VenmoPay onError={setError} label="Add a month with Venmo" /> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Pitch />
          {native ? (
            <button type="button" className={`${BUTTON} self-start`} onClick={() => openExternal(`${SITE_URL}/settings#pro`)}>
              Subscribe on the website
            </button>
          ) : (
            <div className="flex flex-col gap-3">
              {methods.includes("stripe") ? (
                <button type="button" className={`${BUTTON} self-start`} disabled={busy} onClick={() => run(startCardCheckout)}>
                  Subscribe by card · ${PRO_PRICE}/month
                </button>
              ) : null}
              {methods.includes("paypal") && userId ? <PayPalSubscribe userId={userId} onDone={() => run(() => Promise.resolve())} onError={setError} /> : null}
              {methods.includes("venmo") ? <VenmoPay onError={setError} label={`Pay $${PRO_PRICE} with Venmo`} /> : null}
            </div>
          )}
        </div>
      )}
      {error ? <p className="text-xs font-bold text-status-critical">{error}</p> : null}
      <VenmoApprovals />
    </div>
  );
}

function Pitch() {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-ink-primary">
        <span className="font-bold">Commish Pro</span> · ${PRO_PRICE} a month, cancel any time in one tap.
      </p>
      <ul className="flex flex-col gap-0.5 text-xs text-ink-secondary">
        {PERKS.map((p) => (
          <li key={p}>+ {p}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Paying a month by Venmo: a code to put in the payment's note, and Venmo's page (its app, on a phone) with the
 * amount and the code already in — the month turned on once the owner sees it in.
 */
function VenmoPay({ label, onError }: { label: string; onError: (e: string) => void }) {
  const [claim, setClaim] = useState<{ code: string; handle: string } | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        className={`${BUTTON} self-start`}
        onClick={async () => {
          try {
            const got = claim ?? (await venmoClaim());
            setClaim(got);
            window.open(venmoPayUrl(got.handle, got.code), "_blank", "noopener,noreferrer");
          } catch (e) {
            onError(e instanceof Error ? e.message : "Couldn't start a Venmo payment.");
          }
        }}
      >
        {label}
      </button>
      {claim ? (
        <p className="text-xs text-ink-secondary">
          Pay <span className="font-bold text-ink-primary">@{claim.handle.replace(/^@/, "")}</span> with{" "}
          <span className="font-bold tabular-nums text-ink-primary">{claim.code}</span> in the note — Pro&rsquo;s turned on once it&rsquo;s in (usually the same day).
        </p>
      ) : null}
    </div>
  );
}

type PayPalButtons = { render: (el: HTMLElement) => Promise<void>; close?: () => void };
type PayPalSdk = {
  Buttons: (options: {
    style?: Record<string, string>;
    createSubscription: (data: unknown, actions: { subscription: { create: (o: { plan_id: string; custom_id: string }) => Promise<string> } }) => Promise<string>;
    onApprove: (data: { subscriptionID?: string }) => Promise<void>;
    onError?: (err: unknown) => void;
  }) => PayPalButtons;
};

/** PayPal's script, loaded once, for its subscription button. */
let paypalScript: Promise<PayPalSdk> | null = null;
function loadPayPal(clientId: string): Promise<PayPalSdk> {
  paypalScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&vault=true&intent=subscription`;
    script.onload = () => {
      const sdk = (window as unknown as { paypal?: PayPalSdk }).paypal;
      if (sdk) resolve(sdk);
      else reject(new Error("PayPal didn't load."));
    };
    script.onerror = () => {
      paypalScript = null;
      reject(new Error("PayPal didn't load."));
    };
    document.head.appendChild(script);
  });
  return paypalScript;
}

/** PayPal's own subscribe button: the $5 plan, for this account — checked with PayPal by the billing function once approved. */
function PayPalSubscribe({ userId, onDone, onError }: { userId: string; onDone: () => void; onError: (e: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const clientId = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? "";
  const planId = process.env.NEXT_PUBLIC_PAYPAL_PLAN_ID ?? "";
  useEffect(() => {
    if (!clientId || !planId || !box.current) return;
    let buttons: PayPalButtons | null = null;
    let live = true;
    loadPayPal(clientId)
      .then((sdk) => {
        if (!live || !box.current) return;
        buttons = sdk.Buttons({
          style: { layout: "horizontal", label: "subscribe", height: "35", tagline: "false" },
          createSubscription: (_data, actions) => actions.subscription.create({ plan_id: planId, custom_id: userId }),
          onApprove: async (data) => {
            if (!data.subscriptionID) return;
            try {
              await activatePayPal(data.subscriptionID);
              onDone();
            } catch (e) {
              onError(e instanceof Error ? e.message : "Couldn't finish the PayPal subscription.");
            }
          },
          onError: () => onError("PayPal couldn't finish. Nothing was charged."),
        });
        void buttons.render(box.current);
      })
      .catch((e) => onError(e instanceof Error ? e.message : "PayPal didn't load."));
    return () => {
      live = false;
      buttons?.close?.();
    };
    // (The callbacks are the section's own, the same for its life.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, planId, userId]);
  if (!clientId || !planId) return null;
  // (PayPal's button is frames of its own: never copied into the floor's reflection, where they'd load again.)
  return <div ref={box} data-no-reflect className="max-w-xs" />;
}

/** The owner's Venmo payments waiting to be turned on (shown only to them): each code, and turning its month on. */
function VenmoApprovals() {
  const [claims, setClaims] = useState<{ code: string; created_at: string }[] | null>(null);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const load = () =>
    pendingVenmo()
      .then((r) => setClaims(r.admin ? r.claims : null))
      .catch(() => setClaims(null));
  useEffect(() => {
    if (!payMethods().includes("venmo")) return;
    void load();
  }, []);
  if (!claims) return null;
  const approve = async (code: string) => {
    setNote(null);
    try {
      await approveVenmo(code);
      setNote(`${code}: a month of Pro turned on.`);
      setTyped("");
      await load();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't approve it.");
    }
  };
  return (
    <div className="flex flex-col gap-2 border-t border-grid pt-3">
      <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">Venmo payments to turn on (only you see this)</span>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) void approve(typed);
        }}
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Code from the Venmo note"
          className="min-w-0 flex-1 border border-border bg-page px-2 py-1 text-xs uppercase text-ink-primary outline-none focus:border-ink-primary"
        />
        <button type="submit" className={BUTTON}>
          Turn on
        </button>
      </form>
      {claims.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {claims.map((c) => (
            <li key={c.code} className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold tabular-nums text-ink-primary">{c.code}</span>
              <span className="text-ink-muted">{new Date(c.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
              <button type="button" className={QUIET} onClick={() => approve(c.code)}>
                Paid — turn on
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-ink-muted">None waiting.</p>
      )}
      {note ? <p className="text-xs text-ink-secondary">{note}</p> : null}
    </div>
  );
}
