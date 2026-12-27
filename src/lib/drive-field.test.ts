import test from "node:test";
import assert from "node:assert/strict";
import { barCenter, currentDrive, driveBars, isSnap, kickReturn, playKind } from "./drive-field";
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

test("only snaps make the drive: not the end of a quarter, a timeout or the two-minute warning", () => {
  const plays = [
    play("1", { drive: "d1", yardsToEndzone: 75, yards: 8 }),
    play("2", { drive: "d1", type: "End Period", text: "END QUARTER 1", yardsToEndzone: 67 }),
    play("3", { drive: "d1", type: "Timeout", text: "Timeout #1 by BUF at 15:00.", yardsToEndzone: 67 }),
    play("4", { drive: "d1", type: "Two-minute warning", text: "Two-Minute Warning", yardsToEndzone: 67 }),
    play("5", { drive: "d1", type: "Pass Reception", text: "J.Allen pass short right to K.Coleman", yardsToEndzone: 67, yards: 11 }),
  ];
  assert.deepEqual(currentDrive(plays, "BUF").plays.map((p) => p.id), ["1", "5"]);
  assert.deepEqual(driveBars(currentDrive(plays, "BUF").plays, 56).map((b) => [b.from, b.to]), [[75, 67], [67, 56]]);
  assert.equal(isSnap(play("6", { type: "Rush", text: "J.Cook up the middle to BUF 40 for 5 yards. Timeout #2 by MIA" })), true);
  assert.equal(isSnap(play("7", { type: "End of Half", text: "END OF HALF" })), false);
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

test("bars side by side, centered: one in the middle", () => {
  assert.equal(barCenter(0, 1, 4), 0);
  assert.deepEqual([0, 1].map((i) => barCenter(i, 2, 4)), [-2.5, 2.5]);
});

test("a play with a flag on it comes to where the next was snapped from; the latest, to the line of scrimmage now", () => {
  const bars = driveBars(
    [
      // A 9-yard catch, holding on the offense: back 5 from where it was snapped.
      play("1", { yardsToEndzone: 60, yards: 9, type: "Pass Reception", text: "J.Allen pass short right to K.Shakir for 9 yards. PENALTY on BUF-D.Dawkins, Offensive Holding, 10 yards, enforced at BUF 40." }),
      play("2", { yardsToEndzone: 65, yards: 4, type: "Rush", text: "J.Cook up the middle for 4 yards. PENALTY on MIA, Defensive Offside, declined." }),
      play("3", { yardsToEndzone: 61, yards: 0, type: "Pass Incompletion", text: "J.Allen pass incomplete deep left." }),
      // The scoreboard's latest, with no yards of its own yet.
      play("4", { yardsToEndzone: 61, yards: 0, type: "Rush" }),
    ],
    55
  );
  assert.deepEqual(bars.map((b) => [b.from, b.to, b.yards, b.flag, b.incomplete]), [
    [60, 65, -5, true, false],
    [65, 61, 4, false, false],
    [61, 61, 0, false, true],
    [61, 55, 6, false, false],
  ]);
});

test("a kickoff's return: from where the kick came down to the first snap", () => {
  const kick = { id: "k", text: "J.Bates kicks 65 yards from ATL 35 to CIN 0. C.Jones to CIN 28 for 28 yards (T.Andersen).", scoring: false };
  assert.deepEqual(
    [kickReturn(kick, "CIN", 72)].map((b) => b && [b.from, b.to, b.yards, b.label, b.kickoff]),
    [[100, 72, 28, "KR 28", true]]
  );
  // No first snap yet: where the play says it was returned to.
  assert.equal(kickReturn(kick, "CIN")?.to, 72);
  // Fielded in the end zone.
  assert.equal(kickReturn({ ...kick, text: "J.Bates kicks 70 yards from ATL 35 to CIN -5. C.Jones to CIN 22 for 27 yards." }, "CIN")?.from, 105);
  assert.equal(kickReturn({ ...kick, text: "J.Bates kicks 65 yards from ATL 35 to end zone, Touchback." }, "CIN"), null);
  // The kickers taken for the team with the ball: no return across the whole field for them.
  assert.equal(kickReturn(kick, "ATL", 72), null);
});

test("the drive's kickoff: the play just before its first snap", () => {
  const base = { gameId: "g", period: 1, clock: "", scoring: false, turnover: false, yards: 0, redZone: false, at: null };
  const plays = [
    { ...base, id: "1", sequence: 1, type: "Kickoff", text: "J.Bates kicks 65 yards from ATL 35 to CIN 0. C.Jones to CIN 28 for 28 yards.", offense: "ATL", drive: "d1", downDistance: null },
    { ...base, id: "2", sequence: 2, type: "Rush", text: "run", offense: "CIN", drive: "d2", downDistance: "1st & 10", yardsToEndzone: 72 },
  ];
  assert.equal(currentDrive(plays, "CIN").kickoff?.id, "1");
  // Just kicked off: the receiving team's, with nothing snapped yet.
  assert.equal(currentDrive(plays.slice(0, 1), "CIN").kickoff?.id, "1");
});
