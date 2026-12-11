// billing: everything a signed-in user does about Commish Pro from Settings (see docs/payments.md) — POST
// { action, ... } with their session token (supabase-js's functions.invoke sends it), checked here:
//
//   stripe-checkout { returnUrl }  → { url }  Stripe's own checkout page, $5/month (a first-timer's first week free),
//                                              back to returnUrl after.
//   stripe-pass     { kind, returnUrl } → { url }  Stripe's checkout for a pass ("season" or "lifetime"), paid once.
//   paypal-pass-create  { kind }   → { id }   A PayPal order for a pass, its price set here.
//   paypal-pass-capture { id }     → { ok }   That order, approved in PayPal's button: checked, taken and saved.
//   stripe-portal   { returnUrl }  → { url }  Stripe's page for their card and invoices.
//   paypal-activate { id }         → { ok }   The PayPal subscription they just approved (in PayPal's own button),
//                                              checked with PayPal — that it's ours, active and theirs — and saved.
//   cancel                         → { ok }   Cancels renewal, one tap: Pro to the end of what's paid for.
//   resume                         → { ok }   Stripe only: takes a cancellation back before the period ends.
//
// "Verify JWT" stays on: the caller sends a signed-in user's token.

import { adminClient, capturePayPalPass, env, isPass, PASS_NAMES, PASS_PRICES, passBlocked, paypal, stripe, syncPayPal, syncStripe } from "../_shared/billing.ts";

/** How long a first-timer's free trial lasts (days) — as the app says it (see pro.ts' TRIAL_DAYS). */
const TRIAL_DAYS = 7;

const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?commish\.win$/, /^https:\/\/lpopovic008\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^capacitor:\/\/localhost$/];
/** The site's own domain, once it has one (the SITE_ORIGIN secret, e.g. "https://commish.app"): its pages may too. */
const SITE_ORIGIN = env("SITE_ORIGIN").replace(/\/+$/, "");
const allowed = (origin: string | null) => !!origin && (ALLOWED_ORIGINS.some((o) => o.test(origin)) || (SITE_ORIGIN !== "" && origin === SITE_ORIGIN));

function cors(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": allowed(origin) ? origin! : "https://lpopovic008.github.io",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    Vary: "Origin",
  };
}

