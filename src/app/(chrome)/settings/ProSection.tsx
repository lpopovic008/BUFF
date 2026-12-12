"use client";

import { useEffect, useRef, useState } from "react";
import { PASS_PRICES, PRO_PRICE, TRIAL_DAYS, lastDay, passOf, payMethods, seasonEnd, subscriptionLine, type PassKind } from "@/lib/pro";
import {
  activatePayPal,
  cancelSubscription,
  capturePayPalPass,
  createPayPalPass,
  openCardPortal,
  refreshSubscription,
  resumeSubscription,
  startCardCheckout,
  startPassCheckout,
  useProAccess,
} from "@/lib/billing";
import { openExternal, useIsNativeApp } from "@/lib/native";
import { SITE_URL } from "@/lib/site";
import { playSound } from "@/lib/sound";
import { Popup } from "@/components/ui/Popup";

const BUTTON = "bg-[var(--map-tag)] px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-[var(--map-tag-ink)] transition-opacity hover:opacity-90 disabled:opacity-40";
const QUIET = "text-xs font-bold uppercase tracking-wide text-ink-muted underline decoration-dotted hover:text-ink-primary disabled:opacity-40";

/** What Pro unlocks, as the section lists it. */
const PERKS = [
  "AI-written recaps",
  "Up to 4 player graphs on the home page",
  "Every export theme, and exports split for group chats",
  "Payouts: rules, ledger and the payouts view",
  "The neon look around the app",
];
/** What it doesn't come with, beside them. */
const NOT_INCLUDED = [
  `No tax: $${PRO_PRICE} flat per month`,
  "No contract: pay monthly as you wish",
  "No hassle to cancel: one tap cancellation",
  "No screwing over: Pro for the entire month even after cancelled",
];

