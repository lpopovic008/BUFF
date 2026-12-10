"use client";

import { quietError } from "@/lib/quiet-error";
import { useEffect, useRef, useState } from "react";
import { PRO_PRICE, payMethods, subscriptionLine } from "@/lib/pro";
import {
  activatePayPal,
  cancelSubscription,
  openCardPortal,
  refreshSubscription,
  resumeSubscription,
  startCardCheckout,
  useProAccess,
} from "@/lib/billing";
import { openExternal, useIsNativeApp } from "@/lib/native";
import { SITE_URL } from "@/lib/site";
import { playSound } from "@/lib/sound";

const BUTTON = "border border-ink-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-primary transition-colors hover:bg-[var(--map-tag)] hover:text-[var(--map-tag-ink)] disabled:opacity-40";
const QUIET = "text-xs font-bold uppercase tracking-wide text-ink-muted underline decoration-dotted hover:text-ink-primary disabled:opacity-40";

/** What Pro unlocks, as the section lists it. */
const PERKS = ["AI-written recaps", "Every export theme, and exports split for group chats", "Payouts: rules, ledger and the payouts view"];

/**
 * Commish Pro in Settings (see pro.ts, docs/payments.md): what it unlocks and its price, and — not subscribed — a way
 * to pay by each method that's set up: card (Stripe's own checkout page) or PayPal (its own button). Subscribed: when
 * it renews or ends, a card's update, and cancelling in one tap (to the end of what's paid for), or taking that back.
 * In the iPhone app, paying's on the website.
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
      setError(quietError(e, "Couldn’t do that just now. Try again in a moment."));
    } finally {
      setBusy(false);
    }
  };

  // Welcomed in (back from paying, and it's come through): its chord (see sound.ts).
  const welcomed = welcome && !!sub && sub.status !== "canceled" && pro;
  useEffect(() => {
    if (welcomed) playSound("confirm");
  }, [welcomed]);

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
          {/* PayPal can't take a cancellation back: resuming starts a new subscription, its first charge waiting until
              the month already paid for ends — so nothing's paid twice. */}
          {sub.provider === "paypal" && sub.status === "canceling" && methods.includes("paypal") && !native && userId ? (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-ink-secondary">Changed your mind? Resume with PayPal — the next $5 isn&rsquo;t taken until your paid month ends.</span>
              <PayPalSubscribe userId={userId} startAt={resumeStart(sub.current_period_end)} onDone={() => run(() => Promise.resolve())} onError={setError} />
            </div>
          ) : null}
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
            </div>
          )}
        </div>
      )}
      {error ? <p className="text-xs font-bold text-ink-secondary">{error}</p> : null}
    </div>
  );
}

/**
 * When a resumed PayPal subscription's first charge is to be: when the month already paid for ends — if that's far
 * enough off for PayPal to take as a start date (it turns away one that's past by the time it's approved), else now.
 */
function resumeStart(paidTo: string | null): string | null {
  if (!paidTo) return null;
  return new Date(paidTo).getTime() - Date.now() > 30 * 60 * 1000 ? new Date(paidTo).toISOString().replace(/\.\d{3}Z$/, "Z") : null;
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

type PayPalButtons = { render: (el: HTMLElement) => Promise<void>; close?: () => void };
type PayPalSdk = {
  Buttons: (options: {
    style?: Record<string, string | number | boolean>;
    createSubscription: (data: unknown, actions: { subscription: { create: (o: { plan_id: string; custom_id: string; start_time?: string }) => Promise<string> } }) => Promise<string>;
    onApprove: (data: { subscriptionID?: string }) => Promise<void>;
    onError?: (err: unknown) => void;
  }) => PayPalButtons;
};

/** What's said when PayPal's script can't load — nearly always a browser's tracker or ad blocking (Brave's Shields, an
 * extension) stopping it, not PayPal being down. */
const PAYPAL_BLOCKED = "PayPal's button was blocked by your browser (an ad or tracker blocker, or Brave's Shields). Allow PayPal on this site and reload, or subscribe by card.";

/** PayPal's script, loaded once, for its subscription button. */
let paypalScript: Promise<PayPalSdk> | null = null;
function loadPayPal(clientId: string): Promise<PayPalSdk> {
  paypalScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&vault=true&intent=subscription`;
    script.onload = () => {
      const sdk = (window as unknown as { paypal?: PayPalSdk }).paypal;
      if (sdk) resolve(sdk);
      else reject(new Error(PAYPAL_BLOCKED));
    };
    script.onerror = () => {
      paypalScript = null;
      reject(new Error(PAYPAL_BLOCKED));
    };
    document.head.appendChild(script);
  });
  return paypalScript;
}

/** PayPal's own subscribe button: the $5 plan, for this account — checked with PayPal by the billing function once approved. */
function PayPalSubscribe({
  userId,
  onDone,
  onError,
  startAt,
}: {
  userId: string;
  onDone: () => void;
  onError: (e: string) => void;
  /** When its first charge is to be (ISO), if not straight away: resuming, when the month already paid for ends. */
  startAt?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  // (Trimmed: a value pasted into a repository variable can bring a line break with it, which PayPal turns away.)
  const clientId = (process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? "").trim();
  const planId = (process.env.NEXT_PUBLIC_PAYPAL_PLAN_ID ?? "").trim();
  useEffect(() => {
    if (!clientId || !planId || !box.current) return;
    let buttons: PayPalButtons | null = null;
    let live = true;
    loadPayPal(clientId)
      .then((sdk) => {
        if (!live || !box.current) return;
        buttons = sdk.Buttons({
          // (PayPal checks the types: height a number, tagline a boolean.) Black, as the site is.
          style: { layout: "horizontal", color: "black", shape: "rect", label: "subscribe", height: 35, tagline: false },
          createSubscription: (_data, actions) => actions.subscription.create({ plan_id: planId, custom_id: userId, ...(startAt ? { start_time: startAt } : {}) }),
          onApprove: async (data) => {
            if (!data.subscriptionID) return;
            try {
              await activatePayPal(data.subscriptionID);
              onDone();
            } catch (e) {
              onError(quietError(e, "Couldn’t finish the PayPal subscription. Nothing was charged."));
            }
          },
          onError: () => onError("PayPal couldn't finish. Nothing was charged."),
        });
        void buttons.render(box.current);
      })
      .catch((e) => onError(quietError(e, PAYPAL_BLOCKED)));
    return () => {
      live = false;
      buttons?.close?.();
    };
    // (The callbacks are the section's own, the same for its life.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, planId, userId, startAt]);
  if (!clientId || !planId) return null;
  // (PayPal's button is frames of its own: never copied into the floor's reflection, where they'd load again.)
  return <div ref={box} data-no-reflect className="max-w-xs" />;
}
