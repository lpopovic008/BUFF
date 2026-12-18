import test from "node:test";
import assert from "node:assert/strict";
import { bracketScore, bracketView, CfpGame, entryToSubmit, gamesPicked, samePicks, gameName, tiebreakerOf, holdOdds, oddsOf, parseCfpGames, pickWorth, roundOf, seedsOf, slotWorth, standings, withoutPick, withPick } from "./cfp-bracket";

/** A team as ESPN's scoreboard lists it in a game. */
const side = (id: string, rank: number, extra: Record<string, unknown> = {}) => ({
  team: { id, abbreviation: id, location: `Team ${id}`, logo: `https://logo/${id}.png` },
  curatedRank: { current: rank },
  score: "0",
  ...extra,
});
const tbd = { team: { id: "-1", abbreviation: "TBD", displayName: "TBD" } };
const event = (id: string, headline: string, date: string, competitors: unknown[], state = "pre") => ({
  id,
  date,
  competitions: [{ date, notes: [{ headline }], status: { type: { state, shortDetail: state === "post" ? "Final" : "" } }, competitors }],
});

// Teams "R1".."R12" ranked 1–12, seeded the same.
const R = (n: number) => `R${n}`;
const first = [
  event("1", "College Football Playoff First Round", "2026-12-19T01:00Z", [side(R(9), 9), side(R(8), 8)]),
  event("2", "College Football Playoff First Round", "2026-12-19T20:00Z", [side(R(12), 12), side(R(5), 5)]),
  event("3", "College Football Playoff First Round", "2026-12-20T01:00Z", [side(R(10), 10), side(R(7), 7)]),
  event("4", "College Football Playoff First Round", "2026-12-20T20:00Z", [side(R(11), 11), side(R(6), 6)]),
];
const quarters = [
  event("5", "Rose Bowl - CFP Quarterfinal", "2027-01-01T21:00Z", [side(R(1), 1), tbd]),
  event("6", "Sugar Bowl - CFP Quarterfinal", "2027-01-02T01:00Z", [tbd, side(R(2), 2)]),
  event("7", "Orange Bowl - CFP Quarterfinal", "2026-12-31T23:00Z", [side(R(3), 3), tbd]),
  event("8", "Cotton Bowl - CFP Quarterfinal", "2027-01-01T17:00Z", [side(R(4), 4), tbd]),
  event("99", "Pop-Tarts Bowl", "2026-12-27T17:00Z", [side("X", 30), side("Y", 31)]),
];

test("roundOf picks the playoff's games out of the bowls", () => {
  assert.equal(roundOf("Capital One Orange Bowl - CFP Quarterfinal"), "quarter");
  assert.equal(roundOf("College Football Playoff National Championship"), "final");
  assert.equal(roundOf("Pop-Tarts Bowl"), null);
  assert.equal(roundOf("Playoff First Round Game"), "first");
  assert.equal(roundOf("NCAA FCS Playoff Quarterfinal"), null);
  assert.equal(roundOf("NCAA Division II Playoff Semifinal"), null);
});

test("the bracket's places are found by seed, worked out from the ranking when ESPN gives none", () => {
  const games = parseCfpGames({ events: [...first, ...quarters] });
  assert.equal(games.length, 8);
  const seeds = seedsOf(games);
  assert.equal(seeds.get(R(1)), 1);
  assert.equal(seeds.get(R(12)), 12);
  const { slots } = bracketView(games, {}, Date.parse("2026-12-18T00:00Z"));
  assert.deepEqual(slots.get("FR1")!.sides.map((s) => s.actual?.id), [R(8), R(9)]);
  assert.deepEqual(slots.get("QF2")!.sides.map((s) => s.actual?.id), [R(4), undefined]);
  assert.equal(slots.get("QF3")!.game?.name, "Sugar Bowl");
  assert.equal(slots.get("FR1")!.open, true);
  // A quarterfinal's open to pick once your first-round pick fills its other side.
  assert.equal(slots.get("QF1")!.open, false);
  assert.equal(bracketView(games, { FR1: R(9) }, Date.parse("2026-12-18T00:00Z")).slots.get("QF1")!.open, true);
});

test("results score your picks, and a pick knocked out early can't come right", () => {
  const done = [
    event("1", "College Football Playoff First Round", "2026-12-19T01:00Z", [side(R(9), 9, { winner: true, score: "30" }), side(R(8), 8, { score: "20" })], "post"),
    ...first.slice(1),
    ...quarters,
  ];
  const games = parseCfpGames({ events: done });
  const picks = { FR1: R(8), QF1: R(8), FR2: R(5) };
  const { slots } = bracketView(games, picks, Date.parse("2026-12-19T10:00Z"));
  assert.equal(slots.get("FR1")!.right, false);
  assert.equal(slots.get("QF1")!.right, false);
  assert.equal(slots.get("FR1")!.open, false);
  assert.deepEqual(slots.get("QF1")!.sides.map((s) => s.actual?.id), [R(1), R(9)]);
  const score = bracketScore(slots);
  assert.equal(score.points, 0);
  // No odds: every pick worth half its round's points. FR1 and QF1 gone; FR2 (50) still alive; the rest still to pick:
  // FR3, FR4 (50 each), the three quarterfinals left (100 each), the semifinals (200 each) and the championship (400).
  assert.equal(score.possible, 1250);
  assert.equal(score.picked, 3);
});

