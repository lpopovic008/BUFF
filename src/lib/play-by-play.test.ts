import test from "node:test";
import assert from "node:assert/strict";
import { cleanPlayText, downAndDistance, playAction, playTextActors, FeedCandidate, GamePlay, isBigPlay, parseSummaryPlays, playersInPlay, playTextNamePattern, yardLineLabel } from "./play-by-play";
import { holdPlays, isSamePlay, noteScoreboardSnap, playFromLastPlay, runningClock } from "./play-by-play";

function play(over: Partial<GamePlay>): GamePlay {
  return {
    id: "1",
    gameId: "g",
    sequence: 1,
    text: "",
    type: "Rush",
    period: 1,
    clock: "10:00",
    offense: "PIT",
    scoring: false,
    turnover: false,
    yards: 0,
    redZone: false,
    downDistance: null,
    at: null,
    ...over,
  };
}

const rodgers: FeedCandidate = { playerId: "96", name: "Aaron Rodgers", position: "QB", team: "PIT" };
const metcalf: FeedCandidate = { playerId: "5846", name: "DK Metcalf", position: "WR", team: "PIT" };
const warren: FeedCandidate = { playerId: "8228", name: "Jaylen Warren", position: "RB", team: "PIT" };
const boswell: FeedCandidate = { playerId: "1945", name: "Chris Boswell", position: "K", team: "PIT" };
const cleDef: FeedCandidate = { playerId: "CLE", name: "Cleveland Browns", position: "DEF", team: "CLE" };

test("cleanPlayText drops the formation note", () => {
  assert.equal(cleanPlayText("(Shotgun) A.Rodgers pass short left to D.Washington"), "A.Rodgers pass short left to D.Washington");
  assert.equal(cleanPlayText("(No Huddle, Shotgun) J.Warren up the middle"), "J.Warren up the middle");
  assert.equal(cleanPlayText("J.Warren up the middle"), "J.Warren up the middle");
});

test("playTextNamePattern follows ESPN's shorthand", () => {
  assert.ok(playTextNamePattern("Amon-Ra St. Brown")!.test("J.Goff pass short right to A.St. Brown for 9 yards"));
  assert.ok(playTextNamePattern("Kenneth Walker III")!.test("K.Walker left end for 4 yards"));
  assert.ok(playTextNamePattern("Josh Allen")!.test("Jos.Allen pass deep left to K.Coleman"));
  assert.ok(playTextNamePattern("DK Metcalf")!.test("PENALTY on PIT-D.Metcalf, Taunting"));
  assert.ok(!playTextNamePattern("Josh Allen")!.test("D.Allensworth up the middle"));
  assert.ok(!playTextNamePattern("Aaron Rodgers")!.test("B.Rodgersen pass"));
  assert.equal(playTextNamePattern("Cher"), null);
});

test("playersInPlay finds the passer and the receiver, not the tacklers", () => {
  const p = play({ text: "A.Rodgers pass short middle to D.Metcalf to 50 for 7 yards (G.Delpit; C.Schwesinger)." });
  assert.deepEqual(playersInPlay(p, [rodgers, metcalf, warren]).map((c) => c.playerId), ["96", "5846"]);
});

test("playersInPlay ignores a same-named player on the team without the ball", () => {
  const otherWarren: FeedCandidate = { ...warren, playerId: "x", team: "CLE" };
  const p = play({ text: "J.Warren right guard to PIT 40 for no gain (Q.Williams)." });
  assert.deepEqual(playersInPlay(p, [otherWarren, warren]).map((c) => c.playerId), ["8228"]);
});

test("playersInPlay finds a kicker on the extra point of a touchdown", () => {
  const p = play({
    text: "A.Rodgers pass short middle to R.Wilson for 12 yards, TOUCHDOWN. C.Boswell extra point is GOOD, Center-C.Kuntz, Holder-C.Johnston.",
    scoring: true,
  });
  assert.deepEqual(playersInPlay(p, [boswell, rodgers]).map((c) => c.playerId), ["1945", "96"]);
});

test("playersInPlay credits a defense with the other side's sacks and takeaways only", () => {
  const sack = play({ type: "Sack", text: "A.Rodgers sacked at CLV 44 for -7 yards (M.Collins)." });
  assert.deepEqual(playersInPlay(sack, [cleDef]).map((c) => c.playerId), ["CLE"]);
  const run = play({ text: "J.Warren left guard to CLV 11 for 9 yards (T.Campbell)." });
  assert.deepEqual(playersInPlay(run, [cleDef]), []);
  const theirOwnSack = play({ type: "Sack", offense: "CLE", text: "D.Watson sacked at CLV 20 for -5 yards (T.Watt)." });
  assert.deepEqual(playersInPlay(theirOwnSack, [cleDef]), []);
});

