// What the billing functions (billing, billing-webhook) share: the two processors' REST APIs, called with plain fetch
// (no SDKs to keep in step), and turning either one's subscription into the app's own row (public.subscriptions — see
// supabase/schema.sql and docs/payments.md).
//
// Secrets (Supabase → Edge Functions → Secrets), each needed only for its own way to pay:
//   STRIPE_SECRET_KEY, STRIPE_PRICE_ID, STRIPE_WEBHOOK_SECRET
//   PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_PLAN_ID, PAYPAL_WEBHOOK_ID, PAYPAL_ENV ("sandbox" while testing),
//   PAYPAL_TRIAL_PLAN_ID (optional: the plan with a first-timer's free week in front)

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const env = (name: string) => (Deno.env.get(name) ?? "").trim();

/** The service-role client: it alone writes subscriptions (there's no policy letting anyone else). */
export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Provider = "stripe" | "paypal" | "comp";
export type Status = "active" | "canceling" | "past_due" | "canceled";
export interface SubscriptionRow {
  user_id: string;
  provider: Provider;
  status: Status;
  current_period_end: string | null;
  stripe_customer?: string | null;
  external_id?: string | null;
}

/**
 * Writes a user's subscription as a processor has it — unless they're given Pro free (comp), which nothing here
 * overwrites, or this is an older subscription of theirs ending while a newer one's what they have.
 */
export async function saveSubscription(db: SupabaseClient, row: SubscriptionRow): Promise<void> {
  const { data: was } = await db.from("subscriptions").select("provider, status, external_id").eq("user_id", row.user_id).maybeSingle();
  if (was?.provider === "comp") return;
  const stale = was && was.external_id && row.external_id && was.external_id !== row.external_id && row.status === "canceled" && was.status !== "canceled";
  if (stale) return;
  const { error } = await db.from("subscriptions").upsert({ ...row, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ---------- Passes ----------
// Pro bought once (see src/lib/pro.ts, which says the same for the app): a Season Pass to the end of the coming
// February, or a Lifetime Pass for good. Its row's external_id starts with its kind ("season:…", "lifetime:…").

export type PassKind = "season" | "lifetime";
/** What each costs, once (US dollars). */
export const PASS_PRICES: Record<PassKind, number> = { season: 20, lifetime: 100 };
export const PASS_NAMES: Record<PassKind, string> = { season: "Commish Pro Season Pass", lifetime: "Commish Pro Lifetime Pass" };
export const isPass = (kind: unknown): kind is PassKind => kind === "season" || kind === "lifetime";
export const passOf = (externalId: string | null | undefined): PassKind | null => {
  const kind = externalId?.split(":")[0];
  return isPass(kind) ? kind : null;
};

/** The end of the coming February for a Season Pass bought at `when`: midday March 1st (UTC). */
export function seasonEnd(when = Date.now()): string {
  const d = new Date(when);
  const year = d.getUTCMonth() >= 2 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  return new Date(Date.UTC(year, 2, 1, 12)).toISOString();
}

/**
 * Why `kind` can't be bought by someone whose row is `mine`, or null if it can: not over a monthly subscription still
 * renewing (cancel it first), nor anything that already covers as long (a lifetime, or this season's pass).
 */
export function passBlocked(mine: { provider: string; status: string; current_period_end: string | null; external_id?: string | null } | null, kind: PassKind): string | null {
  if (!mine || mine.status === "canceled") return null;
  const pass = passOf(mine.external_id);
  if (mine.provider === "comp" || pass === "lifetime") return "You already have Pro for good.";
  const ends = mine.current_period_end ? new Date(mine.current_period_end).getTime() : 0;
  if (ends <= Date.now()) return null;
  if (!pass && (mine.status === "active" || mine.status === "past_due")) return "Cancel your monthly subscription first (Settings → Commish Pro), then buy a pass.";
  if (kind === "season" && ends >= new Date(seasonEnd()).getTime()) return "You already have Pro through this season.";
  return null;
}

// ---------- Stripe ----------

/** Flattens nested params into Stripe's form encoding: { a: { b: 1 } } → "a[b]=1". */
function form(params: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(params).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) return [];
    if (typeof v === "object") return form(v as Record<string, unknown>, key);
    return [`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`];
  });
}

