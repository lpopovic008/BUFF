import test from "node:test";
import assert from "node:assert/strict";
import { readWeeklyStats, STAT_METRICS, statsForWeeks, weekRange, weekSpanLabel } from "./season-stats";

const weekly = readWeeklyStats({
  updatedAt: null,
  season: "2026",
  throughWeek: 4,
  keys: ["gp", "pts_ppr", "rush_att", "rec_tgt", "rec"],
  weeks: {
    // Trailing zeros left off, as the file keeps them.
    "1": { a: [1, 10, 10], b: [1, 20, 2, 8, 6] },
    "2": { a: [1, 30, 12, 3, 2] },
    "3": { a: [1, 5, 8], b: [1, 9, 0, 5, 3] },
    "4": { b: [1, 25, 1, 9, 7] },
  },
});

test("weekRange reads a span of weeks against how far the season's gone", () => {
  assert.equal(weekRange("season", 14), null);
  assert.deepEqual(weekRange("last4", 14), { from: 11, to: 14 });
  // As many weeks as have been played, or more: the whole season.
  assert.equal(weekRange("last4", 3), null);
  assert.deepEqual(weekRange("w7-7", 14), { from: 7, to: 7 });
  assert.deepEqual(weekRange("w5-9", 14), { from: 5, to: 9 });
  // Past what's been played: up to it.
  assert.deepEqual(weekRange("w5-20", 14), { from: 5, to: 14 });
  assert.equal(weekRange("w1-14", 14), null);
  assert.equal(weekRange("w5-9", null), null);
});

test("weekSpanLabel names a span as it reads", () => {
  assert.equal(weekSpanLabel("season", 14), "Season");
  assert.equal(weekSpanLabel("last4", 14), "Last 4 weeks");
  assert.equal(weekSpanLabel("w7-7", 14), "Week 7");
  assert.equal(weekSpanLabel("w5-9", 14), "Weeks 5–9");
});

test("statsForWeeks sums each player's weeks in the span, and every stat works from the sums", () => {
  const two = statsForWeeks(weekly, 2, 3);
  assert.deepEqual(two.byPlayer.get("a"), { gp: 2, pts_ppr: 35, rush_att: 20, rec_tgt: 3, rec: 2 });
  assert.deepEqual(two.byPlayer.get("b"), { gp: 1, pts_ppr: 9, rush_att: 0, rec_tgt: 5, rec: 3 });
  assert.equal(two.throughWeek, 3);
  // Only those who played in it.
  assert.equal(statsForWeeks(weekly, 4, 4).byPlayer.has("a"), false);

  const ppo = STAT_METRICS.find((m) => m.id === "ppo")!;
  const ppg = STAT_METRICS.find((m) => m.id === "ppg")!;
  // 35 points over 20 carries and 3 targets; 17.5 a game.
  assert.ok(Math.abs(ppo.of(two.byPlayer.get("a")!)! - 35 / 23) < 1e-9);
  assert.equal(ppg.of(two.byPlayer.get("a")!), 17.5);
});
