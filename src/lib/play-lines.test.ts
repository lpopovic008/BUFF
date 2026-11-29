import test from "node:test";
import assert from "node:assert/strict";
import { GamePlay } from "./play-by-play";
import { checkAgainstOfficial, findPlayer, labelNames, LinePlayer, linePoints, linesForPlays, OFFICIAL_LAG_MS, playAction, statLine, statParts } from "./play-lines";

function play(over: Partial<GamePlay>): GamePlay {
  return {
    id: "1",
    gameId: "g",
    sequence: 1,
    text: "",
    type: "Rush",
    period: 1,
    clock: "10:00",
    offense: "BUF",
    scoring: false,
    turnover: false,
    yards: 0,
    redZone: false,
    downDistance: null,
    at: null,
    ...over,
  };
}

const allen: LinePlayer = { playerId: "4984", name: "Josh Allen", position: "QB", team: "BUF" };
const kincaid: LinePlayer = { playerId: "10859", name: "Dalton Kincaid", position: "TE", team: "BUF" };
const bass: LinePlayer = { playerId: "5137", name: "Tyler Bass", position: "K", team: "BUF" };
const tua: LinePlayer = { playerId: "6768", name: "Tua Tagovailoa", position: "QB", team: "MIA" };
const hill: LinePlayer = { playerId: "3321", name: "Tyreek Hill", position: "WR", team: "MIA" };
const bernard: LinePlayer = { playerId: "9999", name: "Terrel Bernard", position: "LB", team: "BUF" };
const pool = [allen, kincaid, bass, tua, hill, bernard];

test("labelNames follows ESPN's shorthand", () => {
  assert.ok(labelNames("J.Allen", "Josh Allen"));
  assert.ok(labelNames("Jos.Allen", "Josh Allen"));
  assert.ok(!labelNames("Jos.Allen", "Jordan Allen"));
  assert.ok(labelNames("A.St. Brown", "Amon-Ra St. Brown"));
  assert.ok(labelNames("K.Walker", "Kenneth Walker III"));
  assert.ok(!labelNames("J.Allen", "Josh Allison"));
});

test("findPlayer looks only on the team given, likeliest first", () => {
  assert.equal(findPlayer("J.Allen", "BUF", pool), allen);
  assert.equal(findPlayer("J.Allen", "MIA", pool), null);
  const other: LinePlayer = { playerId: "1", name: "Josh Allen", position: "LB", team: "BUF" };
  assert.equal(findPlayer("J.Allen", "BUF", [allen, other]), allen);
});

