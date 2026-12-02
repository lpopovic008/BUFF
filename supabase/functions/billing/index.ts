// billing: everything a signed-in user does about Commish Pro from Settings (see docs/payments.md) — POST
// { action, ... } with their session token (supabase-js's functions.invoke sends it), checked here:
//
//   stripe-checkout { returnUrl }  → { url }  Stripe's own checkout page, $5/month, back to returnUrl after.
//   stripe-portal   { returnUrl }  → { url }  Stripe's page for their card and invoices.
//   paypal-activate { id }         → { ok }   The PayPal subscription they just approved (in PayPal's own button),
//                                              checked with PayPal — that it's ours, active and theirs — and saved.
//   cancel                         → { ok }   Cancels renewal, one tap: Pro to the end of what's paid for.
//   resume                         → { ok }   Stripe only: takes a cancellation back before the period ends.
//   venmo-claim                    → { code, handle }  The code to put in their Venmo payment's note.
//   admin-pending                  → { admin, claims }  The owner's Venmo payments to approve (ADMIN_USER_IDS).
//   venmo-approve { code }         → { ok }   The owner: a month of Pro for the user that code's theirs.
//
// "Verify JWT" stays on: the caller sends a signed-in user's token.

import { addMonths, adminClient, env, paypal, stripe, syncPayPal, syncStripe, saveSubscription } from "../_shared/billing.ts";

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

/** The codes put in Venmo notes: no letters that read as others (0/O, 1/I/L). */
const CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCode = () => `COMMISH-${[...crypto.getRandomValues(new Uint8Array(5))].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("")}`;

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
  const isAdmin = env("ADMIN_USER_IDS").split(",").map((s) => s.trim()).includes(user.id);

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
          subscription_data: { metadata: { user_id: user.id } },
          allow_promotion_codes: true,
        });
        return reply({ url: session.url });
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
        if (sub.plan_id !== env("PAYPAL_PLAN_ID") || sub.custom_id !== user.id) return reply({ error: "That isn't your Commish Pro subscription" }, 400);
        await syncPayPal(db, body.id, user.id);
        return reply({ ok: true });
      }
      case "cancel": {
        if (!mine || mine.status === "canceled") return reply({ ok: true });
        if (mine.provider === "stripe" && mine.external_id) {
          await stripe("POST", `subscriptions/${mine.external_id}`, { cancel_at_period_end: true });
          await syncStripe(db, mine.external_id, user.id);
        } else if (mine.provider === "paypal" && mine.external_id) {
          await paypal("POST", `/v1/billing/subscriptions/${mine.external_id}/cancel`, { reason: "Cancelled in Commish" });
          await syncPayPal(db, mine.external_id, user.id);
        } else if (mine.provider === "venmo") {
          // Nothing renews: it just runs out. Marked so Settings says so.
          await saveSubscription(db, { ...mine, status: "canceling" });
        }
        return reply({ ok: true });
      }
      case "resume": {
        if (mine?.provider !== "stripe" || !mine.external_id) return reply({ error: "Nothing to resume" }, 400);
        await stripe("POST", `subscriptions/${mine.external_id}`, { cancel_at_period_end: false });
        await syncStripe(db, mine.external_id, user.id);
        return reply({ ok: true });
      }
      case "venmo-claim": {
        if (!env("VENMO_HANDLE")) return reply({ error: "Venmo isn't set up yet." }, 503);
        // Their open code, if they've one waiting; else a new one.
        const { data: open } = await db.from("venmo_claims").select("code").eq("user_id", user.id).is("approved_at", null).maybeSingle();
        let code = open?.code as string | undefined;
        if (!code) {
          code = newCode();
          const { error } = await db.from("venmo_claims").insert({ code, user_id: user.id });
          if (error) throw new Error(error.message);
        }
        return reply({ code, handle: env("VENMO_HANDLE") });
      }
      case "admin-pending": {
        if (!isAdmin) return reply({ admin: false, claims: [] });
        const { data } = await db.from("venmo_claims").select("code, created_at").is("approved_at", null).order("created_at", { ascending: false }).limit(50);
        return reply({ admin: true, claims: data ?? [] });
      }
      case "venmo-approve": {
        if (!isAdmin) return reply({ error: "Only the owner can approve payments." }, 403);
        const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
        const { data: claim } = await db.from("venmo_claims").select("user_id, approved_at").eq("code", code).maybeSingle();
        if (!claim) return reply({ error: `No payment's waiting with the code ${code}` }, 404);
        const { data: theirs } = await db.from("subscriptions").select("*").eq("user_id", claim.user_id).maybeSingle();
        // On from the end of what they've paid for already by Venmo (paying ahead), else from now.
        const paidTo = theirs?.provider === "venmo" && theirs.current_period_end ? new Date(theirs.current_period_end) : new Date(0);
        const from = paidTo.getTime() > Date.now() ? paidTo : new Date();
        await saveSubscription(db, { user_id: claim.user_id, provider: "venmo", status: "active", current_period_end: addMonths(from, 1).toISOString(), external_id: code });
        await db.from("venmo_claims").update({ approved_at: new Date().toISOString() }).eq("code", code);
        return reply({ ok: true });
      }
      default:
        return reply({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Something went wrong" }, 502);
  }
});