/**
 * Commish Pro in Settings (see pro.ts, docs/payments.md): what it comes with and what it doesn't, and — not subscribed —
 * one button opening a window with each way to pay that's set up: card (Stripe's own checkout page) or PayPal (its own
 * buttons). Subscribed: when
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
  // The ways to pay, in a window of their own (see Get started) — for the plan picked in it.
  const [choosing, setChoosing] = useState(false);
  const [plan, setPlan] = useState<"monthly" | PassKind>("monthly");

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

  // Welcomed in (back from paying, and it's come through): its chord (see sound.ts).
  const welcomed = welcome && !!sub && sub.status !== "canceled" && pro;
  useEffect(() => {
    if (welcomed) playSound("confirm");
  }, [welcomed]);

  if (!signedIn) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <Pitch />
        <p className="text-ink-secondary">Sign in (under Account) to subscribe.</p>
      </div>
    );
  }
  if (!loaded) return <p className="text-sm text-ink-secondary">Loading…</p>;

  const subscribed = !!sub && sub.status !== "canceled" && pro;
  // Never had Pro, by any way (no subscription of theirs at all): a free week first (see TRIAL_DAYS).
  const firstTimer = !sub;
  // PayPal's free week is a plan of its own (see docs/payments.md): without one, PayPal's charges from the start.
  const paypalTrial = firstTimer && !!PAYPAL_TRIAL_PLAN;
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
            {/* (A pass is paid once: nothing to cancel, it just runs out.) */}
            {sub.provider !== "comp" && sub.status !== "canceling" && !passOf(sub) ? (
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
            <>
              <button type="button" className={`${BUTTON} self-start`} onClick={() => setChoosing(true)}>
                {firstTimer ? `Start your free week · then $${PRO_PRICE}/month` : `Get started · $${PRO_PRICE}/month`}
              </button>
              {/* Every way to pay, in one window: card (Stripe's checkout page) and PayPal (its own buttons). */}
              <Popup title="Commish Pro" open={choosing} onClose={() => setChoosing(false)}>
                {/* Monthly, or a pass bought once. */}
                <div role="radiogroup" aria-label="Plan" className="flex flex-col gap-1.5">
                  {(["monthly", "season", "lifetime"] as const).map((id) => {
                    const on = plan === id;
                    const [name, price, note] =
                      id === "monthly"
                        ? ["Monthly", `$${PRO_PRICE}/month`, firstTimer ? `First ${TRIAL_DAYS} days free` : "Cancel any time"]
                        : id === "season"
                          ? ["Season Pass", `$${PASS_PRICES.season} once`, `Pro through ${lastDay(seasonEnd())}`]
                          : ["Lifetime", `$${PASS_PRICES.lifetime} once`, "Pro for good"];
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => {
                          setPlan(id);
                          setError(null);
                        }}
                        className={`flex items-baseline justify-between gap-2 border px-2.5 py-1.5 text-left transition-colors ${
                          on ? "border-ink-primary text-ink-primary" : "border-ink-primary/15 text-ink-secondary hover:border-ink-primary/40"
                        }`}
                      >
                        <span className="flex flex-col">
                          <span className="text-sm font-bold">{name}</span>
                          <span className="text-[0.625rem] text-ink-muted">{note}</span>
                        </span>
                        <span className="text-sm font-bold">{price}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-ink-secondary">
                  {plan === "season"
                    ? `$${PASS_PRICES.season} once, tax included. Pro through ${lastDay(seasonEnd())}, and nothing renews.`
                    : plan === "lifetime"
                      ? `$${PASS_PRICES.lifetime} once, tax included. Pro for good, and nothing renews.`
                      : firstTimer
                        ? `Free for ${TRIAL_DAYS} days, then $${PRO_PRICE} a month, tax included. Cancel in one tap before then and you pay nothing.`
                        : `$${PRO_PRICE} a month, tax included. Cancel any time in one tap.`}
                </p>
                {methods.includes("stripe") ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(plan === "monthly" ? startCardCheckout : () => startPassCheckout(plan))}
                    className="flex h-[35px] w-full items-center justify-center gap-2 bg-[#635bff] text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <StripeMark />
                    {plan === "monthly" && firstTimer ? "Start free week by card" : "Pay by card"}
                  </button>
                ) : null}
                {methods.includes("stripe") && methods.includes("paypal") && paypalReady() ? (
                  <div className="flex items-center gap-2 text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">
                    <span className="h-px flex-1 bg-ink-primary/15" />
                    or
                    <span className="h-px flex-1 bg-ink-primary/15" />
                  </div>
                ) : null}
                {methods.includes("paypal") && userId && plan !== "monthly" ? (
                  <PayPalPass
                    key={plan}
                    kind={plan}
                    onDone={() =>
                      run(async () => {
                        setWelcome(true);
                        setChoosing(false);
                      })
                    }
                    onError={setError}
                  />
                ) : null}
                {methods.includes("paypal") && userId && plan === "monthly" ? (
                  <PayPalSubscribe
                    userId={userId}
                    planId={paypalTrial ? PAYPAL_TRIAL_PLAN : undefined}
                    onDone={() =>
                      run(async () => {
                        setChoosing(false);
                      })
                    }
                    onError={setError}
                  />
                ) : null}
                {plan === "monthly" && firstTimer && !paypalTrial && methods.includes("paypal") && methods.includes("stripe") && paypalReady() ? (
                  <p className="text-[0.625rem] text-ink-muted">With PayPal, the ${PRO_PRICE} starts today; the free week&rsquo;s by card.</p>
                ) : null}
                {error ? <p className="text-xs font-bold text-status-critical">{error}</p> : null}
              </Popup>
            </>
          )}
        </div>
      )}
      {error ? <p className="text-xs font-bold text-status-critical">{error}</p> : null}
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