test("changing a pick takes off the later picks that counted on the team it replaces", () => {
  const picks = { FR1: R(8), QF1: R(8), SF1: R(8), F: R(8), FR2: R(5) };
  assert.deepEqual(withPick(picks, "FR1", R(9)), { FR1: R(9), FR2: R(5) });
  assert.deepEqual(withPick(picks, "FR2", R(12)), { ...picks, FR2: R(12) });
});

test("a league's standings: most points first, then you, then by name, ties sharing a place", () => {
  const done = [
    event("1", "College Football Playoff First Round", "2026-12-19T01:00Z", [side(R(9), 9, { winner: true, score: "30" }), side(R(8), 8, { score: "20" })], "post"),
    event("2", "College Football Playoff First Round", "2026-12-19T20:00Z", [side(R(12), 12, { score: "3" }), side(R(5), 5, { winner: true, score: "40" })], "post"),
    ...first.slice(2),
    ...quarters,
  ];
  const games = parseCfpGames({ events: done });
  const member = (name: string, picks: Record<string, string>) => ({ id: name, name, picks, me: false });
  const rows = standings([member("Ann", { FR1: R(8), FR2: R(5) }), member("Bo", { FR1: R(9), FR2: R(5), F: R(1) }), member("Cy", { FR1: R(9), FR2: R(5) })], games, Date.parse("2026-12-20T00:00Z"));
  assert.deepEqual(rows.map((r) => [r.member.name, r.rank, r.points]), [["Bo", 1, 100], ["Cy", 1, 100], ["Ann", 3, 50]]);
  assert.equal(rows[0].champion?.id, R(1));
  // Tied, you're first of those you're tied with, whatever your name.
  const mine = standings([member("Bo", { FR1: R(9), FR2: R(5) }), { ...member("Zed", { FR1: R(9), FR2: R(5) }), me: true }, member("Ann", { FR1: R(8) })], games, Date.parse("2026-12-20T00:00Z"));
  assert.deepEqual(mine.map((r) => [r.member.name, r.rank]), [["Zed", 1], ["Bo", 1], ["Ann", 3]]);
});

test("a playoff game's name is its bowl's, sponsors left off", () => {
  assert.equal(gameName("Capital One Orange Bowl - CFP Quarterfinal", "quarter"), "Orange Bowl");
  assert.equal(gameName("College Football Playoff First Round", "first"), "First round");
});

test("a right pick's worth: its round's points times its team's chance of losing", () => {
  assert.equal(pickWorth("first", 0.9), 10);
  assert.equal(pickWorth("quarter", 0.9), 20);
  assert.equal(pickWorth("first", 0.3), 70);
  assert.equal(pickWorth("final", 0.25), 600);
  assert.equal(pickWorth("semi", null), 200);
  // Whole points, a game's two sides adding up to its round's.
  assert.equal(pickWorth("first", 0.724) + pickWorth("first", 0.276), 100);
});

test("odds: moneylines with the book's cut taken out, else the point spread", () => {
  const home = { team: { id: "H", name: "Home", abbr: "HOM", logo: null, seed: null, rank: null }, home: true };
  const away = { team: { id: "A", name: "Away", abbr: "AWY", logo: null, seed: null, rank: null }, home: false };
  const ml = oddsOf([{ homeTeamOdds: { moneyLine: -300 }, awayTeamOdds: { moneyLine: 250 } }], [away, home])!;
  assert.equal(ml.H, 0.724);
  assert.equal(ml.A, 0.276);
  // ESPN's newer shape: the closing line's.
  const close = oddsOf([{ moneyline: { home: { open: { odds: "-110" }, close: { odds: "+150" } }, away: { close: { odds: "-180" } } } }], [away, home])!;
  assert.ok(close.A > 0.6 && close.H < 0.4);
  const spread = oddsOf([{ details: "AWY -7.5" }], [away, home])!;
  assert.ok(spread.A > 0.65 && spread.A < 0.75);
  assert.equal(oddsOf([{ details: "PK" }], [away, home])!.H, 0.5);
  assert.equal(oddsOf([], [away, home]), null);
});