export async function stripe<T = Record<string, unknown>>(method: "GET" | "POST" | "DELETE", path: string, params?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "POST" && params ? form(params).join("&") : undefined,
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `Stripe: ${res.status}`);
  return body as T;
}

interface StripeSubscription {
  id: string;
  status: string;
  customer: string;
  cancel_at_period_end: boolean;
  /** When it's set to end (s) — how a cancellation's recorded when it's made in Stripe's own dashboard, on newer API
   * versions, in place of cancel_at_period_end. */
  cancel_at?: number | null;
  current_period_end?: number;
  items?: { data?: { current_period_end?: number }[] };
  metadata?: Record<string, string>;
}

/** A Stripe subscription as the app's row: its user from its metadata (set at checkout), or `userId` if given. */
export async function syncStripe(db: SupabaseClient, subscriptionId: string, userId?: string): Promise<void> {
  const sub = await stripe<StripeSubscription>("GET", `subscriptions/${subscriptionId}`);
  const user = userId ?? sub.metadata?.user_id;
  if (!user || sub.status === "incomplete") return;
  // Where the period's end is depends on the API version: the subscription's own, or (newer) its item's.
  const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  // Cancelled — whether in the app or in Stripe's dashboard, by either way Stripe records it — it's Pro to the end it's
  // set for: the period's end, or a date before it.
  const ending = sub.cancel_at_period_end || !!sub.cancel_at;
  const end = sub.cancel_at && periodEnd ? Math.min(sub.cancel_at, periodEnd) : (sub.cancel_at ?? periodEnd);
  const status: Status =
    sub.status === "active" || sub.status === "trialing"
      ? ending
        ? "canceling"
        : "active"
      : sub.status === "past_due" || sub.status === "unpaid"
        ? "past_due"
        : "canceled";
  await saveSubscription(db, {
    user_id: user,
    provider: "stripe",
    status,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    stripe_customer: sub.customer,
    external_id: sub.id,
  });
}

/**
 * A refund of one of a Stripe customer's payments: the month it paid for isn't paid any more, so their Pro ends now —
 * their subscription cancelled at Stripe there and then (not at the period's end), so it neither renews nor, read
 * fresh later, puts Pro back.
 */
export async function revokeStripe(db: SupabaseClient, customer: string): Promise<void> {
  const { data: row } = await db.from("subscriptions").select("user_id, provider, external_id").eq("stripe_customer", customer).maybeSingle();
  if (!row || row.provider !== "stripe") return;
  // (A pass is no subscription at Stripe: nothing there to cancel, only its Pro to end.)
  if (row.external_id && !passOf(row.external_id)) {
    const sub = await stripe<StripeSubscription>("GET", `subscriptions/${row.external_id}`);
    if (sub.status !== "canceled" && sub.status !== "incomplete_expired") await stripe("DELETE", `subscriptions/${row.external_id}`);
  }
  await saveSubscription(db, {
    user_id: row.user_id,
    provider: "stripe",
    status: "canceled",
    current_period_end: new Date().toISOString(),
    stripe_customer: customer,
    external_id: row.external_id,
  });
}

/**
 * A pass bought by card (Stripe Checkout, `sessionId`): read fresh from Stripe and, paid, saved — to the end of the
 * coming February from the day it was bought, or for good.
 */
