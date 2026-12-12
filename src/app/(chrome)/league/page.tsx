"use client";

import { Welcome } from "@/components/Welcome";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { FLOOR_TILT, HORIZON_SHARE } from "@/lib/grid-room";
import { createFloorTiltStore } from "@/lib/floor-tilt";
import { FloorGrid } from "@/components/FloorGrid";
import { FloorReflection } from "@/components/FloorReflection";
import { ScrollThumb } from "@/components/ScrollThumb";
import { useSwipePager } from "@/hooks/useSwipePager";
import { LIST_MOVE, useListScroll } from "@/hooks/useListScroll";
import { HeaderLeagueSwitcher, LeagueSwitcher, MIDDLE_OVER_SIDE, RoomLeague, roomTextZoom } from "@/components/LeagueSwitcher";
import { BriefMatchups, CareerStageContext, CarriedCard, MatchupList, MatchupProviders, MatchupSlide, MatchupStack, useLineNoteOf, useMatchupHeadToHead } from "@/components/LeagueMatchupCarousel";
import { RoomBench, RoomGraph, STAGE_MS, StagePlaces, useStageShown, wallZoom } from "@/components/LeagueRoomStages";
import { LeagueHistory } from "@/components/LeagueHistory";
import { WriteupsPanel } from "@/components/LeagueRoomWriteups";
import { BenchIcon, DocumentIcon, HistoryIcon, LeagueRoomIcon, PayoutIcon, ScoreGraphIcon } from "@/components/ui/Icon";
import { PageView, usePublishPageViews } from "@/lib/page-views";
import { CloseButton, FLOOR_ACTIONS, FloorAction, floorButtonRow, FloorPager } from "@/components/LeagueRoomFloor";
import type { MatchupSide } from "@/components/MatchupGraph";
import { PayoutStage } from "@/components/LeagueRoomPayouts";
import { FloorRace, flattestRaceTilt, type FloorRunner } from "@/components/FloorRace";
import { playSound } from "@/lib/sound";
import { LeagueTeamOption, useLeagueTeams } from "@/hooks/useLeagueTeams";
import type { ResolvedMatchupGame } from "@/hooks/useLeagueMatchupCarousel";
import { weighProjection } from "@/lib/sleeper";
import { useConfig } from "@/hooks/useConfig";
import { PendingMatchups, usePendingMatchups, useSummariesAsItStands } from "@/hooks/useAsItStands";
import { useLeagueMatchupCarousel } from "@/hooks/useLeagueMatchupCarousel";
import { useLineupDetails } from "@/hooks/useLineupDetails";
import { getLeagueSummary, LeagueSummary, teamStandings } from "@/lib/league-data";
import { avatarUrl, getCurrentWeek } from "@/lib/sleeper";
import { setHeaderWeek, useHeaderWeek } from "@/lib/header-week";
import { WeekPicker, weekLabel } from "@/components/WeekPicker";
import { useNFLState } from "@/hooks/useNFLState";
import { useProMember } from "@/lib/billing";
import { setHeaderBare, useBackStep, useHeaderSlot } from "@/lib/header-slot";
import { visibleLeagues } from "@/lib/localStore";
import type { ResolvedPlayer } from "@/lib/players";
import { TABLET_UP } from "@/lib/layout";

/** The NFL regular season's weeks, all of which the header's week picker offers. */
const NFL_WEEKS = 18;

