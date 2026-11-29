import test from "node:test";
import assert from "node:assert/strict";
import { ballSpot, broadcastsOf, gameBreak, gameClock, isOutsideUS, parseScoreboard, parseTeamSeason, periodBreak } from "./nfl-schedule";

function competitor(homeAway: "home" | "away", abbreviation: string, score: string) {
  return { homeAway, team: { abbreviation }, score };
}

test("parseScoreboard reads a normal pre-game event", () => {
  const games = parseScoreboard({
    events: [
      {
        id: 401671000,
        date: "2026-09-13T17:00Z",
        competitions: [
          {
            date: "2026-09-13T17:00Z",
            competitors: [competitor("home", "BUF", "0"), competitor("away", "NYJ", "0")],
            status: { type: { state: "pre" } },
          },
        ],
      },
    ],
  });
  assert.equal(games.length, 1);
  assert.deepEqual(games[0], {
    id: "401671000",
    homeTeam: "BUF",
    awayTeam: "NYJ",
    kickoff: "2026-09-13T17:00Z",
    state: "pre",
    homeScore: 0,
    awayScore: 0,
    venue: null,
    neutralSite: false,
    statusDetail: null,
    live: null,
  });
});

test("parseScoreboard reads the venue and neutral-site flag", () => {
  // The real 2026 week 1 opener, played in Melbourne.
  const games = parseScoreboard({
    events: [
      {
        id: 1,
        competitions: [
          {
            date: "2026-09-11T00:35Z",
            competitors: [competitor("home", "LAR", "0"), competitor("away", "SF", "0")],
            status: { type: { state: "pre" } },
            neutralSite: true,
            venue: {
              fullName: "Melbourne Cricket Ground",
              address: { city: "Melbourne", state: "VIC", country: "Australia" },
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(games[0].venue, {
    name: "Melbourne Cricket Ground",
    city: "Melbourne",
    state: "VIC",
    country: "Australia",
  });
  assert.equal(games[0].neutralSite, true);
  assert.equal(isOutsideUS(games[0]), true);
});

test("a game in the US is not flagged as outside it, neutral site or not", () => {
  const games = parseScoreboard({
    events: [
      {
        id: 1,
        competitions: [
          {
            date: "2026-09-13T17:00Z",
            competitors: [competitor("home", "CIN", "0"), competitor("away", "TB", "0")],
            status: { type: { state: "pre" } },
            venue: { fullName: "Paycor Stadium", address: { city: "Cincinnati", state: "OH", country: "USA" } },
          },
        ],
      },
    ],
  });
  assert.equal(isOutsideUS(games[0]), false);
});

test("a game with no venue data is assumed domestic rather than dropped off the map", () => {
  const games = parseScoreboard({
    events: [
      {
        id: 1,
        competitions: [
          {
            date: "2026-09-13T17:00Z",
            competitors: [competitor("home", "CIN", "0"), competitor("away", "TB", "0")],
            status: { type: { state: "pre" } },
          },
        ],
      },
    ],
  });
  assert.equal(games[0].venue, null);
  assert.equal(isOutsideUS(games[0]), false);
});

test("parseScoreboard reads live and final scores", () => {
  const games = parseScoreboard({
    events: [
      {
        id: 1,
        competitions: [
          {
            date: "2026-09-13T17:00Z",
            competitors: [competitor("home", "KC", "24"), competitor("away", "DEN", "17")],
            status: { type: { state: "in" } },
          },
        ],
      },
      {
        id: 2,
        competitions: [
          {
            date: "2026-09-13T20:00Z",
            competitors: [competitor("home", "SF", "31"), competitor("away", "SEA", "20")],
            status: { type: { state: "post" } },
          },
        ],
      },
    ],
  });
  assert.equal(games[0].state, "in");
  assert.equal(games[0].homeScore, 24);
  assert.equal(games[1].state, "post");
  assert.equal(games[1].awayScore, 20);
});

test("parseScoreboard normalizes ESPN's WSH to Sleeper's WAS", () => {
  const games = parseScoreboard({
    events: [
      {
        id: 1,
        competitions: [
          {
            date: "2026-09-13T17:00Z",
            competitors: [competitor("home", "WSH", "0"), competitor("away", "DAL", "0")],
            status: { type: { state: "pre" } },
          },
        ],
      },
    ],
  });
  assert.equal(games[0].homeTeam, "WAS");
});

test("parseScoreboard tolerates missing/malformed fields instead of throwing", () => {
  assert.deepEqual(parseScoreboard(null), []);
  assert.deepEqual(parseScoreboard({}), []);
  assert.deepEqual(parseScoreboard({ events: "not an array" }), []);
  assert.deepEqual(parseScoreboard({ events: [{ competitions: [] }] }), []);
  assert.deepEqual(parseScoreboard({ events: [{ competitions: [{ competitors: [competitor("home", "BUF", "0")] }] }] }), []);
});

test("parseScoreboard reads each team's record as of the game", () => {
  // Week 1, once it's final: every team 1-0 or 0-1.
  const games = parseScoreboard({
    events: [
      {
        id: 1,
        competitions: [
          {
            competitors: [
              { ...competitor("home", "SEA", "13"), records: [{ type: "total", summary: "1-0" }, { type: "home", summary: "1-0" }] },
              { ...competitor("away", "NE", "10"), records: [{ type: "road", summary: "0-1" }, { type: "total", summary: "0-1" }] },
            ],
            status: { type: { state: "post" } },
          },
        ],
      },
      { id: 2, competitions: [{ competitors: [competitor("home", "BUF", "0"), competitor("away", "NYJ", "0")], status: { type: { state: "pre" } } }] },
    ],
  });
  assert.deepEqual([games[0].homeRecord, games[0].awayRecord], ["1-0", "0-1"]);
  // None given, none made up.
  assert.deepEqual([games[1].homeRecord, games[1].awayRecord], [undefined, undefined]);
});

test("gameClock writes a game's clock quarter first", () => {
  assert.equal(gameClock("12:43 - 2nd"), "2Q 12:43");
  assert.equal(gameClock("0:07 - 4th"), "4Q 0:07");
  assert.equal(gameClock("5:00 - OT"), "OT 5:00");
  assert.equal(gameClock("End of 3rd Quarter"), "End 3Q");
  assert.equal(gameClock("Halftime"), "Half");
  assert.equal(gameClock("Delayed"), "Delayed");
});

test("ballSpot reads ESPN's spot of the ball as yards to the end zone for the team with it", () => {
  assert.equal(ballSpot("DET 4", "DET"), 96);
  assert.equal(ballSpot("DET 4", "GB"), 4);
  assert.equal(ballSpot("WSH 30", "WAS"), 70);
  assert.equal(ballSpot("50", "KC"), 50);
  assert.equal(ballSpot("", "KC"), null);
  assert.equal(ballSpot("DET 4", null), null);
});

test("periodBreak: the quarter just over, while the game's paused before the next", () => {
  assert.equal(periodBreak("End of 1st Quarter"), 1);
  assert.equal(periodBreak("End of 2nd Quarter"), 2);
  assert.equal(periodBreak("Halftime"), 2);
  assert.equal(periodBreak("End of 3rd Quarter"), 3);
  assert.equal(periodBreak("4:31 - 2nd"), null);
  assert.equal(periodBreak(null), null);
});

test("a team's season reads its bye and each week's opponent from ESPN's team schedule", () => {
  const event = (week: number, home: string, away: string, completed: boolean) => ({
    week: { number: week },
    competitions: [{ competitors: [{ homeAway: "home", team: { abbreviation: home } }, { homeAway: "away", team: { abbreviation: away } }], status: { type: { completed, state: completed ? "post" : "pre" } } }],
  });
  const season = parseTeamSeason({ byeWeek: 10, events: [event(1, "KC", "LAC", true), event(2, "WSH", "KC", false)] }, "KC");
  assert.equal(season?.byeWeek, 10);
  assert.deepEqual(season?.games.get(1), { opponent: "LAC", final: true });
  // ESPN's Washington as Sleeper spells it.
  assert.deepEqual(season?.games.get(2), { opponent: "WAS", final: false });
});

test("without ESPN naming a bye, it's the one week of the season with no game", () => {
  const events = [1, 2, 3, 5, 6].map((week) => ({ week: { number: week }, competitions: [{ competitors: [{ team: { abbreviation: "DET" } }, { team: { abbreviation: "GB" } }] }] }));
  assert.equal(parseTeamSeason({ events }, "DET")?.byeWeek, 4);
  assert.equal(parseTeamSeason({ events: [] }, "DET"), null);
});

test("a game's broadcasts are its national networks and streams, each once, else its plain broadcast names", () => {
  const geo = (shortName: string, market = "National") => ({ type: { shortName: "TV" }, market: { type: market }, media: { shortName } });
  assert.deepEqual(broadcastsOf({ geoBroadcasts: [geo("NBC"), geo("Peacock"), geo("NBC"), geo("KSHB", "Home")] }), ["NBC", "Peacock"]);
  assert.deepEqual(broadcastsOf({ broadcasts: [{ market: "national", names: ["Prime Video"] }] }), ["Prime Video"]);
  assert.deepEqual(broadcastsOf({}), []);
});

test("gameBreak: the half's over as soon as the latest play says so, before the scoreboard's status does", () => {
  const last = (type: string, text: string) => ({ id: "9", text, type, scoreValue: 0, team: null, athletes: [] });
  const live = (lastPlay: ReturnType<typeof last> | null) => ({ possession: null, isRedZone: false, downDistance: null, lastPlay });
  assert.equal(gameBreak({ statusDetail: "0:00 - 2nd", live: live(last("End of Half", "END OF 2ND QUARTER")) }), 2);
  assert.equal(gameBreak({ statusDetail: "0:00 - 1st", live: live(last("End Period", "End of 1st Quarter")) }), 1);
  assert.equal(gameBreak({ statusDetail: "Halftime", live: live(null) }), 2);
  assert.equal(gameBreak({ statusDetail: "0:41 - 2nd", live: live(last("Rush", "J.Cook up the middle for 3 yards")) }), null);
});
