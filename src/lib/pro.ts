// Commish Pro: $5 a month for the extras that cost to run or are the commissioner's own (AI write-ups, the export's
// themes and splits, the payouts tools) — see docs/payments.md. Who has it is the account's row in
// public.subscriptions, kept by the billing functions; nothing here can grant it.

/** The price, a month (US dollars). */
export const PRO_PRICE = 5;
/** A first-timer's free trial (days): the card or PayPal taken at the start, the first charge when it's up — nothing,
 * if they cancel before (see the billing function, and PayPal's trial plan in docs/payments.md). */
export const TRIAL_DAYS = 7;
/** How many player graphs on the home page are shown in full without Pro (see PointsGraphGrid): the rest are up, but
 * blurred, "Pro" over them. With Pro, all of them (up to four). */
export const FREE_GRAPHS = 1;

export type PayMethod = "stripe" | "paypal";

/**
 * The ways to pay that are set up (the NEXT_PUBLIC_PAY_METHODS build variable, e.g. "stripe,paypal"), in that
 * order. None set up, and nothing's locked behind Pro at all — everyone has everything, as before it existed.
 */
export function payMethods(raw = process.env.NEXT_PUBLIC_PAY_METHODS ?? ""): PayMethod[] {
  const known: PayMethod[] = ["stripe", "paypal"];
  return [...new Set(raw.split(",").map((s) => s.trim().toLowerCase()))].filter((m): m is PayMethod => (known as string[]).includes(m));
}

/** Whether anything's locked behind Pro yet: only once there's some way to pay for it. */
export const paymentsOn = (methods = payMethods()) => methods.length > 0;

/** Pro bought once rather than monthly: for a season (to the end of the coming February), or for good. */
export type PassKind = "season" | "lifetime";
/** What each pass costs, once (US dollars). */
export const PASS_PRICES: Record<PassKind, number> = { season: 20, lifetime: 100 };

export interface Subscription {
  provider: "stripe" | "paypal" | "comp";
  status: "active" | "canceling" | "past_due" | "canceled";
  current_period_end: string | null;
  /** The processor's id for it — a pass's starts with its kind ("season:…", "lifetime:…"), see passOf. */
  external_id?: string | null;
}

/** Which pass a subscription is, if it's one (its id says: "season:…", "lifetime:…"), else null — a monthly one. */
export function passOf(sub: Pick<Subscription, "external_id"> | null): PassKind | null {
  const kind = sub?.external_id?.split(":")[0];
  return kind === "season" || kind === "lifetime" ? kind : null;
}

/**
 * When a Season Pass bought at `when` ends: the end of the coming February — bought from March on, next year's; in
 * January or February, this one's (the season it's in). Midday on March 1st (UTC), so it's still February's last day
 * everywhere in the US.
 */
export function seasonEnd(when = Date.now()): string {
  const d = new Date(when);
  const year = d.getUTCMonth() >= 2 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  return new Date(Date.UTC(year, 2, 1, 12)).toISOString();
}

/**
 * Whether a subscription has Pro now: active, cancelled but not yet run out, or a renewal failing while the processor
 * retries (a few days' grace, so a card's hiccup never locks anyone out) — to the end of what's been paid for. Given
 * free (comp), or a Lifetime Pass, with no end: always.
 */
export function hasPro(sub: Subscription | null, now = Date.now()): boolean {
  if (!sub || sub.status === "canceled") return false;
  if (sub.current_period_end === null) return sub.provider === "comp" || passOf(sub) === "lifetime";
  const graceMs = sub.status === "past_due" ? 7 * 24 * 3600 * 1000 : 0;
  return new Date(sub.current_period_end).getTime() + graceMs > now;
}

/** The last day a pass ending at `end` (March 1st, midday) covers: February's last, as it's said ("Feb 28, 2027"). */
export const lastDay = (end: string) =>
  new Date(new Date(end).getTime() - 24 * 3600 * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** How a subscription reads in Settings: "Renews Jan 5", "Cancelled · Pro until Jan 5", "Season pass · Pro until Feb 28". */
export function subscriptionLine(sub: Subscription): string {
  if (sub.provider === "comp") return "On the house";
  const pass = passOf(sub);
  if (pass === "lifetime") return sub.status === "canceled" ? "Cancelled" : "Lifetime pass";
  if (pass === "season") return sub.status === "canceled" || !sub.current_period_end ? "Cancelled" : `Season pass · Pro until ${lastDay(sub.current_period_end)}`;
  const day = sub.current_period_end ? new Date(sub.current_period_end).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  if (sub.status === "past_due") return "Your last payment didn't go through";
  if (sub.status === "canceled") return "Cancelled";
  return sub.status === "canceling" ? `Cancelled · Pro until ${day}` : `Renews ${day}`;
}
