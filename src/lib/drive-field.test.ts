import test from "node:test";
import assert from "node:assert/strict";
import { barCenter, barWidth, currentDrive, driveBars, playKind } from "./drive-field";
import { GamePlay } from "./play-by-play";

const play = (id: string, extra: Partial<GamePlay>): GamePlay => ({
  id,
  gameId: "g",
  sequence: Number(id),
  text: "",
  type: "Rush",
  period: 1,
  clock: "10:00",
  offense: "BUF",
  scoring: false,
  turnover: false,
  yards: 0,
  redZone: false,
  downDistance: "1st & 10",
  yardsToEndzone: 75,
  at: null,
  ...extra,
});

test("a play's kind: runs, passes (sacks among them), punts, kicks, penalties", () => {
  assert.equal(playKind({ type: "Rush", text: "" }), "run");
  assert.equal(playKind({ type: "Pass Reception", text: "" }), "pass");
  assert.equal(playKind({ type: "Pass Incompletion", text: "" }), "pass");
  assert.equal(playKind({ type: "Sack", text: "" }), "pass");
  assert.equal(playKind({ type: "Passing Touchdown", text: "" }), "pass");
  assert.equal(playKind({ type: "Rushing Touchdown", text: "" }), "run");
  assert.equal(playKind({ type: "Punt", text: "" }), "punt");
  assert.equal(playKind({ type: "Field Goal Good", text: "" }), "kick");
  assert.equal(playKind({ type: "Penalty", text: "" }), "penalty");
});

test("the drive on: the latest drive's plays from scrimmage, or none once the ball's changed hands", () => {
  const plays = [
    play("1", { offense: "MIA", drive: "d1", yardsToEndzone: 70 }),
    play("2", { offense: "MIA", drive: "d1", type: "Punt", yards: 45, yardsToEndzone: 62 }),
    play("3", { offense: "BUF", drive: "d2", type: "Kickoff", yardsToEndzone: undefined }),
    play("4", { offense: "BUF", drive: "d2", yardsToEndzone: 75, yards: 6 }),
    // The scoreboard's latest, with no drive id yet.
    play("5", { offense: "BUF", yardsToEndzone: 69, type: "Pass Reception", yards: 12 }),
  ];
  const drive = currentDrive(plays, "BUF");
  assert.equal(drive.team, "BUF");
  assert.deepEqual(drive.plays.map((p) => p.id), ["4", "5"]);
  assert.deepEqual(currentDrive(plays.slice(0, 2), "BUF"), { team: "BUF", plays: [] });
  assert.deepEqual(currentDrive([], "KC"), { team: "KC", plays: [] });
});

test("bars run from where a play was snapped to where it ended, labelled by what happened", () => {
  const bars = driveBars([
    play("1", { yardsToEndzone: 75, yards: 6 }),
    play("2", { yardsToEndzone: 69, yards: 0, type: "Pass Incompletion" }),
    play("3", { yardsToEndzone: 69, yards: -7, type: "Sack" }),
    play("4", { yardsToEndzone: 76, yards: 44, type: "Punt" }),
    play("5", { yardsToEndzone: 8, yards: 8, type: "Rushing Touchdown", scoring: true }),
  ]);
  assert.deepEqual(bars.map((b) => [b.kind, b.from, b.to, b.label]), [
    ["run", 75, 69, "+6"],
    ["pass", 69, 69, "INC"],
    ["pass", 69, 76, "\u22127"],
    ["punt", 76, 32, "PUNT 44"],
    ["run", 8, 0, "TD"],
  ]);
});

test("bars side by side, centered: one in the middle, narrower to fit more", () => {
  assert.equal(barCenter(0, 1, 4), 0);
  assert.deepEqual([0, 1].map((i) => barCenter(i, 2, 4)), [-2.5, 2.5]);
  assert.equal(barWidth(1, 24, 4), 4);
  assert.equal(barWidth(20, 24, 4), 24 / 24.75);
});