/** What Pro comes with, and what it doesn't, side by side. */
function Pitch() {
  const column = (mark: string, items: string[]) => (
    <ul className="flex min-w-0 flex-col gap-1 text-xs text-ink-secondary">
      {items.map((item) => (
        <li key={item} className="flex gap-1.5">
          <span aria-hidden className="shrink-0">
            {mark}
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-2">
      {/* Over both lists: the price, as half a cup of coffee — a cup cut down its middle, its left half left. */}
      <h3 className="text-sm font-extrabold leading-snug text-ink-primary">
        For half a cup of coffee a month{" "}
        <span role="img" aria-label="half a cup of coffee" className="inline-block w-[0.6em] overflow-hidden whitespace-nowrap align-bottom">
          ☕
        </span>{" "}
        you get:
      </h3>
      <div className="grid grid-cols-2 gap-4">
        {column("✅", PERKS)}
        {column("🚫", NOT_INCLUDED)}
      </div>
    </div>
  );
}

/** PayPal's plan with the free week in front (see docs/payments.md), if one's been made. */
const PAYPAL_TRIAL_PLAN = (process.env.NEXT_PUBLIC_PAYPAL_TRIAL_PLAN_ID ?? "").trim();

/** Whether PayPal's button has what it needs to show (its app and plan), for the "or" between it and the card's. */
const paypalReady = () => !!(process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? "").trim() && !!(process.env.NEXT_PUBLIC_PAYPAL_PLAN_ID ?? "").trim();

/** Stripe's mark, its "S", in white on its own color (see the card button). */
function StripeMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={14} height={14} fill="currentColor">
      <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" />
    </svg>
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

/** PayPal's script for paying once (a pass's order, not a subscription): a second copy of it, under a name of its own
 * so as not to clash with the subscription one's. */
let paypalOrdersScript: Promise<PayPalOrdersSdk> | null = null;
type PayPalOrdersSdk = {
  Buttons: (options: {
    style?: Record<string, string | number | boolean>;
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID?: string }) => Promise<void>;
    onError?: (err: unknown) => void;
  }) => PayPalButtons;
};
function loadPayPalOrders(clientId: string): Promise<PayPalOrdersSdk> {
  paypalOrdersScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&intent=capture&currency=USD`;
    script.dataset.namespace = "paypalOrders";
    script.onload = () => {
      const sdk = (window as unknown as { paypalOrders?: PayPalOrdersSdk }).paypalOrders;
      if (sdk) resolve(sdk);
      else reject(new Error(PAYPAL_BLOCKED));
    };
    script.onerror = () => {
      paypalOrdersScript = null;
      reject(new Error(PAYPAL_BLOCKED));
    };
    document.head.appendChild(script);
  });
  return paypalOrdersScript;
}

/** PayPal's own buttons for a pass, paid once: its order made by the billing function (which sets the price), and
 * taken and saved there once approved. */
function PayPalPass({ kind, onDone, onError }: { kind: PassKind; onDone: () => void; onError: (e: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const clientId = (process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? "").trim();
  useEffect(() => {
    if (!clientId || !box.current) return;
    let buttons: PayPalButtons | null = null;
    let live = true;
    loadPayPalOrders(clientId)
      .then((sdk) => {
        if (!live || !box.current) return;
        buttons = sdk.Buttons({
          style: { layout: "horizontal", color: "black", shape: "rect", label: "pay", height: 35, tagline: false },
          createOrder: async () => (await createPayPalPass(kind)).id,
          onApprove: async (data) => {
            if (!data.orderID) return;
            try {
              await capturePayPalPass(data.orderID);
              onDone();
            } catch (e) {
              onError(e instanceof Error ? e.message : "Couldn't finish the PayPal payment.");
            }
          },
          onError: () => onError("PayPal couldn't finish. Nothing was charged."),
        });
        void buttons.render(box.current);
      })
      .catch((e) => onError(e instanceof Error ? e.message : PAYPAL_BLOCKED));
    return () => {
      live = false;
      buttons?.close?.();
    };
    // (The callbacks are the section's own, the same for its life.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, kind]);
  if (!clientId) return null;
  // (Light, as PayPal's own page is — see PayPalSubscribe.)
  return <div ref={box} data-no-reflect className="w-full" style={{ colorScheme: "light" }} />;
}

/** PayPal's own subscribe button: the $5 plan, for this account — checked with PayPal by the billing function once approved. */
function PayPalSubscribe({
  userId,
  onDone,
  onError,
  startAt,
  planId: plan,
}: {
  userId: string;
  /** Its plan, if not the usual $5 one: a first-timer's, with the free week in front. */
  planId?: string;
  onDone: () => void;
  onError: (e: string) => void;
  /** When its first charge is to be (ISO), if not straight away: resuming, when the month already paid for ends. */
  startAt?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  // (Trimmed: a value pasted into a repository variable can bring a line break with it, which PayPal turns away.)
  const clientId = (process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? "").trim();
  const planId = plan || (process.env.NEXT_PUBLIC_PAYPAL_PLAN_ID ?? "").trim();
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
              onError(e instanceof Error ? e.message : "Couldn't finish the PayPal subscription.");
            }
          },
          onError: () => onError("PayPal couldn't finish. Nothing was charged."),
        });
        void buttons.render(box.current);
      })
      .catch((e) => onError(e instanceof Error ? e.message : PAYPAL_BLOCKED));
    return () => {
      live = false;
      buttons?.close?.();
    };
    // (The callbacks are the section's own, the same for its life.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, planId, userId, startAt]);
  if (!clientId || !planId) return null;
  // (PayPal's button is frames of its own: never copied into the floor's reflection, where they'd load again.)
  // Laid out as PayPal's own page is (light): on the site's dark page its frames otherwise paint a white backdrop of
  // their own, showing between its buttons.
  return <div ref={box} data-no-reflect className="w-full" style={{ colorScheme: "light" }} />;
}
