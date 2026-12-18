import test from "node:test";
import assert from "node:assert/strict";
import { bracketScore, bracketView, gameName, parseCfpGames, roundOf, seedsOf, standings, withPick } from "./cfp-bracket";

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
  // Out of 28 in all: FR1 (1) and QF1 (2) gone.
  assert.equal(score.possible, 25);
  assert.equal(score.picked, 3);
});

test("changing a pick takes off the later picks that counted on the team it replaces", () => {
  const picks = { FR1: R(8), QF1: R(8), SF1: R(8), F: R(8), FR2: R(5) };
  assert.deepEqual(withPick(picks, "FR1", R(9)), { FR1: R(9), FR2: R(5) });
  assert.deepEqual(withPick(picks, "FR2", R(12)), { ...picks, FR2: R(12) });
});

test("a league's standings: most points first, then by name, ties sharing a place", () => {
  const done = [
    event("1", "College Football Playoff First Round", "2026-12-19T01:00Z", [side(R(9), 9, { winner: true, score: "30" }), side(R(8), 8, { score: "20" })], "post"),
    event("2", "College Football Playoff First Round", "2026-12-19T20:00Z", [side(R(12), 12, { score: "3" }), side(R(5), 5, { winner: true, score: "40" })], "post"),
    ...first.slice(2),
    ...quarters,
  ];
  const games = parseCfpGames({ events: done });
  const member = (name: string, picks: Record<string, string>) => ({ id: name, name, picks, me: false });
  const rows = standings([member("Ann", { FR1: R(8), FR2: R(5) }), member("Bo", { FR1: R(9), FR2: R(5), F: R(1) }), member("Cy", { FR1: R(9), FR2: R(5) })], games, Date.parse("2026-12-20T00:00Z"));
  assert.deepEqual(rows.map((r) => [r.member.name, r.rank, r.points]), [["Bo", 1, 2], ["Cy", 1, 2], ["Ann", 3, 1]]);
  assert.equal(rows[0].champion?.id, R(1));
});

test("a playoff game's name is its bowl's, sponsors left off", () => {
  assert.equal(gameName("Capital One Orange Bowl - CFP Quarterfinal", "quarter"), "Orange Bowl");
  assert.equal(gameName("College Football Playoff First Round", "first"), "First round");
});