test("each game's odds are held as they were at kickoff", () => {
  const scoreboard = (state: string, ml: [number, number]) =>
    parseCfpGames({
      events: [
        {
          id: "1",
          date: "2026-12-19T01:00Z",
          competitions: [
            {
              date: "2026-12-19T01:00Z",
              notes: [{ headline: "College Football Playoff First Round" }],
              status: { type: { state } },
              competitors: [side(R(9), 9, { homeAway: "away", winner: state === "post" }), side(R(8), 8, { homeAway: "home" })],
              odds: [{ homeTeamOdds: { moneyLine: ml[0] }, awayTeamOdds: { moneyLine: ml[1] } }],
            },
          ],
        },
      ],
    });
  const before = holdOdds(scoreboard("pre", [-900, 600]), {});
  assert.equal(before.held["1"][R(8)], 0.863);
  // Over, ESPN's odds since moved: the ones at kickoff still count.
  const after = holdOdds(scoreboard("post", [-150, 130]), before.held);
  const game: CfpGame = after.games[0];
  assert.equal(game.odds![R(9)], 0.137);
  const { slots } = bracketView(after.games, { FR1: R(9) }, Date.parse("2026-12-20T00:00Z"));
  assert.equal(slots.get("FR1")!.right, true);
  assert.equal(slotWorth(slots.get("FR1")!, R(9)), 86);
  assert.equal(bracketScore(slots).points, 86);
});

test("submitting takes your picks, but keeps what you'd submitted for a game that's kicked off", () => {
  const done = [
    event("1", "College Football Playoff First Round", "2026-12-19T01:00Z", [side(R(9), 9, { winner: true, score: "30" }), side(R(8), 8, { score: "20" })], "post"),
    ...first.slice(1),
    ...quarters,
  ];
  const games = parseCfpGames({ events: done });
  const now = Date.parse("2026-12-19T10:00Z");
  // FR1's pick changed to the winner after it was submitted, but not submitted till after it was played.
  const picks = { FR1: R(9), QF1: R(9), FR2: R(5) };
  const { slots } = bracketView(games, picks, now);
  assert.deepEqual(entryToSubmit(slots, picks, { FR1: R(8), QF1: R(1) }, now), { FR1: R(8), QF1: R(9), FR2: R(5) });
  // Never submitted: nothing for it.
  assert.deepEqual(entryToSubmit(slots, picks, null, now), { QF1: R(9), FR2: R(5) });
  assert.equal(samePicks({ FR1: R(8) }, { FR1: R(8) }), true);
  assert.equal(samePicks({ FR1: R(8) }, { FR1: R(9) }), false);
  assert.equal(samePicks({ FR1: R(8) }, {}), false);
});

test("a pick taken off takes off the later picks that counted on its team", () => {
  const picks = { FR1: R(9), QF1: R(9), SF1: R(9), F: R(9), FR2: R(5) };
  assert.deepEqual(withoutPick(picks, "FR1"), { FR2: R(5) });
  assert.deepEqual(withoutPick(picks, "QF1"), { FR1: R(9), FR2: R(5) });
  assert.deepEqual(withoutPick({ FR1: R(9), QF1: R(1) }, "FR1"), { QF1: R(1) });
  assert.equal(withoutPick(picks, "QF2"), picks);
});

test("standings: tied on points, the most still possible first; then, the championship played, the closest tiebreaker", () => {
  const member = (name: string, picks: Record<string, string>, me = false) => ({ id: name, name, picks, me });
  const games = parseCfpGames({ events: [...first, ...quarters] });
  const now = Date.parse("2026-12-18T00:00Z");
  // No points, and no odds: every slot's worth half its round's points, picked or not — tied, sharing first.
  const early = standings([member("Ann", { FR1: R(9) }), member("Bo", { FR1: R(9), QF1: R(9) })], games, now);
  assert.deepEqual(early.map((r) => [r.member.name, r.rank]), [["Ann", 1], ["Bo", 1]]);
  const final = event("11", "College Football Playoff National Championship", "2027-01-20T01:00Z", [side(R(1), 1, { winner: true, score: "30" }), side(R(2), 2, { score: "20" })], "post");
  const played = parseCfpGames({ events: [...first, ...quarters, final] });
  const rows = standings(
    [member("Ann", { F: R(1), TB: "45" }), member("Bo", { F: R(1), TB: "52" }), member("Cy", { F: R(1) }, true), member("Di", { F: R(2), TB: "50" })],
    played,
    Date.parse("2027-01-21T00:00Z")
  );
  // The total's 50: Bo's 2 off, Ann's 5, Cy none; Di's pick was wrong.
  assert.deepEqual(rows.map((r) => [r.member.name, r.rank, r.tiebreakerOff]), [["Bo", 1, 2], ["Ann", 2, 5], ["Cy", 3, null], ["Di", 4, 0]]);
});

test("the tiebreaker's submitted with the bracket till the championship kicks off, and isn't counted as a game", () => {
  const games = parseCfpGames({ events: [...first, ...quarters] });
  const now = Date.parse("2026-12-18T00:00Z");
  const picks = { FR1: R(9), TB: "48" };
  const { slots } = bracketView(games, picks, now);
  assert.deepEqual(entryToSubmit(slots, picks, null, now), { FR1: R(9), TB: "48" });
  assert.equal(gamesPicked(picks), 1);
  assert.equal(tiebreakerOf(picks), 48);
  assert.equal(tiebreakerOf({}), null);
});
