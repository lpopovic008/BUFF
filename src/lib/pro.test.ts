import test from "node:test";
import assert from "node:assert/strict";
import { hasPro, payMethods, paymentsOn, subscriptionLine, venmoPayUrl } from "./pro";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const day = (n: number) => new Date(NOW + n * 24 * 3600 * 1000).toISOString();

test("payMethods reads the ways to pay that are set up, in order, ignoring anything else", () => {
  assert.deepEqual(payMethods("stripe, PayPal,venmo"), ["stripe", "paypal", "venmo"]);
  assert.deepEqual(payMethods("venmo,bitcoin,venmo"), ["venmo"]);
  assert.deepEqual(payMethods(""), []);
  assert.equal(paymentsOn([]), false);
  assert.equal(paymentsOn(["stripe"]), true);
});

test("hasPro: active or cancelled to the end of what's paid for, a failing renewal a week's grace, comp always", () => {
  assert.equal(hasPro(null, NOW), false);
  assert.equal(hasPro({ provider: "stripe", status: "active", current_period_end: day(10) }, NOW), true);
  assert.equal(hasPro({ provider: "stripe", status: "active", current_period_end: day(-1) }, NOW), false);
  assert.equal(hasPro({ provider: "paypal", status: "canceling", current_period_end: day(3) }, NOW), true);
  assert.equal(hasPro({ provider: "paypal", status: "canceling", current_period_end: day(-3) }, NOW), false);
  assert.equal(hasPro({ provider: "stripe", status: "past_due", current_period_end: day(-3) }, NOW), true);
  assert.equal(hasPro({ provider: "stripe", status: "past_due", current_period_end: day(-8) }, NOW), false);
  assert.equal(hasPro({ provider: "stripe", status: "canceled", current_period_end: day(10) }, NOW), false);
  assert.equal(hasPro({ provider: "comp", status: "active", current_period_end: null }, NOW), true);
  assert.equal(hasPro({ provider: "venmo", status: "active", current_period_end: null }, NOW), false);
});

test("venmoPayUrl fills in who, how much and the code to match the payment by", () => {
  assert.equal(venmoPayUrl("@Commish-Pay", "COMMISH-7F3KQ"), "https://venmo.com/Commish-Pay?txn=pay&amount=5.00&note=COMMISH-7F3KQ");
});

test("subscriptionLine says when it renews, ends or runs out", () => {
  const end = "2027-01-05T12:00:00Z";
  assert.equal(subscriptionLine({ provider: "stripe", status: "active", current_period_end: end }), "Renews Jan 5, 2027");
  assert.equal(subscriptionLine({ provider: "paypal", status: "canceling", current_period_end: end }), "Cancelled · Pro until Jan 5, 2027");
  assert.equal(subscriptionLine({ provider: "venmo", status: "active", current_period_end: end }), "Paid through Jan 5, 2027");
  assert.equal(subscriptionLine({ provider: "comp", status: "active", current_period_end: null }), "On the house");
});
