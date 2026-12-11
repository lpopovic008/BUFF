import test from "node:test";
import assert from "node:assert/strict";
import { hasPro, passOf, payMethods, paymentsOn, seasonEnd, subscriptionLine } from "./pro";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const day = (n: number) => new Date(NOW + n * 24 * 3600 * 1000).toISOString();

test("payMethods reads the ways to pay that are set up, in order, ignoring anything else", () => {
  assert.deepEqual(payMethods("stripe, PayPal"), ["stripe", "paypal"]);
  assert.deepEqual(payMethods("paypal,venmo,bitcoin,paypal"), ["paypal"]);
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
  assert.equal(hasPro({ provider: "stripe", status: "active", current_period_end: null }, NOW), false);
});

test("subscriptionLine says when it renews or ends", () => {
  const end = "2027-01-05T12:00:00Z";
  assert.equal(subscriptionLine({ provider: "stripe", status: "active", current_period_end: end }), "Renews Jan 5, 2027");
  assert.equal(subscriptionLine({ provider: "paypal", status: "canceling", current_period_end: end }), "Cancelled · Pro until Jan 5, 2027");
  assert.equal(subscriptionLine({ provider: "comp", status: "active", current_period_end: null }), "On the house");
});

test("passes: a season's to the end of the coming February, a lifetime's for good", () => {
  assert.equal(seasonEnd(Date.parse("2026-05-10T12:00:00Z")), "2027-03-01T12:00:00.000Z");
  assert.equal(seasonEnd(Date.parse("2026-10-01T12:00:00Z")), "2027-03-01T12:00:00.000Z");
  assert.equal(seasonEnd(Date.parse("2027-01-20T12:00:00Z")), "2027-03-01T12:00:00.000Z");
  assert.equal(seasonEnd(Date.parse("2027-03-01T13:00:00Z")), "2028-03-01T12:00:00.000Z");
  assert.equal(passOf({ external_id: "season:cs_123" }), "season");
  assert.equal(passOf({ external_id: "lifetime:5XY" }), "lifetime");
  assert.equal(passOf({ external_id: "sub_123" }), null);
  const lifetime = { provider: "paypal" as const, status: "active" as const, current_period_end: null, external_id: "lifetime:5XY" };
  assert.equal(hasPro(lifetime, NOW), true);
  assert.equal(hasPro({ ...lifetime, status: "canceled" }, NOW), false);
  assert.equal(subscriptionLine(lifetime), "Lifetime pass");
  const season = { provider: "stripe" as const, status: "active" as const, current_period_end: "2027-03-01T12:00:00.000Z", external_id: "season:cs_1" };
  assert.equal(hasPro(season, NOW), true);
  assert.equal(subscriptionLine(season), "Season pass · Pro until Feb 28, 2027");
});