export async function grantStripePass(db: SupabaseClient, sessionId: string): Promise<void> {
  const session = await stripe<{
    id: string;
    mode: string;
    payment_status: string;
    created: number;
    customer: string | null;
    client_reference_id: string | null;
    metadata?: Record<string, string>;
  }>("GET", `checkout/sessions/${sessionId}`);
  const kind = session.metadata?.pass;
  const user = session.client_reference_id ?? session.metadata?.user_id;
  if (session.mode !== "payment" || session.payment_status !== "paid" || !isPass(kind) || !user) return;
  await saveSubscription(db, {
    user_id: user,
    provider: "stripe",
    status: "active",
    current_period_end: kind === "season" ? seasonEnd(session.created * 1000) : null,
    stripe_customer: session.customer,
    external_id: `${kind}:${session.id}`,
  });
}

/** Whether a webhook's body is Stripe's own: its signature, an HMAC of the timestamp and body, within five minutes. */
export async function stripeSigned(payload: string, header: string | null): Promise<boolean> {
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const signed = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return signed.some((s) => s.length === hex.length && timingSafeEqual(s, hex));
}

function timingSafeEqual(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- PayPal ----------

const paypalBase = () => (env("PAYPAL_ENV") === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com");

async function paypalToken(): Promise<string> {
  const res = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${env("PAYPAL_CLIENT_ID")}:${env("PAYPAL_CLIENT_SECRET")}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error_description ?? `PayPal: ${res.status}`);
  return body.access_token;
}

export async function paypal<T = Record<string, unknown>>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${paypalBase()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await paypalToken()}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return {} as T;
  const out = await res.json();
  if (!res.ok) throw new Error(out?.message ?? `PayPal: ${res.status}`);
  return out as T;
}

interface PayPalSubscription {
  id: string;
  status: string;
  plan_id: string;
  custom_id?: string;
  /** When its first charge is: later than now for one resumed after a cancellation (see PayPalSubscribe's start). */
  start_time?: string;
  billing_info?: { next_billing_time?: string };
}

/**
 * A PayPal subscription as the app's row — its user the one it was started for (custom_id), or `userId`. Cancelled, it
 * stays Pro to the end of what's been paid for (kept from before: PayPal stops saying when that is).
 */
export async function syncPayPal(db: SupabaseClient, subscriptionId: string, userId?: string): Promise<PayPalSubscription> {
  const sub = await paypal<PayPalSubscription>("GET", `/v1/billing/subscriptions/${subscriptionId}`);
  const user = userId ?? sub.custom_id;
  if (!user) return sub;
  const { data: was } = await db.from("subscriptions").select("status, current_period_end, external_id").eq("user_id", user).maybeSingle();
  const kept = was?.external_id === sub.id ? (was?.current_period_end ?? null) : null;
  // Cancelled and already ended here (its payment refunded, see revokePayPal): kept ended, whatever's still said of it.
  if (sub.status === "CANCELLED" && was?.external_id === sub.id && was?.status === "canceled") return sub;
  // Approved to start later (resumed after a cancellation, its first charge when the month already paid for ends):
  // renewing, on that day — PayPal may hold it APPROVED, not yet ACTIVE, until then.
  const startsLater = sub.status === "APPROVED" && !!sub.start_time && new Date(sub.start_time).getTime() > Date.now();
  const end = sub.billing_info?.next_billing_time ?? (startsLater ? sub.start_time! : kept);
  const live = end !== null && new Date(end).getTime() > Date.now();
  const status: Status =
    sub.status === "ACTIVE" || startsLater ? "active" : sub.status === "SUSPENDED" ? "past_due" : sub.status === "CANCELLED" && live ? "canceling" : "canceled";
  if (sub.status === "APPROVAL_PENDING" || (sub.status === "APPROVED" && !startsLater)) return sub;
  await saveSubscription(db, { user_id: user, provider: "paypal", status, current_period_end: end, external_id: sub.id });
  return sub;
}

/**
 * A refund of a PayPal subscription's payment (`saleId`, the payment refunded): the month it paid for isn't paid any
 * more, so its Pro ends now — the subscription cancelled at PayPal if it's still running, and its row ended as of now
 * (so a later look at it, which finds no paid-up date left, keeps it ended).
 */
