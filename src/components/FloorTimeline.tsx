"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FLOOR_TILT, floorPoint, floorScale, GRID_PX, HORIZON_SHARE } from "@/lib/grid-room";
import { kickoffBlockLabel } from "@/lib/game-map";
import { nflLogoUrl } from "@/lib/nfl-logos";
import { getWeekGames, type NFLGame } from "@/lib/nfl-schedule";
import type { FloorCameraStore } from "@/lib/floor-camera";
import type { FloorTiltStore } from "@/lib/floor-tilt";
import { useFloorCamera } from "./FloorGrid";

// The week's games along the floor's second row of grid squares from the back, a game to a square in kickoff order: the window being
// played now (or the next to kick off) from the square in the floor's middle column on, those before it off to the
// left, those after it to the right — so as each window's games finish, the row moves along to the next. The weeks
// before it (the games already played) and the week after it carry the row on either way, so every square of it
// that shows has a game in it, behind whatever stands on the floor too. In each
// square the game's two teams' logos stand up off the floor, away "vs" home, narrower than the square, so one square's
// game doesn't run into the next's. The squares under each window's games are lit, every other window, to tell the
// windows apart: the one being played (or next up) lit, the ones either side of it not, and so on.

/** How much of a square's width a team's logo is, at most (px), and how faint a finished game is. */
const LOGO_SHARE = 0.27;
const LOGO_MOST_PX = 22;
const DONE_OPACITY = 0.45;
/** How strongly a lit square's lit: the ink at this much. */
const LIT_SHARE = 15;

const still = () => () => {};

/** How many weeks before the week shown, and after it, carry the row on either side. */
const WEEKS_BEFORE = 2;
const WEEKS_AFTER = 1;
/** The regular season's weeks. */
const LAST_WEEK = 18;

/** The week's games (`games`, as they stand now: week `week` of `season`) along the floor's second row from the back (see above),
 * the weeks either side of it carrying the row on — moved with the floor (`camera`), and laid back as far as it is
 * (`tilt`). */
export function FloorTimeline({
  games: thisWeek,
  season,
  week,
  share = HORIZON_SHARE,
  camera: store,
  tilt: tiltStore,
}: {
  games: NFLGame[];
  season: string | null;
  week: number | null;
  share?: number;
  camera?: FloorCameraStore;
  tilt?: FloorTiltStore;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const camera = useFloorCamera(store).camera;
  const tilt = useSyncExternalStore(tiltStore?.subscribe ?? still, tiltStore?.get ?? (() => FLOOR_TILT), () => FLOOR_TILT);
  const [view, setView] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setView({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The weeks either side of this one, fetched once a week shown (they don't change as this week's games are played).
  const [around, setAround] = useState<NFLGame[]>([]);
  useEffect(() => {
    if (!season || week == null) return;
    let cancelled = false;
    const weeks = [];
    for (let w = week - WEEKS_BEFORE; w <= week + WEEKS_AFTER; w++) if (w !== week && w >= 1 && w <= LAST_WEEK) weeks.push(w);
    Promise.all(weeks.map((w) => getWeekGames(season, w))).then((lists) => {
      if (!cancelled) setAround(lists.flat());
    });
    return () => {
      cancelled = true;
    };
  }, [season, week]);
  const games = useMemo(() => {
    const ids = new Set(thisWeek.map((g) => g.id));
    return [...around.filter((g) => !ids.has(g.id)), ...thisWeek];
  }, [around, thisWeek]);

  // The games in kickoff order, each with its window's place among the windows; and the window being played (the
  // first of this week's with a game not over), or with them all over, this week's last.
  const order = useMemo(() => {
    const sorted = [...games].sort((a, b) => (Date.parse(a.kickoff) || 0) - (Date.parse(b.kickoff) || 0) || a.id.localeCompare(b.id));
    const blocks: string[] = [];
    const rows = sorted.map((game) => {
      const label = kickoffBlockLabel(game);
      if (blocks[blocks.length - 1] !== label) blocks.push(label);
      return { game, block: blocks.length - 1 };
    });
    const mine = new Set(thisWeek.map((g) => g.id));
    const live = rows.find((r) => mine.has(r.game.id) && r.game.state !== "post");
    const current = live ? live.block : (rows.filter((r) => mine.has(r.game.id)).at(-1)?.block ?? rows[rows.length - 1]?.block ?? 0);
    const first = rows.findIndex((r) => r.block === current);
    return { rows, current, first: Math.max(0, first) };
  }, [games, thisWeek]);

  const placed = view
    ? (() => {
        const { width, height } = view;
        const step = GRID_PX * camera.zoom;
        // The second row from the back: the floor's first line across behind the screen's front (the horizon, at
        // home), and one square toward you from there, to the next.
        const back = Math.ceil(-camera.d / step - 1e-9) * step + camera.d + step;
        const front = back + step;
        const middle = (back + front) / 2;
        const at = (across: number, d: number) => floorPoint(across, d, width, height, share, tilt);
        return order.rows.map(({ game, block }, i) => {
          const across = (i - order.first) * step + camera.x;
          const corners = [at(across - step / 2, back), at(across + step / 2, back), at(across + step / 2, front), at(across - step / 2, front)];
          const [x, y] = at(across, middle);
          const wide = step * floorScale(middle, tilt);
          return {
            game,
            lit: (block - order.current) % 2 === 0,
            corners,
            x,
            y,
            logo: Math.min(LOGO_MOST_PX, wide * LOGO_SHARE),
            shown: x + wide > 0 && x - wide < width,
          };
        });
      })()
    : [];

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0" aria-hidden>
      {view ? (
        <svg className="absolute inset-0 h-full w-full">
          {placed
            .filter((p) => p.lit && p.shown)
            .map((p) => (
              <polygon
                key={p.game.id}
                points={p.corners.map(([cx, cy]) => `${cx.toFixed(1)},${cy.toFixed(1)}`).join(" ")}
                fill={`color-mix(in srgb, var(--ink-primary) ${LIT_SHARE}%, transparent)`}
              />
            ))}
        </svg>
      ) : null}
      {placed
        .filter((p) => p.shown)
        .map((p) => (
          // Standing up off the square's middle: away "vs" home, sliding along with the row as the windows go by.
          <div
            key={p.game.id}
            className="absolute left-0 top-0 flex items-end gap-[0.2em] transition-transform duration-700 ease-out motion-reduce:transition-none"
            style={{
              transform: `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`,
              opacity: p.game.state === "post" ? DONE_OPACITY : 1,
              fontSize: Math.max(5, p.logo * 0.42),
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG on a static export */}
            <img src={nflLogoUrl(p.game.awayTeam)} alt="" className="block object-contain" style={{ width: p.logo, height: p.logo }} />
            <span className="pb-[0.15em] font-extrabold uppercase leading-none text-ink-secondary">vs</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG on a static export */}
            <img src={nflLogoUrl(p.game.homeTeam)} alt="" className="block object-contain" style={{ width: p.logo, height: p.logo }} />
          </div>
        ))}
    </div>
  );
}
