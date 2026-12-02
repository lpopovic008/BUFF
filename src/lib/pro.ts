// Commish Pro: $5 a month for the extras that cost to run or are the commissioner's own (AI write-ups, the export's
// themes and splits, the payouts tools) — see docs/payments.md. Who has it is the account's row in
// public.subscriptions, kept by the billing functions; nothing here can grant it.

/** The price, a month (US dollars). */
export const PRO_PRICE = 5;

export type PayMethod = "stripe" | "paypal" | "venmo";

/**
 * The ways to pay that are set up (the NEXT_PUBLIC_PAY_METHODS build variable, e.g. "stripe,paypal,venmo"), in that
 * order. None set up, and nothing's locked behind Pro at all — everyone has everything, as before it existed.
 */
export function payMethods(raw = process.env.NEXT_PUBLIC_PAY_METHODS ?? ""): PayMethod[] {
  const known: PayMethod[] = ["stripe", "paypal", "venmo"];
  return [...new Set(raw.split(",").map((s) => s.trim().toLowerCase()))].filter((m): m is PayMethod => (known as string[]).includes(m));
}

/** Whether anything's locked behind Pro yet: only once there's some way to pay for it. */
export const paymentsOn = (methods = payMethods()) => methods.length > 0;

export interface Subscription {
  provider: "stripe" | "paypal" | "venmo" | "comp";
  status: "active" | "canceling" | "past_due" | "canceled";
  current_period_end: string | null;
}

/**
 * Whether a subscription has Pro now: active, cancelled but not yet run out, or a renewal failing while the processor
 * retries (a few days' grace, so a card's hiccup never locks anyone out) — to the end of what's been paid for. Given
 * free (comp) with no end, always.
 */
export function hasPro(sub: Subscription | null, now = Date.now()): boolean {
  if (!sub || sub.status === "canceled") return false;
  if (sub.current_period_end === null) return sub.provider === "comp";
  const graceMs = sub.status === "past_due" ? 7 * 24 * 3600 * 1000 : 0;
  return new Date(sub.current_period_end).getTime() + graceMs > now;
}

/** Venmo's page to pay `handle` a month of Pro with `code` in the note — opening the Venmo app on a phone that has it. */
export function venmoPayUrl(handle: string, code: string, amount = PRO_PRICE): string {
  const who = handle.replace(/^@/, "");
  return `https://venmo.com/${encodeURIComponent(who)}?txn=pay&amount=${amount.toFixed(2)}&note=${encodeURIComponent(code)}`;
}

/** How a subscription reads in Settings: "Renews Jan 5", "Ends Jan 5", "Paid through Jan 5". */
export function subscriptionLine(sub: Subscription): string {
  if (sub.provider === "comp") return "On the house";
  const day = sub.current_period_end ? new Date(sub.current_period_end).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  if (sub.status === "past_due") return "Your last payment didn't go through";
  if (sub.status === "canceled") return "Cancelled";
  if (sub.provider === "venmo") return sub.status === "canceling" ? `Ends ${day}` : `Paid through ${day}`;
  return sub.status === "canceling" ? `Cancelled · Pro until ${day}` : `Renews ${day}`;
}