test("isBigPlay flags scores, takeaways, long gains and red-zone snaps", () => {
  assert.equal(isBigPlay(play({ yards: 6 })), false);
  assert.equal(isBigPlay(play({ yards: 21 })), true);
  assert.equal(isBigPlay(play({ scoring: true })), true);
  assert.equal(isBigPlay(play({ turnover: true })), true);
  assert.equal(isBigPlay(play({ redZone: true })), true);
});

test("parseSummaryPlays reads drives in game order, with the offense from each drive", () => {
  const plays = parseSummaryPlays("401872964", {
    drives: {
      previous: [
        {
          team: { abbreviation: "WSH" },
          plays: [
            {
              id: "2",
              sequenceNumber: "7400",
              type: { text: "Pass Reception" },
              text: "(Shotgun) J.Daniels pass deep left to T.McLaurin to NYG 44 for 21 yards (J.Brisker).",
              period: { number: 1 },
              clock: { displayValue: "2:59" },
              scoringPlay: false,
              statYardage: 21,
              start: { down: 1, distance: 10, yardsToEndzone: 65, shortDownDistanceText: "1st & 10" },
              wallclock: "2026-10-02T00:44:14Z",
              homeScore: 0,
              awayScore: 7,
            },
            { id: "3", sequenceNumber: "7500", type: { text: "Official Timeout" }, text: "Official Timeout at 02:59." },
          ],
        },
      ],
      current: {
        team: { abbreviation: "NYG" },
        plays: [
          {
            id: "4",
            sequenceNumber: "9000",
            type: { text: "Rushing Touchdown" },
            text: "C.Skattebo up the middle for 3 yards, TOUCHDOWN.",
            period: { number: 2 },
            clock: { displayValue: "0:40" },
            scoringPlay: true,
            statYardage: 3,
            start: { down: 2, distance: 3, yardsToEndzone: 3 },
          },
        ],
      },
    },
  });
  assert.equal(plays.length, 2);
  assert.deepEqual(
    plays.map((p) => [p.id, p.offense, p.text.split(" ")[0], p.redZone, p.scoring, p.yards, p.period, p.clock]),
    [
      ["2", "WAS", "J.Daniels", false, false, 21, 1, "2:59"],
      ["4", "NYG", "C.Skattebo", true, true, 3, 2, "0:40"],
    ]
  );
  assert.deepEqual(plays.map((p) => p.downDistance), ["1st & 10", "2nd & Goal"]);
  assert.equal(plays[0].at, Date.parse("2026-10-02T00:44:14Z"));
  assert.equal(plays[1].at, null);
  // Where each was snapped: ESPN's reading when it gives one (here it doesn't), and how far to go.
  assert.deepEqual(plays.map((p) => [p.yardLine, p.yardsToEndzone]), [[undefined, 65], [undefined, 3]]);
  // The score after the play, when ESPN gives it.
  assert.deepEqual(plays[0].score, { home: 0, away: 7 });
  assert.equal(plays[1].score, undefined);
});

test("parseSummaryPlays tolerates a summary with no drives", () => {
  assert.deepEqual(parseSummaryPlays("g", { boxscore: {} }), []);
  assert.deepEqual(parseSummaryPlays("g", null), []);
});

test("downAndDistance spells the down, or Goal when the line to gain is the goal line", () => {
  assert.equal(downAndDistance(3, 4, 40), "3rd & 4");
  assert.equal(downAndDistance(1, 4, 4), "1st & Goal");
  assert.equal(downAndDistance(0, 0, 65), null);
});

test("playTextActors names who did something, not tacklers or team-tagged names", () => {
  const p = play({ text: "B.Mayfield pass short right to M.Evans to ATL 30 for 14 yards (A.Terrell). PENALTY on TB-L.Goedeke, Holding, declined." });
  assert.deepEqual(playTextActors(p).map((a) => a.label), ["B.Mayfield", "M.Evans"]);
  const stBrown = play({ text: "J.Goff pass short right to A.St. Brown for 9 yards, TOUCHDOWN. J.Bates extra point is GOOD." });
  assert.deepEqual(playTextActors(stBrown).map((a) => a.label), ["J.Goff", "A.St. Brown", "J.Bates"]);
});

