// billing-webhook: where Stripe and PayPal tell the app a subscription's changed — started, renewed, a renewal failed,
// cancelled, ended, a payment refunded (which ends Pro there and then) — so Commish Pro follows it without the user
// opening the app (see docs/payments.md). One URL per processor: …/billing-webhook?provider=stripe and
// …/billing-webhook?provider=paypal.
//
// Every event's checked as the processor's own before anything's done with it (Stripe's signature; PayPal asked
// itself), then the subscription's read fresh from the processor and saved — never trusted from the event's body.
//
// "Verify JWT" must be off: the processors send no user's token (the deploy workflow passes --no-verify-jwt).

import { adminClient, grantStripePass, paypalSigned, revokePayPal, revokePayPalPass, revokeStripe, stripeSigned, syncPayPal, syncStripe } from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const provider = new URL(req.url).searchParams.get("provider");
  const payload = await req.text();
  const db = adminClient();
  try {
    if (provider === "stripe") {
      if (!(await stripeSigned(payload, req.headers.get("Stripe-Signature")))) return new Response("Bad signature", { status: 400 });
      const event = JSON.parse(payload) as { type: string; data: { object: Record<string, unknown> } };
      const object = event.data.object;
      if (event.type === "checkout.session.completed" && object.mode === "payment" && typeof object.id === "string") {
        // A pass, bought once by card.
        await grantStripePass(db, object.id);
      } else if (event.type === "checkout.session.completed" && typeof object.subscription === "string") {
        await syncStripe(db, object.subscription, typeof object.client_reference_id === "string" ? object.client_reference_id : undefined);
      } else if (event.type.startsWith("customer.subscription.") && typeof object.id === "string") {
        await syncStripe(db, object.id);
      } else if (event.type.startsWith("invoice.") && typeof object.subscription === "string") {
        await syncStripe(db, object.subscription);
      } else if (event.type === "charge.refunded" && typeof object.customer === "string") {
        // A payment refunded: what it paid for isn't paid any more, so Pro ends now.
        await revokeStripe(db, object.customer);
      }
      return new Response("ok");
    }
    if (provider === "paypal") {
      const event = JSON.parse(payload) as { event_type: string; resource: Record<string, unknown> };
      if (!(await paypalSigned(req.headers, event))) return new Response("Bad signature", { status: 400 });
      if (event.event_type === "PAYMENT.SALE.REFUNDED") {
        // A payment refunded: what it paid for isn't paid any more, so Pro ends now.
        if (typeof event.resource.sale_id === "string") await revokePayPal(db, event.resource.sale_id);
        return new Response("ok");
      }
      if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
        // A pass's payment refunded: the capture it was is the refund's "up" link's last part.
        const links = Array.isArray(event.resource.links) ? (event.resource.links as { rel?: string; href?: string }[]) : [];
        const up = links.find((l) => l.rel === "up")?.href?.split("/").pop();
        if (up) await revokePayPalPass(db, up);
        return new Response("ok");
      }
      const id = event.event_type.startsWith("BILLING.SUBSCRIPTION.")
        ? event.resource.id
        : event.event_type === "PAYMENT.SALE.COMPLETED"
          ? event.resource.billing_agreement_id
          : null;
      if (typeof id === "string") await syncPayPal(db, id);
      return new Response("ok");
    }
    return new Response("Which processor?", { status: 400 });
  } catch (e) {
    // A 5xx: the processor sends it again later.
    return new Response(e instanceof Error ? e.message : "Failed", { status: 500 });
  }
});