test("linesForPlays gives everyone in a play a line, with running totals", () => {
  const plays = [
    play({ id: "a", sequence: 1, type: "Pass Reception", text: "J.Allen pass short left to D.Kincaid to BUF 33 for 8 yards (J.Phillips)." }),
    play({
      id: "b",
      sequence: 2,
      type: "Passing Touchdown",
      scoring: true,
      text: "J.Allen pass deep middle to D.Kincaid for 28 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-S.Martin.",
    }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  assert.deepEqual(
    lines.get("a")!.map((l) => [l.name, l.delta, l.total]),
    [
      ["Josh Allen", 0.32, 0.32],
      ["Dalton Kincaid", 1.8, 1.8],
    ]
  );
  assert.deepEqual(
    lines.get("b")!.map((l) => [l.name, l.delta, l.total]),
    [
      ["Josh Allen", 5.12, 5.44],
      ["Dalton Kincaid", 9.8, 11.6],
      ["Tyler Bass", 1, 1],
    ]
  );
});

test("linesForPlays lists a defender making a play, unscored, and the defense that scored", () => {
  const pick = play({
    offense: "MIA",
    type: "Pass Interception Return",
    turnover: true,
    text: "T.Tagovailoa pass deep right intended for T.Hill INTERCEPTED by T.Bernard at BUF 30. T.Bernard to BUF 41 for 11 yards.",
  });
  const lines = linesForPlays([pick], ["BUF", "MIA"], pool).get("1")!;
  assert.deepEqual(
    lines.map((l) => [l.name, l.position, l.delta]),
    [
      ["Tua Tagovailoa", "QB", -1],
      ["Tyreek Hill", "WR", 0],
      ["Terrel Bernard", "LB", null],
      ["BUF D/ST", "DEF", 2],
    ]
  );
});

test("linesForPlays keeps ESPN's name for someone it can't match", () => {
  const lines = linesForPlays([play({ text: "Z.Nobody up the middle for 3 yards." })], ["BUF", "MIA"], pool).get("1")!;
  assert.deepEqual(lines.map((l) => [l.playerId, l.name, l.delta]), [[null, "Z.Nobody", 0.3]]);
});

test("statLine leads with the player's main job", () => {
  assert.equal(statLine("QB", { pass_cmp: 18, pass_att: 26, pass_yd: 214, pass_td: 2, rush_att: 4, rush_yd: 22 }), "18/26 214 YDS 2 TD · 4 CAR 22 YDS");
  assert.equal(statLine("WR", { rec: 5, rec_yd: 63, rec_td: 1, rush_att: 1, rush_yd: 7 }), "5 REC 63 YDS 1 TD · 1 CAR 7 YDS");
  assert.equal(statLine("WR", { rec_tgt: 6, rec: 4, rec_yd: 52 }), "4/6 REC 52 YDS");
  assert.equal(statLine("TE", { rec_tgt: 2 }), "0/2 REC 0 YDS");
  assert.equal(statLine("RB", { rush_att: 9, rush_yd: 41, rec: 2, rec_yd: 11 }), "9 CAR 41 YDS · 2 REC 11 YDS");
  assert.equal(statLine("K", { fgm: 2, fga: 2, xpm: 3, xpa: 3 }), "FG 2/2 · XP 3/3");
  assert.equal(statLine("DEF", { sack: 3, int: 1, pts_allow: 17 }), "3 SCK · 1 INT · 17 PA");
  assert.equal(statLine("", { xpm: 1, xpa: 1 }), "XP 1/1");
  assert.equal(statLine("WR", {}), "");
  assert.equal(statLine("WR", undefined), "");
});

test("linesForPlays doesn't score an unmatched defender", () => {
  const pick = play({
    offense: "MIA",
    turnover: true,
    type: "Pass Interception Return",
    text: "T.Tagovailoa pass deep right intended for T.Hill INTERCEPTED by Z.Nobody at BUF 30. Z.Nobody to BUF 41 for 11 yards.",
  });
  const lines = linesForPlays([pick], ["BUF", "MIA"], pool).get("1")!;
  assert.deepEqual(lines.find((l) => l.name === "Z.Nobody")?.delta, null);
});

test("each line's stat line is the game as it stood after that play", () => {
  const plays = [
    play({ id: "a", sequence: 1, type: "Pass Reception", text: "J.Allen pass short left to D.Kincaid to BUF 33 for 8 yards (J.Phillips)." }),
    play({ id: "b", sequence: 2, type: "Pass Incompletion", text: "J.Allen pass incomplete deep right to K.Coleman." }),
    play({ id: "c", sequence: 3, type: "Rush", text: "J.Allen scrambles right end to MIA 45 for 21 yards (Z.Sieler)." }),
    play({
      id: "d",
      sequence: 4,
      type: "Passing Touchdown",
      scoring: true,
      text: "J.Allen pass deep middle to D.Kincaid for 28 yards, TOUCHDOWN. T.Bass extra point is GOOD.",
      score: { home: 7, away: 0 },
    }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  const line = (id: string, name: string) => lines.get(id)!.find((l) => l.name === name)!;
  assert.equal(statLine("QB", line("a", "Josh Allen").stats!), "1/1 8 YDS");
  assert.equal(statLine("QB", line("b", "Josh Allen").stats!), "1/2 8 YDS");
  assert.equal(statLine("QB", line("c", "Josh Allen").stats!), "1/2 8 YDS · 1 CAR 21 YDS");
  assert.equal(statLine("QB", line("d", "Josh Allen").stats!), "2/3 36 YDS 1 TD · 1 CAR 21 YDS");
  assert.equal(statLine("TE", line("a", "Dalton Kincaid").stats!), "1/1 REC 8 YDS");
  assert.equal(statLine("WR", line("b", "K.Coleman").stats!), "0/1 REC 0 YDS");
  assert.equal(statLine("TE", line("d", "Dalton Kincaid").stats!), "2/2 REC 36 YDS 1 TD");
  assert.equal(statLine("K", line("d", "Tyler Bass").stats!), "XP 1/1");
  // Points still add up the same way.
  assert.equal(line("d", "Josh Allen").total, 0.32 + 2.1 + 5.12);
});

test("a defense's stat line counts its takeaways and the points allowed so far", () => {
  const plays = [
    play({ id: "a", sequence: 1, offense: "MIA", type: "Sack", text: "T.Tagovailoa sacked at MIA 22 for -8 yards (G.Rousseau).", score: { home: 0, away: 3 } }),
    play({
      id: "b",
      sequence: 2,
      offense: "MIA",
      turnover: true,
      type: "Pass Interception Return",
      text: "T.Tagovailoa pass deep right intended for T.Hill INTERCEPTED by T.Bernard at BUF 30.",
    }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  const def = (id: string) => lines.get(id)!.find((l) => l.position === "DEF")!;
  assert.equal(statLine("DEF", def("a").stats!), "1 SCK · 3 PA");
  // A play without a score keeps the last one known.
  assert.equal(statLine("DEF", def("b").stats!), "1 SCK · 1 INT · 3 PA");
  // A sack and an interception (1 + 2), and 3 allowed — 1 to 6, 7 more.
  assert.equal(def("b").total, 10);
  assert.equal(def("b").delta, 2);
  // The sack's play had the 3 against it on the board too: +1, and the shutout's 10 down to 7.
  assert.equal(def("a").delta, -2);
  // A league's own scoring, its brackets its own.
  assert.deepEqual(linePoints(def("b"), { sack: 1, int: 2, pts_allow_0: 5, pts_allow_1_6: 4 }), { delta: 2, total: 7 });
});

test("playAction says what someone did on the play", () => {
  const plays = [
    play({ id: "a", sequence: 1, type: "Rush", text: "J.Allen kneels to MIA 26 for -1 yards." }),
    play({ id: "b", sequence: 2, type: "Pass Incompletion", text: "J.Allen pass incomplete deep right to D.Kincaid." }),
    play({ id: "c", sequence: 3, type: "Sack", text: "J.Allen sacked at BUF 30 for -7 yards (Z.Sieler)." }),
    play({
      id: "d",
      sequence: 4,
      type: "Passing Touchdown",
      scoring: true,
      text: "J.Allen pass deep middle to D.Kincaid for 28 yards, TOUCHDOWN. T.Bass extra point is GOOD.",
      score: { home: 7, away: 0 },
    }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  const did = (id: string, name: string) => playAction(lines.get(id)!.find((l) => l.name === name)!.did);
  assert.equal(did("a", "Josh Allen"), "-1 yard rush");
  assert.equal(did("b", "Josh Allen"), "incomplete pass");
  assert.equal(did("b", "Dalton Kincaid"), "incomplete target");
  assert.equal(did("c", "Josh Allen"), "sacked");
  assert.equal(did("d", "Josh Allen"), "28 yard TD pass");
  assert.equal(did("d", "Dalton Kincaid"), "28 yard TD catch");
  assert.equal(did("d", "Tyler Bass"), "extra point");
  assert.equal(playAction(null), "");
  assert.equal(playAction({ fga: 1, fgm: 1, fgm_yds: 45 }), "45 yard FG");
  assert.equal(playAction({ sack: 1 }), "sack");
});

test("linePoints scores a line under a league's own scoring, from its stats alone", () => {
  const plays = [
    play({ id: "a", sequence: 1, type: "Pass Reception", text: "J.Allen pass short left to D.Kincaid to BUF 33 for 8 yards (J.Phillips)." }),
    play({ id: "b", sequence: 2, type: "Pass Reception", text: "J.Allen pass short right to D.Kincaid for 12 yards." }),
  ];
  const line = linesForPlays(plays, ["BUF", "MIA"], pool).get("b")!.find((l) => l.name === "Dalton Kincaid")!;
  // Standard PPR without a league's: 1 + 1.2 on the play, 4 in all.
  assert.deepEqual(linePoints(line), { delta: 2.2, total: 4 });
  // Half PPR with a TE premium: 0.5 + 0.5 + 1.2 on the play.
  assert.deepEqual(linePoints(line, { rec: 0.5, rec_yd: 0.1, bonus_rec_te: 0.5 }), { delta: 2.2, total: 4 });
  assert.deepEqual(linePoints(line, { rec: 0.5, rec_yd: 0.1 }), { delta: 1.7, total: 3 });
});

test("statParts marks only the numbers a play moved: good for what went its way, bad for what didn't", () => {
  const marked = (position: string, stats: Record<string, number>, did: Record<string, number>) =>
    statParts(position, stats, did)
      .filter((p) => p.tone)
      .map((p) => `${p.text}:${p.tone}`);
  // A completion: the QB's completions, attempts and yards; the catcher's catches, target and yards.
  assert.deepEqual(marked("QB", { pass_cmp: 3, pass_att: 4, pass_yd: 37 }, { pass_cmp: 1, pass_att: 1, pass_yd: 13 }), ["3:good", "4:good", "37:good"]);
  assert.deepEqual(marked("TE", { rec: 3, rec_tgt: 4, rec_yd: 37 }, { rec: 1, rec_tgt: 1, rec_yd: 13 }), ["3:good", "4:good", "37:good"]);
  // An incompletion: the attempt and the target, bad.
  assert.deepEqual(marked("QB", { pass_cmp: 3, pass_att: 5, pass_yd: 37 }, { pass_att: 1 }), ["5:bad"]);
  assert.deepEqual(marked("TE", { rec: 3, rec_tgt: 5, rec_yd: 37 }, { rec_tgt: 1 }), ["5:bad"]);
  // A run for a loss; a touchdown; a missed field goal; an interception thrown.
  assert.deepEqual(marked("RB", { rush_att: 5, rush_yd: 20 }, { rush_att: 1, rush_yd: -2 }), ["5:bad", "20:bad"]);
  assert.deepEqual(marked("RB", { rush_att: 5, rush_yd: 20, rush_td: 1 }, { rush_att: 1, rush_yd: 4, rush_td: 1 }), ["5:good", "20:good", "1:good"]);
  assert.deepEqual(marked("K", { fgm: 1, fga: 2 }, { fga: 1 }), ["2:bad"]);
  assert.deepEqual(marked("QB", { pass_cmp: 3, pass_att: 5, pass_yd: 37, pass_int: 1 }, { pass_att: 1, pass_int: 1 }), ["5:bad", "1:bad"]);
  // The words never; the whole line as it reads.
  assert.equal(statParts("QB", { pass_cmp: 3, pass_att: 4, pass_yd: 37 }, { pass_cmp: 1 }).map((p) => p.text).join(""), "3/4 37 YDS");
});

test("a call reversed on review counts as it stands, not as it was first ruled", () => {
  const reversed = play({
    id: "r",
    type: "Pass Reception",
    text:
      "(Shotgun) J.Allen pass short left to D.Kincaid to BUF 45 for 12 yards (D.Ward). The Replay Official reviewed the pass completion ruling, and the play was REVERSED. (Shotgun) J.Allen pass incomplete short left to D.Kincaid (D.Ward).",
  });
  const line = linesForPlays([reversed], ["BUF", "MIA"], pool).get("r")!.find((l) => l.name === "Dalton Kincaid");
  assert.equal(line?.stats?.rec_yd ?? 0, 0);
  assert.equal(line?.stats?.rec ?? 0, 0);
});

test("a player's running line is kept to Sleeper's official one once it's had time to count the plays", () => {
  const now = 10 * 60_000 + OFFICIAL_LAG_MS;
  const plays = [
    // A catch that was later taken away (ESPN still has it).
    play({ id: "a", sequence: 1, at: 60_000, type: "Pass Reception", text: "J.Allen pass short left to D.Kincaid to BUF 33 for 8 yards (J.Phillips)." }),
    play({ id: "b", sequence: 2, at: 2 * 60_000, type: "Pass Reception", text: "J.Allen pass short right to D.Kincaid to BUF 43 for 10 yards (J.Phillips)." }),
    // Too new for Sleeper to have counted.
    play({ id: "c", sequence: 3, at: now - 30_000, type: "Pass Reception", text: "J.Allen pass short right to D.Kincaid to MIA 47 for 10 yards (J.Phillips)." }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  const kincaidLine = (id: string) => lines.get(id)!.find((l) => l.name === "Dalton Kincaid")!;
  checkAgainstOfficial(plays, lines, { [kincaid.playerId]: { rec: 1, rec_tgt: 1, rec_yd: 10 } }, now, () => 0);
  // The counted plays end where Sleeper's line is; the new play goes on top of it.
  assert.equal(kincaidLine("b").stats!.rec, 1);
  assert.equal(kincaidLine("b").stats!.rec_yd, 10);
  assert.equal(kincaidLine("c").stats!.rec, 2);
  assert.equal(kincaidLine("c").stats!.rec_yd, 20);
  // What a play itself did is left alone.
  assert.equal(kincaidLine("c").did!.rec_yd, 10);
});

test("a play Sleeper's official line has already counted isn't counted again on top of it", () => {
  const now = 10 * 60_000 + OFFICIAL_LAG_MS;
  const plays = [
    play({ id: "a", sequence: 1, at: 60_000, type: "Pass Reception", text: "J.Allen pass short left to D.Kincaid to BUF 37 for 12 yards (J.Phillips)." }),
    // New, but Sleeper's already got it.
    play({ id: "b", sequence: 2, at: now - 30_000, type: "Passing Touchdown", scoring: true, text: "J.Allen pass short right to D.Kincaid for 19 yards, TOUCHDOWN. T.Bass extra point is GOOD." }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  const kincaidLine = (id: string) => lines.get(id)!.find((l) => l.name === "Dalton Kincaid")!;
  checkAgainstOfficial(plays, lines, { [kincaid.playerId]: { rec: 2, rec_tgt: 2, rec_yd: 31, rec_td: 1 } }, now, () => 0);
  assert.equal(kincaidLine("b").stats!.rec, 2);
  assert.equal(kincaidLine("b").stats!.rec_yd, 31);
  assert.equal(kincaidLine("b").stats!.rec_td, 1);
  assert.equal(kincaidLine("b").total, 2 + 3.1 + 6);
});

test("Sleeper's whole line is taken once it's had time to count: what a play's line can't show, a defense's too", () => {
  const now = 10 * 60_000 + OFFICIAL_LAG_MS;
  const plays = [
    play({ id: "a", sequence: 1, at: 60_000, type: "Pass Reception", text: "J.Allen pass short left to D.Kincaid to BUF 37 for 12 yards (J.Phillips)." }),
    play({ id: "s", sequence: 2, at: 2 * 60_000, offense: "MIA", type: "Sack", text: "T.Tagovailoa sacked at MIA 22 for -8 yards (G.Rousseau).", score: { home: 0, away: 7 } }),
  ];
  const lines = linesForPlays(plays, ["BUF", "MIA"], pool);
  const kincaidLine = lines.get("a")!.find((l) => l.name === "Dalton Kincaid")!;
  const bufDef = lines.get("s")!.find((l) => l.position === "DEF")!;
  checkAgainstOfficial(
    plays,
    lines,
    {
      // A kick return the play-by-play here never showed, a bonus Sleeper's worked out, and its own points.
      [kincaid.playerId]: { rec: 1, rec_tgt: 1, rec_yd: 12, rec_fd: 1, kr_yd: 30, bonus_rec_yd_100: 1, pts_ppr: 5.2 },
      // Sleeper's yards allowed for the defense — and points allowed behind the score's.
      BUF: { sack: 1, yds_allow: 150, pts_allow: 0 },
    },
    now,
    () => 0
  );
  assert.equal(kincaidLine.stats!.kr_yd, 30);
  assert.equal(kincaidLine.stats!.bonus_rec_yd_100 ?? 0, 0);
  assert.equal(kincaidLine.stats!.pts_ppr ?? 0, 0);
  assert.equal(linePoints(kincaidLine, { rec: 1, rec_yd: 0.1, kr_yd: 0.04 }).total, 3.4); // 1 + 1.2 + 1.2
  assert.equal(bufDef.stats!.yds_allow, 150);
  assert.equal(bufDef.stats!.pts_allow, 7);
  assert.equal(linePoints(bufDef, { sack: 1, pts_allow_7_13: 4, yds_allow_100_199: 3 }).total, 1 + 4 + 3);
});