test("yardLineLabel reads the field from the offense's side", () => {
  assert.equal(yardLineLabel(play({ offense: "PIT", yardsToEndzone: 22 }), "CLE"), "CLE 22");
  assert.equal(yardLineLabel(play({ offense: "PIT", yardsToEndzone: 65 }), "CLE"), "PIT 35");
  assert.equal(yardLineLabel(play({ offense: "PIT", yardsToEndzone: 50 }), "CLE"), "50");
  assert.equal(yardLineLabel(play({ offense: "PIT", yardsToEndzone: 22, yardLine: "CLE 22" }), null), "CLE 22");
  assert.equal(yardLineLabel(play({ offense: "PIT" }), "CLE"), null);
});

test("the people in a play leave out a lineman reporting in as eligible", () => {
  const p = play({
    offense: "DEN",
    text: "A.Palczewski reported in as eligible. Direct snap to R.Harvey. R.Harvey right tackle for 1 yard, TOUCHDOWN. W.Lutz extra point is GOOD, Center-M.Fraboni, Holder-J.Crawshaw.",
  });
  assert.deepEqual(
    playTextActors(p).map((a) => a.label),
    ["R.Harvey", "W.Lutz"]
  );
  const palczewski: FeedCandidate = { playerId: "1", name: "Alex Palczewski", position: "OL", team: "DEN" };
  const harvey: FeedCandidate = { playerId: "2", name: "RJ Harvey", position: "RB", team: "DEN" };
  assert.deepEqual(playersInPlay(p, [palczewski, harvey]).map((c) => c.playerId), ["2"]);
});

test("playAction drops every pre-snap note ESPN opens a line with, however it words it", () => {
  assert.equal(
    playAction("(Shotgun) T.Smith reports in as an eligible receiver. D.Jones reported in as eligible. J.Allen pass short left to D.Kincaid for 5 yards (J.Ramsey)."),
    "J.Allen pass short left to D.Kincaid for 5 yards ."
  );
  assert.equal(playAction("Direct snap to A.St. Brown. A.St. Brown left end for 4 yards."), "A.St. Brown left end for 4 yards.");
  // Two or more linemen at once.
  assert.equal(
    playAction("L.Borom and B.Miller reported in as eligible. J.Bates 22 yard field goal is GOOD, Center-H.Hatten, Holder-J.Fox."),
    "J.Bates 22 yard field goal is GOOD, Center-H.Hatten, Holder-J.Fox."
  );
  assert.equal(
    playAction("L.Borom, B.Miller and T.Smith report in as eligible receivers. D.Montgomery up the middle for 2 yards."),
    "D.Montgomery up the middle for 2 yards."
  );
  // A play with none is left as it is.
  assert.equal(playAction("J.Cook right guard for 3 yards, TOUCHDOWN."), "J.Cook right guard for 3 yards, TOUCHDOWN.");
});

test("a scoreboard-only play gets the snap the scoreboard showed just before it: down and distance, spot and clock", () => {
  const snap = (period: number, clock: string, downDistance: string | null, yardsToEndzone?: number, yardLine?: string) => ({
    period, clock, downDistance, yardsToEndzone, yardLine, offense: "KC",
  });
  // The scoreboard after play A shows the snap coming up; then play B turns up as the latest.
  noteScoreboardSnap("g9", "A", snap(2, "6:00", "2nd & 4", 35, "BUF 35"));
  noteScoreboardSnap("g9", "B", snap(2, "5:21", "1st & 10", 23, "BUF 23"));
  const last = { id: "B", text: "P.Mahomes pass short middle to T.Kelce to BUF 23 for 12 yards.", type: "Pass Reception", scoreValue: 0, team: "KC", athletes: [] };
  const play = playFromLastPlay("g9", last, 0, runningClock("5:21 - 2nd"));
  assert.equal(play.downDistance, "2nd & 4");
  assert.equal(play.yardLine, "BUF 35");
  assert.equal(play.yardsToEndzone, 35);
  assert.deepEqual([play.period, play.clock], [2, "6:00"]);
  // A play turning up before any snap was seen still reads the game's time now.
  const first = playFromLastPlay("g10", { ...last, id: "C" }, 0, runningClock("2:00 - OT"));
  assert.deepEqual([first.period, first.clock, first.downDistance], [5, "2:00", null]);
});

