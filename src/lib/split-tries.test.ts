import { test } from "node:test";
import assert from "node:assert/strict";
import { GamePlay, splitTries, TRY_ID_SUFFIX } from "./play-by-play";

const play = (text: string, extra: Partial<GamePlay> = {}): GamePlay => ({
  id: "9",
  gameId: "g",
  sequence: 9,
  text,
  type: "Passing Touchdown",
  period: 1,
  clock: "4:00",
  offense: "BUF",
  scoring: true,
  turnover: false,
  yards: 18,
  redZone: true,
  downDistance: "1st & 10",
  at: 1000,
  score: { home: 7, away: 0 },
  ...extra,
});

test("an extra point becomes a play of its own after its touchdown", () => {
  const [td, xp, ...rest] = splitTries(
    [play("J.Allen pass short left to D.Kincaid for 18 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson.")],
    ["BUF", "MIA"]
  );
  assert.equal(rest.length, 0);
  assert.equal(td.text, "J.Allen pass short left to D.Kincaid for 18 yards, TOUCHDOWN.");
  assert.deepEqual(td.score, { home: 6, away: 0 });
  assert.equal(xp.id, `9${TRY_ID_SUFFIX}`);
  assert.equal(xp.text, "T.Bass extra point is GOOD, Center-R.Ferguson.");
  assert.equal(xp.scoring, true);
  assert.equal(xp.redZone, false);
  assert.deepEqual(xp.score, { home: 7, away: 0 });
  assert.ok(xp.sequence > td.sequence);
});

test("a two-point try is split off too; a play with no try is left as it is", () => {
  const plays = splitTries(
    [
      play("J.Cook 3 yard run, TOUCHDOWN. TWO-POINT CONVERSION ATTEMPT. J.Allen pass to K.Shakir is complete. ATTEMPT SUCCEEDS.", {
        offense: "MIA",
        score: { home: 0, away: 8 },
      }),
      play("J.Cook 3 yard run", { id: "10", sequence: 10, scoring: false }),
    ],
    ["BUF", "MIA"]
  );
  assert.equal(plays.length, 3);
  assert.deepEqual(plays[0].score, { home: 0, away: 6 });
  assert.equal(plays[1].type, "Two-Point Conversion");
  assert.equal(plays[2].text, "J.Cook 3 yard run");
});