// From tablet width up (see TABLET_UP), three columns stand in the room; narrower, the phone's scene.
const DESKTOP = TABLET_UP;
const onDesktopChange = (listener: () => void) => {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
// Where the columns' first rows sit: under the header (the league switcher in it, on a phone), and a gap.
const UNDER_HEADER = "var(--header-h, 0px) + 0.625rem";
// (On a phone, close under the header: room on the back wall's kept for the lineups, the floor's raised for the race.)
const UNDER_SWITCHER = "var(--header-h, 0px) + 0.25rem";
// How far above the horizon a lineup fitted to the space ends.
const OVER_HORIZON = "0.5rem";
/** A phone's League Room's horizon (a share of the room's height): raised a little from the other rooms' (WALL_SHARE, 0.8),
 * for more of the floor under it for the week's race — the lineups and the bench over it alike. */
const PHONE_LINEUP_SHARE = 0.76;
/** How far a phone's League Room floor is laid back (see PhoneRoom), for its grid to draw. */
const PHONE_TILT = createFloorTiltStore(FLOOR_TILT);
/** How far down the phone's tab bar the top of its lit (grown) icon is (px): its 64px row, the 22px icon grown 1.65×. */
const TAB_ICON_TOP = 13;
// What of the floor's kept clear at the room's bottom, under the floor's buttons (px).
const FOOT_PX = 52;
// From laptop width up, how wide each side column is against the middle one: the middle wider, not dominating.
const SIDE_SHARE = 1;
const MIDDLE_SHARE = MIDDLE_OVER_SIDE;

/** One league as the room shows it: its official summary, as it stands (see useSummariesAsItStands), and its unfinished weeks' matchups. */
interface RoomLeagueData {
  official: LeagueSummary;
  shown: LeagueSummary;
  pending: PendingMatchups | null;
}

/**
 * A league's lineups for a week, and all that's shown around them: its matchups, each
 * team's standing, owner and all-time head-to-head, each starter's tone and note, and each team's projected total.
 */
function useLeagueRoom(league: RoomLeagueData, week: number | null, userId: string | null | undefined) {
  const { official, shown, pending } = league;
  const leagueId = official.league.league_id;
  const standings = useMemo(() => teamStandings(shown), [shown]);
  // Who owns each roster, for the all-time head-to-head beside each matchup's PF/PA.
  const owners = useMemo(
    () => new Map((official.rosters ?? []).filter((r) => r.owner_id).map((r) => [r.roster_id, r.owner_id as string])),
    [official]
  );
  const myRosterId = official.standings.find((r) => r.ownerId === userId)?.rosterId ?? null;
  const carousel = useLeagueMatchupCarousel(leagueId, week);
  const season = official.league.season ?? null;
  const scoring = official.league.scoring_settings;
  const { weekGames, projectionStats, projected, lineTones, lineNotes } = useLineupDetails(carousel, season, week, scoring);
  const allTime = useMatchupHeadToHead(leagueId, pending, owners);
  const providers = (children: React.ReactNode) => (
    <MatchupProviders
      projected={projected}
      lineTones={lineTones}
      lineNotes={lineNotes}
      dynasty={carousel?.dynasty}
      positions={carousel?.positions}
      season={season}
      scoring={scoring}
      fullNames
    >
      {children}
    </MatchupProviders>
  );
  return { leagueId, standings, owners, myRosterId, carousel, allTime, providers, weekGames, projectionStats, scoring, projected };
}

/**
 * Every team in a league's week as a runner in the race down the floor (see FloorRace), its score how far it's got,
 * marked by its team's logo (`teams`), its projected total (`projected`, by roster) where its line runs on to — a
 * matchup's two side by side, so each lane stays put as the scores change — yours (`myRosterId`) marked so, and which
 * matchup each team's in.
 */
function teamRace(
  games: ResolvedMatchupGame[],
  teams: LeagueTeamOption[] | null,
  myRosterId: number | null,
  projected: Map<number, number> | null | undefined
): { runners: FloorRunner[]; matchupOf: number[] } {
  const logos = new Map((teams ?? []).map((t) => [t.rosterId, t.avatar]));
  const all = games.flatMap((g) => g.teams.map((t) => ({ team: t, matchupId: g.matchupId })));
  return {
    runners: all.map(({ team }) => ({
      key: String(team.rosterId),
      points: team.points,
      projected: projected?.get(team.rosterId) ?? null,
      label: `${team.teamName}: ${team.points.toFixed(2)}${projected?.has(team.rosterId) ? `, projected ${projected.get(team.rosterId)!.toFixed(2)}` : ""}`,
      logo: logos.get(team.rosterId) ?? null,
      mine: team.rosterId === myRosterId,
    })),
    matchupOf: all.map(({ matchupId }) => matchupId),
  };
}

/** A league's week's matchups as a pane has them (and as they're scored, live), and each team's projected total. */
interface PaneGames {
  leagueId: string;
  games: ResolvedMatchupGame[];
  projected: Map<number, number> | null;
}

/** How long the room takes to look from the lineups to a stage on its floor, or back (ms). */
const LOOK_MS = 500;

/**
 * Where the room's horizon is (a share of its height), eased to `target` as it changes — straight there the first
 * time. With the lineups up, low, the room seen nearly straight on, the floor's buttons standing just in front; with a
 * stage on the floor (the bench, the score graph, the payouts, a player's card), up where the home page's is.
 */
function useRoomShare(target: number | null): number {
  const [shown, setShown] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  useEffect(() => {
    last.current = shown;
  });
  useEffect(() => {
    if (target === null) return;
    const from = last.current;
    let start: number | null = null;
    let frame = requestAnimationFrame(function step(now) {
      if (from === null || Math.abs(from - target) < 1e-4) return setShown(target);
      start ??= now;
      const t = Math.min(1, (now - start) / LOOK_MS);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      setShown(from + (target - from) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown ?? target ?? HORIZON_SHARE;
}

const loadingLineups = <p className="text-sm text-ink-secondary">Loading lineups…</p>;
const noMatchups = <p className="text-sm text-ink-secondary">No matchups this week.</p>;

/**
 * The league page in the room (for now beside the old one, see /league): your leagues, the lineups and the league's
 * matchups at the back of the room. From laptop width up, three columns facing you square on, on the back wall down
 * to the horizon, reflected in the floor — your leagues on the left, picking the one shown; its matchups on the right,
 * picking the one whose lineups are in the middle (yours, until another's picked). On a phone, the league's name in
 * the header, and its matchups' lineups right under it at the back of the room, above the horizon, where the home page's starters list is — swiped sideways together to the next league (or tapped for the list).
 */
function LeagueRoomContent() {
  const { config, loaded, refresh } = useConfig();
  const desktop = useSyncExternalStore(onDesktopChange, () => window.matchMedia(DESKTOP).matches, () => false);
  // The room fits the screen: the page itself never scrolls (only its columns do).
  useEffect(() => {
    const [html, body] = [document.documentElement.style, document.body.style];
    const was = [html.overflow, html.overscrollBehavior, body.overflow, body.overscrollBehavior];
    html.overflow = body.overflow = "hidden";
    html.overscrollBehavior = body.overscrollBehavior = "none";
    window.scrollTo(0, 0);
    return () => {
      [html.overflow, html.overscrollBehavior, body.overflow, body.overscrollBehavior] = was;
    };
  }, []);

  const [summaries, setSummaries] = useState<LeagueSummary[] | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The week shown: the current one, unless another's been picked from the header's "Week N".
  const [viewWeek, setViewWeek] = useState<number | null>(null);
  const shownWeek = viewWeek ?? week;
  useEffect(() => {
    setHeaderWeek(
      week != null && shownWeek != null
        ? { week: shownWeek, currentWeek: week, lastWeek: NFL_WEEKS, regularSeasonWeeks: null, onChange: setViewWeek }
        : null
    );
  }, [week, shownWeek]);
  useEffect(() => () => setHeaderWeek(null), []);

  // Leagues hidden in Settings stay out, as on the home page.
  const ids = visibleLeagues(config.leagues)
    .map((l) => l.leagueId)
    .join(",");
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    (async () => {
      setError(null);
      try {
        const currentWeek = await getCurrentWeek();
        const loadedSummaries = await Promise.all((ids ? ids.split(",") : []).map((id) => getLeagueSummary(id, currentWeek)));
        if (cancelled) return;
        setWeek(currentWeek);
        setSummaries(loadedSummaries.filter((s): s is LeagueSummary => s !== null));
      } catch {
        if (!cancelled) setError("Couldn't reach Sleeper's API. Check your connection and try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, ids]);

  // Standings counting the week being played, when "as it stands" is on — as on the home page.
  const shownSummaries = useSummariesAsItStands(summaries);
  const pendingByLeague = usePendingMatchups(summaries);
  const rooms = useMemo<RoomLeagueData[]>(
    () =>
      (summaries ?? []).map((official, i) => ({
        official,
        shown: shownSummaries?.[i] ?? official,
        pending: pendingByLeague?.get(official.league.league_id) ?? null,
      })),
    [summaries, shownSummaries, pendingByLeague]
  );
  const leagues = useMemo<RoomLeague[]>(
    () => rooms.map(({ official }) => ({ leagueId: official.league.league_id, name: official.league.name, logo: avatarUrl(official.league.avatar, "full") })),
    [rooms]
  );

  // The league shown: the one in the address (?id=), else your first.
  const asked = useSearchParams().get("id");
  const index = Math.max(0, leagues.findIndex((l) => l.leagueId === asked));
  const pickLeague = (id: string) => window.history.replaceState(null, "", `?id=${id}`);

  // The room's height as it's drawn (not 100vh, which a browser's toolbars can make taller than the screen).
  const [room, setRoom] = useState<HTMLDivElement | null>(null);
  const [roomSize, setRoomSize] = useState<{ width: number; height: number } | null>(null);
  const roomHeight = roomSize?.height ?? null;
  // Where the room's horizon is: told by the room (see RoomProps' onShare), eased there.
  const [shareTarget, setShareTarget] = useState<number | null>(null);
  const share = useRoomShare(shareTarget);
  // The room's floor grid put away while the payouts draw the floor themselves (see PayoutStage).
  const [floorAway, setFloorAway] = useState(false);
  useEffect(() => {
    if (!room) return;
    const measure = () => setRoomSize({ width: room.clientWidth || window.innerWidth, height: room.clientHeight || window.innerHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    return () => observer.disconnect();
  }, [room]);

  if (!loaded || summaries === null) {
    return <Card className="p-12 text-center text-sm text-ink-secondary">{error ?? "Loading your leagues…"}</Card>;
  }
  if (rooms.length === 0) return <Welcome onReady={refresh} />;

  const roomVars = roomHeight ? { ["--room-h" as string]: `${roomHeight}px` } : undefined;
  return (
    <div style={roomVars}>
      <h1 className="sr-only">{leagues[index].name}</h1>
      <div ref={setRoom} aria-hidden className="grid-room" style={{ ["--horizon" as string]: `${share * 100}%` }}>
        <FloorGrid share={share} away={floorAway} tilt={desktop ? undefined : PHONE_TILT} />
      </div>
      {desktop ? (
        <DesktopRoom rooms={rooms} leagues={leagues} index={index} week={shownWeek} currentWeek={week} userId={config.sleeperUserId} onPick={pickLeague} room={roomSize} floorAway={floorAway} onFloorAway={setFloorAway} onShare={setShareTarget} share={share} />
      ) : (
        <PhoneRoom rooms={rooms} leagues={leagues} index={index} week={shownWeek} currentWeek={week} userId={config.sleeperUserId} onPick={pickLeague} room={roomSize} floorAway={floorAway} onFloorAway={setFloorAway} onShare={setShareTarget} />
      )}
    </div>
  );
}

interface RoomProps {
  rooms: RoomLeagueData[];
  leagues: RoomLeague[];
  index: number;
  week: number | null;
  /** The NFL's week now (the week shown may be another). */
  currentWeek: number | null;
  userId: string | null | undefined;
  onPick: (leagueId: string) => void;
  /** The room's size as it's drawn. */
  room: { width: number; height: number } | null;
  /** The payouts have the floor (see PayoutStage): the room's own grid is put away, and it's kept clear until they've
   * gone again. */
  floorAway: boolean;
  onFloorAway: (away: boolean) => void;
  /** Where the room's horizon should be (a share of its height): low under the lineups, to show more of them, the floor's
   * buttons just in front of it (see floorButtonRow) — up where the home page's is while a stage has the floor. */
  onShare: (share: number) => void;
  /** Where the room's horizon is now (a share of its height), on its way to what it was told. */
  share?: number;
}

/** The room's horizon for what's up: the lineups' (`lineups`, see floorButtonRow), else the stages'. */
function useShareFor(onShare: (share: number) => void, lineups: number, stage: boolean) {
  useEffect(() => {
    onShare(stage ? HORIZON_SHARE : lineups);
  }, [onShare, lineups, stage]);
}

/** The floor's button that's open (its panel up), closed again by Escape. */
function useFloorAction(initial: FloorAction | null = null) {
  const [action, setAction] = useState<FloorAction | null>(initial);
  // (What's up now, for its sound going down: see close.)
  const up = useRef(action);
  useEffect(() => {
    up.current = action;
  }, [action]);
  const close = useCallback(() => {
    if (up.current) playSound("sink");
    setAction(null);
  }, []);
  useEffect(() => {
    if (!action) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [action, close]);
  const pick = useCallback((next: FloorAction) => {
    // Standing up off the floor — or, from another one up, its sound as it swaps in.
    playSound(up.current ? "swipe" : "rise");
    setAction(next);
  }, []);
  return { action, pick, close };
}

/**
 * Tells `onBottom` where an element's bottom is on screen (y) — no lower than the bottom of the list it's scrolled in
 * — as it changes size, or its list scrolls.
 */
function useBottom(el: HTMLElement | null, onBottom: ((y: number) => void) | undefined) {
  useEffect(() => {
    if (!el || !onBottom) return;
    const list = el.closest<HTMLElement>("[data-scroll-list]");
    const report = () => {
      const bottom = el.getBoundingClientRect().bottom;
      onBottom(list ? Math.min(bottom, list.getBoundingClientRect().bottom) : bottom);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    list?.addEventListener(LIST_MOVE, report);
    list?.addEventListener("scroll", report);
    window.addEventListener("resize", report);
    return () => {
      observer.disconnect();
      list?.removeEventListener(LIST_MOVE, report);
      list?.removeEventListener("scroll", report);
      window.removeEventListener("resize", report);
    };
  }, [el, onBottom]);
}

/** How far the panels up out of the floor stand from the horizon (px). */
const PANEL_GAP_PX = 8;

/**
 * A phone: one scene that doesn't scroll, standing in the room — the header cleared down to a back button, the
 * league's name (see LeagueSwitcher) and the app's logo, and under it each league's lineups side by side, the one
 * picked on screen. A sideways swipe anywhere slides the
 * names and the lineups along together to the next league (see useSwipePager).
 */
function PhoneRoom({ rooms, leagues, index, week, currentWeek, userId, onPick, room, floorAway, onFloorAway, onShare }: RoomProps) {
  const { action, pick, close } = useFloorAction();
  // The write-ups up: the matchups in brief, the write-up up to just under them (where they end on screen).
  const writeups = action === "writeups";
  const [briefEnd, setBriefEnd] = useState<number | null>(null);
  // How far the write-ups' header is dragged up from under the matchups (px, up negative), that share of the way to
  // the page's header, and whether it's being dragged now: the matchups go with it.
  const [lift, setLift] = useState({ by: 0, share: 0, moving: false });
  // A player's card up on the floor (see cardStage): the floor's buttons make way.
  const [cardUp, setCardUp] = useState(false);
  // The header's back button closes the floor's panel while one's up.
  useBackStep(action !== null, close);
  // The tab bar's top: the floor's buttons and panels stop above it.
  const [tabBar, setTabBar] = useState(0);
  useEffect(() => {
    const read = () => setTabBar(parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tabbar-h")) || 0);
    read();
    window.addEventListener("resize", read);
    const late = window.setTimeout(read, 500);
    return () => {
      window.removeEventListener("resize", read);
      window.clearTimeout(late);
    };
  }, []);
  const [panes, setPanes] = useState<HTMLDivElement | null>(null);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [names, setNames] = useState<HTMLDivElement | null>(null);
  // The lineups' reflections, slid along with them.
  const [reflections, setReflections] = useState<HTMLDivElement | null>(null);
  // The league's name in the header swiped to the next league (or tapped, to pick one); a swipe anywhere else steps
  // through the room's views instead (see FloorPager).
  useSwipePager({
    surfaces: [bar],
    tracks: [panes, names],
    follow: reflections,
    count: rooms.length,
    index,
    onPick: (page) => onPick(leagues[page].leagueId),
  });
  // The header taken over: the league's name in its middle.
  useEffect(() => {
    setHeaderBare(true);
    return () => setHeaderBare(false);
  }, []);
  const slot = useHeaderSlot();
  // Every team's score this week as bars on the floor (see teamScoreBars), the first of what's swiped through there.
  const shownLeague = leagues[index].leagueId;
  const [paneGames, setPaneGames] = useState<PaneGames | null>(null);
  const leagueTeams = useLeagueTeams(shownLeague);
  const myRosterId = rooms[index].official.standings.find((r) => r.ownerId === userId)?.rosterId ?? null;
  const race = useMemo(
    () =>
      paneGames?.leagueId === shownLeague
        ? teamRace(paneGames.games, leagueTeams, myRosterId, paneGames.projected)
        : teamRace([], leagueTeams, myRosterId, null),
    [paneGames, shownLeague, leagueTeams, myRosterId]
  );
  // The bench's and the score graph's stages: on the back wall where the lineups were (they step aside), and the floor.
  // A player's card too: a stage of his own (see PlayerStage).
  const fullStage = action === "bench" || action === "graph" || action === "payouts" || action === "history" || floorAway || cardUp;
  // The horizon low, a little above the Values page's and the Trade Monitor's (see PHONE_LINEUP_SHARE): the lineups on
  // the back wall, most of the screen, and the floor in front of them a strip, for the week's race.
  const lineupShare = PHONE_LINEUP_SHARE;
  // The room's views, swiped through one at a time (see FloorPager): the lineups (the week's scores on the floor), then
  // each of what its buttons open, open — swiped to as if pressed.
  const page = action ? 1 + FLOOR_ACTIONS.findIndex((a) => a.id === action) : 0;
  // While the payouts have the floor, as it swings up and back down (see PayoutStage): the lineups behind it under its
  // horizon, and given way to what the payouts put on the wall once it's looked down — set as it moves, every frame.
  const [lineupBox, setLineupBox] = useState<HTMLDivElement | null>(null);
  const onPayoutWall = useCallback(
    (wall: { foot: number; fade: number } | null) => {
      if (!lineupBox) return;
      if (wall) {
        lineupBox.style.setProperty("--payout-foot", `${wall.foot - 8}px`);
        lineupBox.style.setProperty("--payout-fade", String(wall.fade));
      } else {
        lineupBox.style.removeProperty("--payout-foot");
        lineupBox.style.removeProperty("--payout-fade");
      }
    },
    [lineupBox]
  );
  const raceTop = room ? room.height * lineupShare + 4 : 0;
  const raceBox = room
    ? { top: raceTop, height: Math.max(0, room.height - tabBar + TAB_ICON_TOP - 2 - raceTop), left: PANEL_GAP_PX, width: room.width - 2 * PANEL_GAP_PX }
    : { top: 0, height: 0, left: 0, width: 0 };
  // The floor (the lineups' and the bench's alike) laid back as flat as it'll go with the race's front row still whole
  // on the screen, both ends of its wall — looked down on no more than that (see flattestRaceTilt).
  const teamCount = race.runners.length || rooms[index].official.standings.length;
  const tilt = room ? flattestRaceTilt(room, raceBox, lineupShare, teamCount) : FLOOR_TILT;
  useLayoutEffect(() => PHONE_TILT.set(tilt), [tilt]);
  const toPage = useCallback((next: number) => (next === 0 ? close() : pick(FLOOR_ACTIONS[next - 1].id)), [close, pick]);
  // Its views, for the tab bar to show flowing out of the League's own icon (see TabBar).
  usePublishPageViews("/league", PHONE_PAGE_VIEWS, action ?? "lineups", (id) => (id === "lineups" ? close() : pick(id as FloorAction)));
  // A player's card keeps the horizon where it is: his charts on the wall, who he is on the floor in front. So does the
  // bench (and a card opened from it): the floor as the lineups have it, not raised for it as the other views raise it.
  const bench = action === "bench";
  useShareFor(onShare, lineupShare, (action !== null && !writeups && !bench) || floorAway);
  const stagePlaces: StagePlaces | null = room
    ? {
        wall: {
          top: `calc(${UNDER_SWITCHER})`,
          height: `calc(${room.height * HORIZON_SHARE - PANEL_GAP_PX}px - (${UNDER_SWITCHER}))`,
          left: PANEL_GAP_PX,
          width: room.width - 2 * PANEL_GAP_PX,
        },
        floor: { top: room.height * HORIZON_SHARE + PANEL_GAP_PX, bottom: room.height - tabBar - PANEL_GAP_PX, left: PANEL_GAP_PX, width: room.width - 2 * PANEL_GAP_PX },
        room,
        // Reflected in the floor at its foot, as everything standing over the horizon is.
        reflect: true,
      }
    : null;
  // A player's card: his own stage, the lineups stepping aside — under the horizon where it is, not raised for it.
  const cardPlaces: StagePlaces | null = room
    ? {
        wall: {
          top: `calc(${UNDER_SWITCHER})`,
          height: `calc(${room.height * lineupShare - PANEL_GAP_PX}px - (${UNDER_SWITCHER}))`,
          left: PANEL_GAP_PX,
          width: room.width - 2 * PANEL_GAP_PX,
        },
        floor: { top: room.height * lineupShare + PANEL_GAP_PX, bottom: room.height - tabBar - PANEL_GAP_PX, left: PANEL_GAP_PX, width: room.width - 2 * PANEL_GAP_PX },
        room,
        share: lineupShare,
        reflect: true,
      }
    : null;
  const cardStage = room
    ? {
        top: room.height * lineupShare + PANEL_GAP_PX,
        bottom: room.height - tabBar - PANEL_GAP_PX,
        className: "inset-x-2",
        room,
        onShow: setCardUp,
        places: cardPlaces ?? undefined,
      }
    : null;
  return (
    <CareerStageContext.Provider value={cardStage}>
      <div className="fixed inset-0 touch-none">
        <div
          ref={setLineupBox}
          className={`absolute inset-x-0 top-0 overflow-hidden ${floorAway ? "pointer-events-none" : `transition-opacity duration-300 ${fullStage ? "pointer-events-none opacity-0" : ""}`}`}
          inert={fullStage}
          style={{
            height: `calc(var(--room-h, 100svh) * ${lineupShare})`,
            // The write-ups' header dragged up: the matchups over it go up with it, fading away (see WriteupsPanel's onLift).
            ...(writeups && lift.by !== 0 ? { transform: `translateY(${lift.by}px)`, opacity: 1 - lift.share } : null),
            transition: lift.moving || floorAway ? "none" : "transform 300ms ease-out, opacity 300ms ease-out",
            // While the payouts have the floor: behind it under its horizon, giving way to theirs once it's looked down.
            ...(floorAway ? { clipPath: "inset(0 0 calc(100% - var(--payout-foot, 100%)) 0)", opacity: "calc(1 - var(--payout-fade, 0))" } : {}),
          }}
        >
          <div ref={setPanes} className="flex h-full will-change-transform">
            {rooms.map((r, i) => (
              <div key={r.official.league.league_id} className="relative h-full w-full shrink-0">
                {/* Only the league on screen and those either side of it, ready to be swiped to. */}
                {Math.abs(i - index) <= 1 ? (
                  <LeaguePane
                    league={r}
                    week={week}
                    userId={userId}
                    reflections={reflections}
                    brief={writeups}
                    share={lineupShare}
                    onBriefEnd={i === index ? setBriefEnd : undefined}
                    onGames={i === index ? setPaneGames : undefined}
                  />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* The lineups' reflections — put away while something else stands over the horizon in front of them (a stage, the
          write-ups), which has its own. */}
      <div ref={setReflections} className={`pointer-events-none fixed inset-0 will-change-transform transition-opacity duration-300 ${fullStage || writeups ? "opacity-0" : ""}`} />
      {slot
        ? createPortal(<LeagueSwitcher leagues={leagues} selectedId={leagues[index].leagueId} onSelect={onPick} bar={setBar} track={setNames} />, slot)
        : null}
      {/* The room's views, swiped through, and the panel each brings up. */}
      {room ? (
        <>
          <FloorPager pages={1 + FLOOR_ACTIONS.length} page={page} onPage={toPage} hidden={cardUp} floorBottom={room.height - tabBar} />
          {/* The lineups' page: every team's score this week as a race on the floor in front of them — from the horizon
              down to just over the top of the tab bar's lit icon (see TabBar: its 64px row, the icon grown to 36px in its
              middle). */}
          {race.runners.length > 0 ? (
            <div
              data-floor-ui
              className={`fixed z-[4] transition-opacity duration-300 ${action === null && !cardUp && !floorAway ? "" : "pointer-events-none opacity-0"}`}
              inert={action !== null || cardUp || floorAway}
              style={raceBox}
            >
              <FloorRace
                runners={race.runners}
                label="Every team's score this week"
                room={room}
                share={lineupShare}
                tilt={tilt}
                box={raceBox}
                onPick={() => {}}
              />
            </div>
          ) : null}
          {/* The write-ups: its sections one over another on the back wall, from just under the matchups (or, its header
              dragged up, the page's header) down to the horizon, scrolled through — the one on screen lit among the
              tabs on the floor, a tab tapped scrolling to its section. */}
          <WriteupsPanel
            open={writeups}
            leagueId={leagues[index].leagueId}
            currentWeek={currentWeek}
            top={(briefEnd ?? room.height * 0.3) + PANEL_GAP_PX}
            bottom={room.height * lineupShare - PANEL_GAP_PX}
            className="inset-x-2"
            onClose={close}
            floor={{ width: room.width, height: room.height, share: lineupShare, bottom: room.height - tabBar }}
            onLift={setLift}
          />
          {stagePlaces ? (
            <>
              {/* The bench's list, making way for a player's card opened from it (back to it as the card's put away). */}
              <RoomStagePanel kind="bench" open={bench} hidden={cardUp} places={cardPlaces ?? stagePlaces} onClose={close} league={rooms[index]} week={week} userId={userId} />
              <RoomStagePanel kind="graph" open={action === "graph"} places={stagePlaces} onClose={close} league={rooms[index]} week={week} userId={userId} />
            </>
          ) : null}
          <PayoutStage
            open={action === "payouts"}
            leagueId={leagues[index].leagueId}
            currentWeek={currentWeek}
            room={room}
            title={{ top: `calc(${UNDER_SWITCHER})`, left: PANEL_GAP_PX, width: room.width - 2 * PANEL_GAP_PX }}
            floor={{ bottom: room.height - tabBar - PANEL_GAP_PX, left: PANEL_GAP_PX, width: room.width - 2 * PANEL_GAP_PX }}
            // As from laptop width up: the rules on the wall, the floor's horizon under them, the board all that's on it.
            atBottom
            pans
            from={lineupShare}
            fromTilt={tilt}
            onClose={close}
            onAway={onFloorAway}
            onWall={onPayoutWall}
          />
          {/* The league's history: in the lineups' place on the wall, scrolled through. */}
          <PhoneHistory open={action === "history"} leagueId={leagues[index].leagueId} bottom={room.height * lineupShare - PANEL_GAP_PX} onClose={close} />
        </>
      ) : null}
    </CareerStageContext.Provider>
  );
}

/**
 * A league's lineups on a phone: every matchup stacked, yours open (see MatchupStack), scrolling as one list at the
 * back of the room, above the horizon — up under the see-through header and coming up from behind the
 * horizon, reflected in the floor there (into `reflections`).
 */
function LeaguePane({
  league,
  week,
  userId,
  reflections,
  brief = false,
  share,
  onBriefEnd,
  onGames,
}: {
  league: RoomLeagueData;
  week: number | null;
  userId: string | null | undefined;
  reflections: HTMLElement | null;
  /** Every matchup in brief, no lineups (the write-ups are up) — and told where they end on screen. */
  brief?: boolean;
  /** Where the room's horizon is under the lineups (a share of its height). */
  share: number;
  onBriefEnd?: (y: number) => void;
  /** Told its league's week's matchups as they come in (and as they're scored, live). */
  onGames?: (games: PaneGames) => void;
}) {
  const { leagueId, standings, owners, myRosterId, carousel, allTime, providers, projected } = useLeagueRoom(league, week, userId);
  useEffect(() => {
    if (carousel && carousel.leagueId === leagueId) onGames?.({ leagueId, games: carousel.games, projected });
  }, [carousel, leagueId, onGames, projected]);
  const [column, setColumn] = useState<HTMLDivElement | null>(null);
  const [briefList, setBriefList] = useState<HTMLDivElement | null>(null);
  useBottom(brief ? briefList : null, onBriefEnd);
  // Scrolled as an iPhone scrolls, by the page, so its reflection moves with it exactly (see useListScroll).
  useListScroll(column);
  // The week over the matchups (see WallWeek): scrolled up out of sight under the header at first — and for another
  // week's lineups, which start from their top under it. (With room to spare, the lineups folded away, it can't be:
  // there it is.)
  const [weekRow, setWeekRow] = useState<HTMLDivElement | null>(null);
  const loaded = !!carousel;
  useLayoutEffect(() => {
    column?.scrollTo({ top: weekRow?.offsetHeight ?? 0 });
  }, [week, column, weekRow, loaded]);
  // A matchup's lineups folded away (the list a good deal shorter all at once): back to its top, the week in sight
  // over every matchup.
  useEffect(() => {
    const content = column?.firstElementChild;
    if (!column || !content) return;
    let was = content.getBoundingClientRect().height;
    const watch = new ResizeObserver(() => {
      const now = content.getBoundingClientRect().height;
      if (now < was - 120) column.scrollTo({ top: 0, behavior: "smooth" });
      was = now;
    });
    watch.observe(content);
    return () => watch.disconnect();
  }, [column]);
  const games = carousel?.games ?? [];
  const pad = { paddingTop: `calc(${UNDER_SWITCHER})` };
  return (
    <>
      <div
        ref={setColumn}
        data-scroll-list
        className="h-full touch-none overflow-y-auto overscroll-none px-2 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={pad}
      >
        <div>
          {brief ? null : <WallWeek box={setWeekRow} />}
          {!carousel
            ? loadingLineups
            : games.length === 0
              ? noMatchups
              : brief
                ? providers(
                    <div ref={setBriefList}>
                      <BriefMatchups games={games} myRosterId={myRosterId} standings={standings} owners={owners} allTime={allTime} />
                    </div>
                  )
                : providers(
                  <MatchupStack
                    // Fresh for each week, so it opens on your matchup.
                    key={week ?? 0}
                    leagueId={leagueId}
                    games={games}
                    myRosterId={myRosterId}
                    standings={standings}
                    owners={owners}
                    allTime={allTime}
                    outlined
                    // An open matchup fills the pane under the header, down to just over the horizon — scrolling to the rest of
                    // its lineup, if there's more.
                    fitHeight={`calc(var(--room-h, 100svh) * ${share} - (${UNDER_SWITCHER}) - ${OVER_HORIZON})`}
                  />
                )}
        </div>
      </div>
      <ScrollThumb source={column} />
      {reflections ? createPortal(<FloorReflection source={column} className="px-2 pb-2" style={pad} />, reflections) : null}
    </>
  );
}

/**
 * On a phone, the week shown, picked on the back wall over the matchups — the header, with the league's name in its
 * middle, has no room for it — as the header's week is (see NavBar). Scrolled up out of sight under the header at first
 * (see LeaguePane): there once scrolled back to, or once the lineups are folded away.
 */
function WallWeek({ box }: { box: (el: HTMLDivElement | null) => void }) {
  const pickable = useHeaderWeek();
  const phase = useNFLState();
  const member = useProMember();
  if (!pickable || !phase.loaded) return null;
  return (
    <div ref={box} className="flex justify-center pb-3">
      <WeekPicker
        {...pickable}
        neon={member}
        // The NFL's own label ("Playoffs · Week 15") for the week it's in; else just the week.
        label={pickable.week === phase.week && pickable.week > 0 && phase.label ? phase.label : weekLabel(pickable.week)}
      />
    </div>
  );
}

/**
 * From laptop width up: three columns with no backgrounds of their own, on the back wall down to the horizon and
 * reflected in the floor — each scrolling on its own, up behind the see-through header.
 */
/** The League Room's views from tablet width up, after its lineups, in the order they're stepped through (the bench's
 * its own button, beside the lineups). */
const DESK_VIEWS: FloorAction[] = ["graph", "writeups", "payouts", "history"];
const DESK_VIEW_LABELS = ["Lineups", "Momentum", "Recap", "Payouts", "History"];

/** Each view's icon (the lineups' the League's own, see TabBar), for the app's navigation to show them by. */
const VIEW_ICON: Record<FloorAction | "lineups", PageView["icon"]> = {
  lineups: LeagueRoomIcon,
  bench: BenchIcon,
  writeups: DocumentIcon,
  graph: ScoreGraphIcon,
  payouts: PayoutIcon,
  history: HistoryIcon,
};
/** The League Room's views on a phone, in the order they're swiped through: the lineups, then each of its buttons'. */
const PHONE_PAGE_VIEWS: PageView[] = [
  { id: "lineups", label: "Lineups", icon: VIEW_ICON.lineups },
  ...FLOOR_ACTIONS.map((a) => ({ id: a.id, label: a.label, icon: VIEW_ICON[a.id] })),
];
/** From tablet width up: the lineups, then each of DESK_VIEWS. */
const DESK_PAGE_VIEWS: PageView[] = [
  { id: "lineups", label: DESK_VIEW_LABELS[0], icon: VIEW_ICON.lineups },
  ...DESK_VIEWS.map((id, i) => ({ id, label: DESK_VIEW_LABELS[i + 1], icon: VIEW_ICON[id] })),
];

function DesktopRoom({ rooms, leagues, index, week, currentWeek, userId, onPick, room, floorAway, onFloorAway, onShare, share = HORIZON_SHARE }: RoomProps) {
  // The bench in the right-hand column beside the lineups whenever none of the room's other views is up (there's no
  // button for it: it's simply there, see DESK_VIEWS).
  const { action: openView, pick, close } = useFloorAction("bench");
  const action: FloorAction = openView ?? "bench";
  // The write-ups up: the write-up the whole middle column, from under the header to the screen's bottom; and its
  // contents in the right-hand column under the room's buttons.
  const writeups = action === "writeups";
  // Where the header ends (and a gap under it): the write-up's top.
  const [underHeader, setUnderHeader] = useState(0);
  useEffect(() => {
    const read = () => {
      const css = getComputedStyle(document.documentElement);
      setUnderHeader((parseFloat(css.getPropertyValue("--header-h")) || 0) + 0.625 * (parseFloat(css.fontSize) || 16));
    };
    read();
    window.addEventListener("resize", read);
    const late = window.setTimeout(read, 500);
    return () => {
      window.removeEventListener("resize", read);
      window.clearTimeout(late);
    };
  }, []);
  // A player's card up on the floor (see cardStage): the floor's buttons make way.
  const [cardUp, setCardUp] = useState(false);
  const [middle, setMiddle] = useState<HTMLDivElement | null>(null);
  const [middleBox, setMiddleBox] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    if (!middle) return;
    const measure = () => {
      const r = middle.getBoundingClientRect();
      setMiddleBox((was) => (was && was.left === r.left && was.width === r.width ? was : { left: r.left, width: r.width }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(middle);
    return () => observer.disconnect();
  }, [middle]);
  const [contentsSlot, setContentsSlot] = useState<HTMLDivElement | null>(null);
  const [historyList, setHistoryList] = useState<HTMLDivElement | null>(null);
  // The right-hand column, and where its row of buttons ends on the screen: the bench's and the score graph's stages
  // go under them, in that column, and on the floor in front of it.
  const [side, setSide] = useState<HTMLDivElement | null>(null);
  const [slider, setSlider] = useState<HTMLDivElement | null>(null);
  const [sideBox, setSideBox] = useState<{ left: number; width: number; under: number } | null>(null);
  useEffect(() => {
    if (!side || !slider) return;
    const measure = () => {
      const r = side.getBoundingClientRect();
      const under = slider.getBoundingClientRect().bottom;
      setSideBox((was) => (was && was.left === r.left && was.width === r.width && was.under === under ? was : { left: r.left, width: r.width, under }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(side);
    observer.observe(slider);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [side, slider]);
  // The lineups step aside only while the payouts have the floor, or a player's card's up (a stage of his own, see
  // PlayerStage) — the room's stages are in the right-hand column.
  // Whose card is up, if anyone's: another league picked while it is, it's carried on into that league — opened there
  // as if from its lineups, once they're in (see CarriedCard).
  const [cardPlayer, setCardPlayer] = useState<ResolvedPlayer | null>(null);
  const [carry, setCarry] = useState<{ player: ResolvedPlayer; leagueId: string } | null>(null);
  // (The lineups kept out of sight while a carried card's on its way, so they don't flash up between the two.)
  const carryPending = carry !== null;
  // (The score graph has the middle column too: the lineups step aside for it.)
  const fullStage = action === "payouts" || action === "graph" || floorAway || cardUp || carryPending;
  // While the payouts have the floor, as it swings up and back down: how far down the back wall shows (see
  // PayoutStage) — the columns standing down to it, the lineups' under it hidden behind the floor — and how far the
  // lineups have given way to what the payouts put in the middle of the wall. Set on the columns as it moves, every
  // frame, rather than drawn anew each time.
  const [wallBox, setWallBox] = useState<HTMLDivElement | null>(null);
  const onPayoutWall = useCallback(
    (wall: { foot: number; fade: number } | null) => {
      if (!wallBox) return;
      if (wall) {
        wallBox.style.setProperty("--payout-foot", `${wall.foot - 8}px`);
        wallBox.style.setProperty("--payout-fade", String(wall.fade));
      } else {
        wallBox.style.removeProperty("--payout-foot");
        wallBox.style.removeProperty("--payout-fade");
      }
    },
    [wallBox]
  );
  const columnsHeight = `var(--payout-foot, calc(var(--room-h, 100vh) * ${share} - ${OVER_HORIZON}))`;
  // The room's horizon where it's always been with the lineups up: just high enough over the columns' foot for the
  // floor to show a row of the floor's buttons (see floorButtonRow) — the floor as it was, with them up in the right-hand
  // column now. Up where the home page's is only while the payouts have the floor, or a player's card's up.
  const lineupShare = room && middleBox ? floorButtonRow(room.width, room.height, room.height - FOOT_PX, middleBox.width).share : HORIZON_SHARE;
  // A player's card keeps the horizon where it is: his charts on the wall, who he is on the floor in front. So do the
  // payouts: they swing the floor up from it, and back down to it (see PayoutStage's `from`).
  useShareFor(onShare, lineupShare, false);
  // The columns' contents drawn bigger as the middle one's wider than its lineups are made for — all three by as much,
  // so their text is the same size side to side (inside what each list moves, so its scrolling, and its reflection's
  // copy, go on as they were).
  const middleZoom = middleBox ? roomTextZoom(middleBox.width) : 1;
  // The bench's and the score graph's stages in the right-hand column: under its buttons down to the horizon, and on the
  // floor in front of it.
  const columnPlaces: StagePlaces | null =
    room && sideBox
      ? {
          wall: { top: sideBox.under + PANEL_GAP_PX, height: Math.max(0, room.height * lineupShare - 2 * PANEL_GAP_PX - sideBox.under), left: sideBox.left, width: sideBox.width },
          floor: { top: room.height * lineupShare + PANEL_GAP_PX, bottom: room.height - 12, left: sideBox.left, width: sideBox.width },
          room,
          // Its text as big as the columns' (see middleZoom); reflected in the floor as they are.
          zoom: middleZoom,
          reflect: true,
        }
      : null;
  // The score graph: the whole middle column of the back wall, from under the header to the horizon, where the
  // lineups were — its key (the teams, their totals and its plays) in the right-hand column, under its buttons.
  const graphPlaces: StagePlaces | null =
    columnPlaces && middleBox && room
      ? {
          ...columnPlaces,
          wall: { top: underHeader, height: Math.max(0, room.height * lineupShare - PANEL_GAP_PX - underHeader), left: middleBox.left, width: middleBox.width },
          floor: { ...columnPlaces.floor, left: middleBox.left, width: middleBox.width },
          legend: columnPlaces.wall,
        }
      : null;
  // The race down the floor (see FloorRace): the whole width of the floor's front — short of the score graph's stage
  // on the floor in front of the right-hand column while that's up.
  const raceBox = room
    ? {
        top: room.height * lineupShare + PANEL_GAP_PX,
        height: Math.max(0, room.height - 12 - room.height * lineupShare - PANEL_GAP_PX),
        left: PANEL_GAP_PX,
        width: (action === "graph" && sideBox ? sideBox.left - PANEL_GAP_PX : room.width - PANEL_GAP_PX) - PANEL_GAP_PX,
      }
    : null;
  const { leagueId, standings, owners, myRosterId, carousel, allTime, providers, projected } = useLeagueRoom(rooms[index], week, userId);
  // The matchup whose lineups are in the middle: yours, until another's picked — in that league, that week.
  const [picked, setPicked] = useState<{ leagueId: string; week: number | null; id: number } | null>(null);
  // Every team's score this week as a race down the floor, each marked by its logo — tapped, its matchup's lineups shown.
  const leagueTeams = useLeagueTeams(leagueId);
  const race = useMemo(() => {
    const made = teamRace(carousel?.leagueId === leagueId ? carousel.games : [], leagueTeams, myRosterId, projected);
    return { ...made, runners: made.runners.map((r) => ({ ...r, label: `${r.label} — show its matchup` })) };
  }, [carousel, leagueId, leagueTeams, myRosterId, projected]);
  const games = carousel?.games ?? [];
  const chosen = picked && picked.leagueId === leagueId && picked.week === week ? games.find((g) => g.matchupId === picked.id) : undefined;
  const shownGame = chosen ?? games.find((g) => g.teams.some((t) => t.rosterId === myRosterId)) ?? games[0];
  // Another league picked: its matchups under the dropdown, any player's card carried on to it.
  const openLeague = (id: string) => {
    if (id === leagueId) return;
    setCarry(cardUp && cardPlayer ? { player: cardPlayer, leagueId: id } : null);
    onPick(id);
  };
  // Any player's card put away first, when the view's changed (see CareerStage's closeAt).
  const [closeCardAt, setCloseCardAt] = useState(0);
  // The room's views, picked under the League in the header or stepped through by a swipe (see FloorPager):
  // the lineups (the bench up beside them, or not), then each of DESK_VIEWS, round again.
  const view = action && action !== "bench" ? 1 + DESK_VIEWS.indexOf(action) : 0;
  const toView = (next: number) => {
    if (cardUp) setCloseCardAt((n) => n + 1);
    if (next === 0) close();
    else pick(DESK_VIEWS[next - 1]);
  };
  // Its views, for the header to name under the League's title (see NavBar).
  usePublishPageViews("/league", DESK_PAGE_VIEWS, DESK_PAGE_VIEWS[view].id, (id) => toView(Math.max(0, DESK_PAGE_VIEWS.findIndex((v) => v.id === id))));
  const matchups = () =>
    shownGame
      ? providers(
          <MatchupList
            games={games}
            myRosterId={myRosterId}
            standings={standings}
            pickedId={shownGame.matchupId}
            onPick={(id) => setPicked({ leagueId, week, id })}
            // Under each team, its PF and PA ranks and its projected total.
            details
            small
          />
        )
      : null;
  // What a button opens under them in the column itself (the bench's and the score graph's are stages over it, see
  // RoomStagePanel; the payouts', the floor, see PayoutStage).
  const underButtons =
    action === "writeups" ? (
      // The write-up's contents (see WriteupsPanel).
      <div ref={setContentsSlot} />
    ) : action === "history" ? (
      // The history's seasons to pick from (its stats in the middle column, see LeagueHistory).
      <div ref={setHistoryList} />
    ) : null;

  // The columns, each scrolling on its own.
  const [leagueColumn, setLeagueColumn] = useState<HTMLDivElement | null>(null);
  const [lineupColumn, setLineupColumn] = useState<HTMLDivElement | null>(null);
  const [matchupColumn, setMatchupColumn] = useState<HTMLDivElement | null>(null);
  // Each scrolled as an iPhone scrolls, by the page, so its reflection moves with it exactly (see useListScroll).
  useListScroll(leagueColumn);
  useListScroll(lineupColumn);
  useListScroll(matchupColumn);
  // Another league's (or week's) lineups start from their top.
  useEffect(() => {
    lineupColumn?.scrollTo({ top: 0 });
    matchupColumn?.scrollTo({ top: 0 });
  }, [leagueId, week, lineupColumn, matchupColumn]);

  const column = "absolute inset-x-0 bottom-0 top-0 touch-none overflow-y-auto overscroll-none pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
  const columnPad = { paddingTop: `calc(${UNDER_HEADER})` };
  // A player's card comes up out of the floor in front, between the columns (where the floor's panels do).
  // A player's card: under the horizon where it is, not raised for it.
  const cardPlaces: StagePlaces | null =
    room && middleBox
      ? {
          wall: {
            top: `calc(${UNDER_HEADER})`,
            height: `calc(${room.height * lineupShare - PANEL_GAP_PX}px - (${UNDER_HEADER}))`,
            left: middleBox.left,
            width: middleBox.width,
          },
          floor: { top: room.height * lineupShare + PANEL_GAP_PX, bottom: room.height - 12, left: middleBox.left, width: middleBox.width },
          room,
          share: lineupShare,
        }
      : null;
  const cardStage = room
    ? {
        top: room.height * lineupShare + PANEL_GAP_PX,
        bottom: room.height - 12,
        left: middleBox?.left,
        width: middleBox?.width,
        room,
        onShow: setCardUp,
        places: cardPlaces ?? undefined,
        back: true,
        closeAt: closeCardAt,
        onCard: setCardPlayer,
      }
    : null;
  return (
    <CareerStageContext.Provider value={cardStage}>
      {/* On the back wall, down to just over the horizon wherever it is — each column scrolling to what's below. */}
      <div ref={setWallBox} className={`fixed inset-x-0 top-0 flex gap-4 px-4 ${floorAway ? "" : "transition-[height] duration-700 ease-out"}`} style={{ height: columnsHeight }}>
        {/* The league's matchups (the league itself picked in the header, see HeaderLeagueSwitcher). With the payouts up,
            standing on down to where the wall meets their board. */}
        <div className="relative min-w-0" style={{ flex: `${SIDE_SHARE} 1 0%` }}>
          <div ref={setLeagueColumn} data-scroll-list className={column} style={columnPad}>
            <div>
            <div style={{ zoom: middleZoom }}>
            {/* Its matchups, picking the one whose lineups are in the middle, each team's PF and PA ranks and projected
                total under it. */}
            <div className="flex flex-col gap-2">{matchups()}</div>
            </div>
            </div>
          </div>
          <ScrollThumb source={leagueColumn} />
        </div>

        {/* The picked matchup's lineups, slot by slot — down to the horizon, the floor in front of it left for its
            buttons. Nothing, with the write-ups up over it. */}
        <div
          ref={setMiddle}
          className={`relative min-w-0 self-start ${floorAway ? "pointer-events-none" : `transition-opacity duration-300 ${fullStage ? "pointer-events-none opacity-0" : ""}`}`}
          inert={fullStage}
          style={{
            flex: `${MIDDLE_SHARE} 1 0%`,
            height: `calc(var(--room-h, 100vh) * ${lineupShare})`,
            // While the payouts have the floor: behind it under its horizon, giving way to theirs once it's looked down.
            ...(floorAway ? { clipPath: "inset(0 0 calc(100% - var(--payout-foot, 100%)) 0)", opacity: "calc(1 - var(--payout-fade, 0))" } : {}),
          }}
        >
          <div ref={setLineupColumn} data-scroll-list className={`${column} !pb-0`} style={columnPad}>
            <div>
            <div style={{ zoom: middleZoom }}>
              {writeups
                ? null
                : action === "history"
                  ? // The league's history in the lineups' place, its seasons to pick from in the right-hand column.
                    <LeagueHistory leagueId={leagueId} listSlot={historyList} seeThrough />
                  : !carousel
                  ? loadingLineups
                  : !shownGame
                    ? noMatchups
                    : providers(
                      <MatchupSlide
                        leagueId={leagueId}
                        game={shownGame}
                        myRosterId={myRosterId}
                        standings={standings}
                        owners={owners}
                        allTime={allTime}
                        outlined
                        // Down to just over the horizon, its starters spread to fill it — scrolling to the rest, if there's more.
                        // (In its own px, drawn bigger by its zoom.)
                        fitHeight={`calc((var(--room-h, 100vh) * ${lineupShare} - (${UNDER_HEADER}) - ${OVER_HORIZON}) / ${middleZoom})`}
                      />
                    )}
              {/* A card carried on from the league picked before, opened as if from these lineups — in a place of its own,
                  there once the league's in whether or not it has matchups this week. */}
              {carousel?.leagueId === leagueId
                ? providers(carry && carry.leagueId === leagueId ? <CarriedCard player={carry.player} ranksOf={carousel.ranksOf} onOpened={() => setCarry(null)} /> : null)
                : null}
            </div>
            </div>
          </div>
          <ScrollThumb source={lineupColumn} />
        </div>

        {/* The right-hand column: the bench beside the lineups (a stage over it, see RoomStagePanel), or what another
            of the room's views puts here — with the write-ups up, the write-up's contents; with the history, the
            league's. With the payouts up, standing on as the leagues do. */}
        <div ref={setSide} className="relative min-w-0" style={{ flex: `${SIDE_SHARE} 1 0%` }}>
          <div ref={setMatchupColumn} data-scroll-list className={column} style={columnPad}>
            <div>
            {/* (No buttons: the bench is there beside the lineups, the room's other views picked in the header or swiped
                to. Where they'd end, the column's top, is still what the stages there go under.) */}
            <div ref={setSlider} />
            {underButtons ? <div style={{ zoom: middleZoom }}>{underButtons}</div> : null}
            </div>
          </div>
          <ScrollThumb source={matchupColumn} />
        </div>
      </div>
      {/* Each column's reflection: what's at its foot, in the floor. */}
      {/* The side columns' too, but not while the payouts' cubes have the floor. */}
      <div className={`transition-opacity duration-300 ${floorAway || action === "payouts" ? "opacity-0" : ""}`}>
        <FloorReflection source={leagueColumn} className="pb-2" style={columnPad} />
        <FloorReflection source={matchupColumn} className="pb-2" style={columnPad} />
      </div>
      {fullStage ? null : <FloorReflection source={lineupColumn} style={columnPad} />}
      {/* The floor's buttons at the front of the room between the columns, and the panel one brings up there. */}
      {room ? (
        <>
          {/* Your leagues in the header's middle: the one shown named there, swiped or picked from (see
              HeaderLeagueSwitcher) — the week over by your record. */}
          <HeaderLeagueSwitcher leagues={leagues} selectedId={leagueId} onSelect={openLeague} center />
          {/* The room's views: an arrow at each edge of the floor, halfway down it — or a swipe (a mouse dragged
              sideways, a trackpad's two fingers). */}
          <FloorPager pages={DESK_VIEW_LABELS.length} page={view} onPage={toView} hidden={cardUp} floorBottom={room.height} trackpad />
          {/* The write-ups: the whole middle column on the back wall, from under the header down to the horizon. */}
          {middleBox ? (
            <WriteupsPanel
              open={writeups}
              leagueId={leagueId}
              currentWeek={currentWeek}
              top={underHeader}
              bottom={room.height * share - PANEL_GAP_PX}
              left={middleBox.left}
              width={middleBox.width}
              onClose={close}
              back
              contentsSlot={contentsSlot}
              floor={{ width: room.width, height: room.height, share, bottom: room.height - 12 }}
            />
          ) : null}
          {columnPlaces ? (
            <>
              {/* (Nothing of the bench's players on the floor: it'd lie behind the lineups.) */}
              <RoomStagePanel kind="bench" open={action === "bench"} places={columnPlaces} onClose={close} back floorless league={rooms[index]} week={week} userId={userId} />
              <RoomStagePanel
                kind="graph"
                open={action === "graph"}
                places={graphPlaces ?? columnPlaces}
                onClose={close}
                back
                league={rooms[index]}
                week={week}
                userId={userId}
                matchupId={shownGame?.matchupId}
              />
            </>
          ) : null}
          {/* Every team's score as a race down the floor in front of the lineups (see teamRace) — the lineups' alone (the
              bench up beside them): each other view has the floor to itself; and out of the way of a player's card. */}
          {middleBox && raceBox && !fullStage && action === "bench" && race.runners.length > 0 ? (
            <div data-floor-ui className="fixed z-[4] animate-[fade-in_0.3s_ease-out]" style={raceBox}>
              <FloorRace
                runners={race.runners}
                label="Every team's score this week"
                room={room}
                share={lineupShare}
                box={raceBox}
                onPick={(i) => setPicked({ leagueId, week, id: race.matchupOf[i] })}
              />
            </div>
          ) : null}
          {middleBox ? (
            <PayoutStage
              open={action === "payouts"}
              leagueId={leagueId}
              currentWeek={currentWeek}
              room={room}
              title={{ top: `calc(${UNDER_HEADER})`, left: middleBox.left, width: middleBox.width }}
              floor={{ bottom: room.height - 12, left: 16, width: room.width - 32 }}
              back
              // On the room's floor as it lies on every other view; the rules in the right-hand column.
              flat
              side={sideBox ? { left: sideBox.left, width: sideBox.width } : undefined}
              onClose={close}
              onAway={onFloorAway}
              onWall={onPayoutWall}
              from={lineupShare}
            />
          ) : null}
        </>
      ) : null}
    </CareerStageContext.Provider>
  );
}

/** A matchup's two sides as its score graph draws them: each starter's points so far and projection. */
function graphSides(game: ResolvedMatchupGame, myRosterId: number | null, projectionStats: Record<string, Record<string, number>> | null, scoring: Record<string, number> | undefined) {
  const first = game.teams.find((t) => t.rosterId === myRosterId) ?? game.teams[0];
  const second = game.teams.find((t) => t.rosterId !== first.rosterId) ?? null;
  const side = (t: (typeof game.teams)[number]): MatchupSide => ({
    name: t.teamName,
    points: t.points,
    starters: t.slots.flatMap((slot) => {
      const p = slot.player;
      if (!p) return [];
      const projection = projectionStats?.[p.playerId];
      const projected = projection ? weighProjection(projection, scoring) : undefined;
      return [{ playerId: p.playerId, name: p.name, position: p.position, team: p.team, points: slot.livePoints, projected: typeof projected === "number" ? Math.round(projected * 100) / 100 : null }];
    }),
  });
  return { mine: side(first), theirs: second ? side(second) : null };
}

/**
 * The league's history on a phone (see LeagueHistory), in the lineups' place on the back wall — from under the
 * league's name down to `bottom`, just over the horizon — scrolled through, a × to put it away.
 */
function PhoneHistory({ open, leagueId, bottom, onClose }: { open: boolean; leagueId: string; bottom: number; onClose: () => void }) {
  const { up, drawn } = useStageShown(open);
  const [list, setList] = useState<HTMLDivElement | null>(null);
  // Scrolled as an iPhone scrolls (see useListScroll).
  useListScroll(list);
  if (!drawn) return null;
  return (
    <div
      data-floor-ui
      className={`fixed inset-x-2 z-[7] flex flex-col transition-opacity ease-out ${up ? "opacity-100" : "pointer-events-none opacity-0"}`}
      style={{ top: `calc(${UNDER_SWITCHER})`, height: `calc(${bottom}px - (${UNDER_SWITCHER}))`, transitionDuration: `${STAGE_MS}ms` }}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
        <h2 className="text-xs font-bold uppercase tracking-wide text-ink-primary">League history</h2>
        <CloseButton onClose={onClose} label="Close the league's history" />
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={setList} data-scroll-list className="h-full touch-none overflow-y-auto overscroll-none pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div>
            <LeagueHistory leagueId={leagueId} seeThrough />
          </div>
        </div>
        <ScrollThumb source={list} />
      </div>
      {/* Reflected in the floor at its foot, as everything standing over the horizon is. */}
      <FloorReflection source={list} className="pb-6" />
    </div>
  );
}

/**
 * The bench's or the score graph's stage (see RoomBench, RoomGraph), for the league picked and the week shown — in
 * once it's opened, out once it's closed. The score graph's is your matchup's (from laptop width up, the one whose
 * lineups are shown, `matchupId`).
 */
function RoomStagePanel(props: StageProps & { open: boolean }) {
  const { up, drawn } = useStageShown(props.open);
  if (!drawn) return null;
  return <RoomStageContent {...props} up={up} />;
}

interface StageProps {
  kind: "bench" | "graph";
  places: StagePlaces;
  /** The bench's players just on the wall, nothing of them on the floor (see PlayerStage). */
  floorless?: boolean;
  /** The bench's list out of sight (a card opened from it is up), still there to come back to. */
  hidden?: boolean;
  onClose: () => void;
  back?: boolean;
  league: RoomLeagueData;
  week: number | null;
  userId: string | null | undefined;
  matchupId?: number;
}

function RoomStageContent({ kind, places, onClose, back, league, week, userId, matchupId, up, floorless, hidden }: StageProps & { up: boolean }) {
  const { myRosterId, carousel, providers, weekGames, projectionStats, scoring } = useLeagueRoom(league, week, userId);
  const games = carousel?.games ?? [];
  const game =
    (matchupId !== undefined ? games.find((g) => g.matchupId === matchupId) : undefined) ?? games.find((g) => g.teams.some((t) => t.rosterId === myRosterId)) ?? games[0];
  const note = (text: string) => (
    <div data-floor-ui className="fixed z-[7] text-sm text-ink-secondary" style={{ top: places.wall.top, left: places.wall.left, width: places.wall.width }}>
      <div className="flex items-center gap-2" style={wallZoom(places)}>
        <span className="min-w-0 flex-1">{text}</span>
        <CloseButton onClose={onClose} />
      </div>
    </div>
  );
  if (!carousel) return note("Loading lineups…");
  if (!game) return note("No matchups this week.");
  if (kind === "graph") {
    const { mine, theirs } = graphSides(game, myRosterId, projectionStats, scoring);
    return <RoomGraph key={`${week}-${game.matchupId}`} places={places} up={up} mine={mine} theirs={theirs} weekGames={weekGames} scoring={scoring} />;
  }
  const mine = game.teams.find((t) => t.rosterId === myRosterId);
  if (!mine) return note("You've no team in this league.");
  return providers(
    <BenchStage
      places={places}
      up={up}
      onClose={onClose}
      back={back}
      bench={mine.bench}
      starters={mine.slots}
      season={Number(league.official.league.season) || new Date().getFullYear()}
      scoring={scoring}
      floorless={floorless}
      hidden={hidden}
    />
  );
}

/** The bench's stage, inside the lineups' providers (for each player's note). */
function BenchStage(props: Omit<React.ComponentProps<typeof RoomBench>, "noteOf">) {
  const noteOf = useLineNoteOf();
  return <RoomBench {...props} noteOf={noteOf} />;
}

export default function LeagueRoomPage() {
  return (
    <Suspense fallback={<Card className="p-12 text-center text-sm text-ink-secondary">Loading…</Card>}>
      <LeagueRoomContent />
    </Suspense>
  );
}