test("isSamePlay knows the scoreboard's own wording of a score, and no other play", () => {
  const td = play({ id: "401", type: "Passing Touchdown", scoring: true, yards: 19, offense: "BUF", text: "(Shotgun) J.Allen pass short right to D.Kincaid for 19 yards, TOUCHDOWN. T.Bass extra point is GOOD." });
  const short = play({ id: "9401", type: "Passing Touchdown", scoring: true, offense: "BUF", text: "D.Kincaid 19 yard pass from J.Allen, TOUCHDOWN" });
  assert.equal(isSamePlay(td, short), true);
  // Another score by the same two, for other yards; and a catch that wasn't a score.
  assert.equal(isSamePlay({ ...td, id: "402", yards: 7, text: "J.Allen pass short right to D.Kincaid for 7 yards, TOUCHDOWN." }, short), false);
  assert.equal(isSamePlay({ ...td, id: "403", scoring: false, text: "J.Allen pass short right to D.Kincaid for 19 yards." }, short), false);
});

test("holdPlays keeps a play shown until its put-right version is in, or it's really gone", () => {
  const run = play({ id: "10", sequence: 10, period: 2, clock: "5:10", downDistance: "1st & 10", yardsToEndzone: 40, offense: "BUF", text: "J.Cook up the middle for 4 yards." });
  const td = play({ id: "11", sequence: 11, period: 2, clock: "4:31", downDistance: "2nd & 6", yardsToEndzone: 36, offense: "BUF", type: "Passing Touchdown", scoring: true, yards: 36, text: "J.Allen pass deep left to K.Shakir for 36 yards, TOUCHDOWN." });
  const xp = play({ id: "12", sequence: 12, period: 2, clock: "4:31", downDistance: null, offense: "BUF", type: "Extra Point Good", scoring: true, text: "T.Bass extra point is GOOD." });
  let held = holdPlays(undefined, [run, td], false);
  // The try comes in and the touchdown drops out for a read: the touchdown stays, the try doesn't stand in for it.
  held = holdPlays(held, [run, xp], false);
  assert.deepEqual(held.plays.map((p) => p.id), ["10", "11", "12"]);
  // ESPN puts it right under a new id — the same snap, a new catcher: that one takes its place.
  const fixed = { ...td, id: "21", sequence: 13, text: "J.Allen pass deep left to D.Kincaid for 36 yards, TOUCHDOWN." };
  assert.deepEqual(holdPlays(held, [run, xp, fixed], false).plays.map((p) => p.id), ["10", "12", "21"]);
  // Missing read after read, it was really taken out.
  held = holdPlays(held, [run, xp], false);
  assert.deepEqual(held.plays.map((p) => p.id), ["10", "11", "12"]);
  assert.deepEqual(holdPlays(held, [run, xp], false).plays.map((p) => p.id), ["10", "12"]);
  // The final read, at the whistle, is taken as it is.
  assert.deepEqual(holdPlays(holdPlays(undefined, [run, td], false), [run], true).plays.map((p) => p.id), ["10"]);
});

test("a punt the scoreboard tags with the side fielding it is still the punting team's", () => {
  const punt = {
    id: "P1",
    text: "M.Araiza punts 45 yards to BUF 20, Center-J.Winchester. K.Coleman to BUF 32 for 12 yards (J.Watson).",
    type: "Punt",
    scoreValue: 0,
    team: "BUF",
    athletes: [
      { id: "1", name: "Matt Araiza", team: "KC" },
      { id: "2", name: "Keon Coleman", team: "BUF" },
    ],
  };
  assert.equal(playFromLastPlay("gP", punt, 0).offense, "KC");
  // No athletes to go by: the team that had the ball just before it.
  noteScoreboardSnap("gP2", "X", { period: 2, clock: "6:00", downDistance: "4th & 7", yardsToEndzone: 65, offense: "KC" });
  noteScoreboardSnap("gP2", "P2", { period: 2, clock: "5:52", downDistance: "1st & 10", offense: "BUF" });
  assert.equal(playFromLastPlay("gP2", { ...punt, id: "P2", athletes: [] }, 0).offense, "KC");
  // A kickoff keeps ESPN's team: the side fielding it.
  const kick = { ...punt, id: "K1", type: "Kickoff", text: "H.Butker kicks 65 yards from KC 35 to BUF 0. Touchback." };
  assert.equal(playFromLastPlay("gK", kick, 0).offense, "BUF");
});