/** Where Stripe may send them back to: one of the app's own pages, never anywhere else. */
function returnTo(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    return allowed(u.origin) ? u.toString() : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get("Origin")), "Content-Type": "application/json" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const db = adminClient();
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = token ? await db.auth.getUser(token) : { data: { user: null } };
  const user = auth.user;
  if (!user) return reply({ error: "Sign in to subscribe." }, 401);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    // (No body: an action with nothing else.)
  }
  const { data: mine } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();

  try {
    switch (body.action) {
      case "stripe-checkout": {
        const back = returnTo(body.returnUrl);
        if (!back) return reply({ error: "Bad return page" }, 400);
        if (!env("STRIPE_SECRET_KEY") || !env("STRIPE_PRICE_ID")) return reply({ error: "Card payments aren't set up yet." }, 503);
        const done = new URL(back);
        done.searchParams.set("pro", "welcome");
        const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
          mode: "subscription",
          line_items: { 0: { price: env("STRIPE_PRICE_ID"), quantity: 1 } },
          success_url: done.toString(),
          cancel_url: back,
          client_reference_id: user.id,
          // Their customer from before, where they've had one (else Stripe makes one, with the email they give it).
          ...(mine?.stripe_customer ? { customer: mine.stripe_customer } : {}),
          // A first-timer (never had Pro, by any way: no row of theirs) gets the free week first — the card taken now,
          // the first $5 when it's up, nothing if they cancel before.
          subscription_data: { metadata: { user_id: user.id }, ...(mine ? {} : { trial_period_days: TRIAL_DAYS }) },
          allow_promotion_codes: true,
        });
        return reply({ url: session.url });
      }
      case "stripe-pass": {
        const back = returnTo(body.returnUrl);
        if (!back) return reply({ error: "Bad return page" }, 400);
        if (!isPass(body.kind)) return reply({ error: "Which pass?" }, 400);
        if (!env("STRIPE_SECRET_KEY")) return reply({ error: "Card payments aren't set up yet." }, 503);
        const blocked = passBlocked(mine, body.kind);
        if (blocked) return reply({ error: blocked }, 400);
        const done = new URL(back);
        done.searchParams.set("pro", "welcome");
        const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
          mode: "payment",
          line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: PASS_PRICES[body.kind] * 100, product_data: { name: PASS_NAMES[body.kind] } } } },
          success_url: done.toString(),
          cancel_url: back,
          client_reference_id: user.id,
          metadata: { user_id: user.id, pass: body.kind },
          // A customer either way — theirs from before, or a new one — so a refund finds them (see revokeStripe).
          ...(mine?.stripe_customer ? { customer: mine.stripe_customer } : { customer_creation: "always" }),
          payment_intent_data: { metadata: { user_id: user.id, pass: body.kind } },
          allow_promotion_codes: true,
        });
        return reply({ url: session.url });
      }
      case "paypal-pass-create": {
        if (!isPass(body.kind)) return reply({ error: "Which pass?" }, 400);
        const blocked = passBlocked(mine, body.kind);
        if (blocked) return reply({ error: blocked }, 400);
        const order = await paypal<{ id: string }>("POST", "/v2/checkout/orders", {
          intent: "CAPTURE",
          purchase_units: [
            {
              reference_id: body.kind,
              custom_id: user.id,
              description: PASS_NAMES[body.kind],
              amount: { currency_code: "USD", value: PASS_PRICES[body.kind].toFixed(2) },
            },
          ],
          payment_source: { paypal: { experience_context: { shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" } } },
        });
        return reply({ id: order.id });
      }
      case "paypal-pass-capture": {
        if (typeof body.id !== "string") return reply({ error: "No order" }, 400);
        const why = await capturePayPalPass(db, body.id, user.id);
        return why ? reply({ error: why }, 400) : reply({ ok: true });
      }
      case "stripe-portal": {
        const back = returnTo(body.returnUrl);
        if (!back || !mine?.stripe_customer) return reply({ error: "No card on file" }, 400);
        const session = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer: mine.stripe_customer, return_url: back });
        return reply({ url: session.url });
      }
      case "paypal-activate": {
        if (typeof body.id !== "string") return reply({ error: "No subscription" }, 400);
        const sub = await paypal<{ plan_id: string; custom_id?: string }>("GET", `/v1/billing/subscriptions/${encodeURIComponent(body.id)}`);
        const trialPlan = env("PAYPAL_TRIAL_PLAN_ID");
        const isTrial = trialPlan !== "" && sub.plan_id === trialPlan;
        if ((sub.plan_id !== env("PAYPAL_PLAN_ID") && !isTrial) || sub.custom_id !== user.id) return reply({ error: "That isn't your Commish Pro subscription" }, 400);
        // The free week's for first-timers only: anyone who's had Pro before has the one with the trial undone.
        if (isTrial && mine) {
          await paypal("POST", `/v1/billing/subscriptions/${encodeURIComponent(body.id)}/cancel`, { reason: "Free trial is for first-timers" });
          return reply({ error: "The free week is for first-time subscribers. Nothing was charged; subscribe again to start Pro." }, 400);
        }
        await syncPayPal(db, body.id, user.id);
        return reply({ ok: true });
      }
      case "cancel": {
        if (!mine || mine.status === "canceled") return reply({ ok: true });
        // (A pass has nothing to cancel: it was paid once, and just runs out.)
        if (typeof mine.external_id === "string" && isPass(mine.external_id.split(":")[0])) return reply({ ok: true });
        if (mine.provider === "stripe" && mine.external_id) {
          await stripe("POST", `subscriptions/${mine.external_id}`, { cancel_at_period_end: true });
          await syncStripe(db, mine.external_id, user.id);
        } else if (mine.provider === "paypal" && mine.external_id) {
          await paypal("POST", `/v1/billing/subscriptions/${mine.external_id}/cancel`, { reason: "Cancelled in Commish" });
          await syncPayPal(db, mine.external_id, user.id);
        }
        return reply({ ok: true });
      }
      case "resume": {
        if (mine?.provider !== "stripe" || !mine.external_id) return reply({ error: "Nothing to resume" }, 400);
        // Taken back the way it was recorded — Stripe takes one or the other, not both: an end date set (in Stripe's
        // dashboard, on newer API versions) cleared by "", else the cancel-at-period-end flag turned off.
        const sub = await stripe<{ cancel_at?: number | null }>("GET", `subscriptions/${mine.external_id}`);
        await stripe("POST", `subscriptions/${mine.external_id}`, sub.cancel_at ? { cancel_at: "" } : { cancel_at_period_end: false });
        await syncStripe(db, mine.external_id, user.id);
        return reply({ ok: true });
      }
      default:
        return reply({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Something went wrong" }, 502);
  }
});