export async function revokePayPal(db: SupabaseClient, saleId: string): Promise<void> {
  const sale = await paypal<{ billing_agreement_id?: string }>("GET", `/v1/payments/sale/${saleId}`);
  const id = sale.billing_agreement_id;
  if (!id) return;
  const sub = await paypal<PayPalSubscription>("GET", `/v1/billing/subscriptions/${id}`);
  const user = sub.custom_id;
  if (!user) return;
  if (sub.status === "ACTIVE" || sub.status === "SUSPENDED") {
    await paypal("POST", `/v1/billing/subscriptions/${id}/cancel`, { reason: "Payment refunded" });
  }
  await saveSubscription(db, { user_id: user, provider: "paypal", status: "canceled", current_period_end: new Date().toISOString(), external_id: id });
}

/**
 * A pass bought with PayPal (its order, `orderId`): checked — theirs, the pass's price, in dollars — and taken (unless
 * it already has been), then saved, its capture's id after its kind. Returns why not, if it couldn't be.
 */
export async function capturePayPalPass(db: SupabaseClient, orderId: string, userId: string): Promise<string | null> {
  type Unit = { reference_id?: string; custom_id?: string; amount?: { currency_code: string; value: string }; payments?: { captures?: { id: string; status: string }[] } };
  let order = await paypal<{ status: string; purchase_units?: Unit[] }>("GET", `/v2/checkout/orders/${encodeURIComponent(orderId)}`);
  const unit = order.purchase_units?.[0];
  const kind = unit?.reference_id;
  if (!unit || !isPass(kind) || unit.custom_id !== userId) return "That isn't your Commish Pro pass.";
  if (unit.amount?.currency_code !== "USD" || Number(unit.amount.value) !== PASS_PRICES[kind]) return "That pass's price isn't right.";
  if (order.status === "APPROVED") order = await paypal("POST", `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {});
  const capture = order.purchase_units?.[0]?.payments?.captures?.[0];
  if (order.status !== "COMPLETED" || !capture || capture.status !== "COMPLETED") return "PayPal didn't finish the payment. Nothing was charged.";
  await saveSubscription(db, {
    user_id: userId,
    provider: "paypal",
    status: "active",
    current_period_end: kind === "season" ? seasonEnd() : null,
    external_id: `${kind}:${capture.id}`,
  });
  return null;
}

/** A PayPal pass's payment refunded (`captureId`, the payment): its Pro ends now. */
export async function revokePayPalPass(db: SupabaseClient, captureId: string): Promise<void> {
  const { data: rows } = await db.from("subscriptions").select("user_id, external_id").eq("provider", "paypal").like("external_id", `%:${captureId}`);
  for (const row of rows ?? []) {
    if (!passOf(row.external_id)) continue;
    await saveSubscription(db, { user_id: row.user_id, provider: "paypal", status: "canceled", current_period_end: new Date().toISOString(), external_id: row.external_id });
  }
}

/** Whether a webhook's body is PayPal's own: asked of PayPal itself, with the webhook's id. */
export async function paypalSigned(headers: Headers, event: unknown): Promise<boolean> {
  const id = env("PAYPAL_WEBHOOK_ID");
  if (!id) return false;
  const h = (name: string) => headers.get(name) ?? "";
  const out = await paypal<{ verification_status?: string }>("POST", "/v1/notifications/verify-webhook-signature", {
    auth_algo: h("paypal-auth-algo"),
    cert_url: h("paypal-cert-url"),
    transmission_id: h("paypal-transmission-id"),
    transmission_sig: h("paypal-transmission-sig"),
    transmission_time: h("paypal-transmission-time"),
    webhook_id: id,
    webhook_event: event,
  });
  return out.verification_status === "SUCCESS";
}
