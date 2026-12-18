"use client";

import { CfpTeam, SlotView } from "@/lib/cfp-bracket";
import { floorDepth, floorPoint, floorPointUp, floorScale } from "@/lib/grid-room";

/** How far in from the floor's top and bottom, and the screen's sides, the bracket lies (px). */
const MARGIN_TOP = 6;
const MARGIN_BOTTOM = 8;
const MARGIN_X = 14;
/** The widest the bracket is at the floor's near edge, against the floor's height on the screen. */
const WIDEST = 3.2;
/** A team's logo, standing: how tall against the space between two teams across; the champion's, against the rest. */
const LOGO = 0.78;
const CHAMPION = 1.6;
/** How much of the floor between one round and the round behind it a logo may stand up over, on the screen. */
const ROOM_BEHIND = 0.92;
/** Between one quarterfinal's three teams and the next's, in teams. */
const GROUP_GAP = 0.7;

/** A team's place in the bracket: across (in teams, from the left) and which round it stands in (0 the first round). */
interface Spot {
  across: number;
  round: number;
  team: CfpTeam | null;
  /** It's the team actually there, not only your pick. */
  actual: boolean;
}

const sideOf = (view: SlotView | undefined, i: number) => {
  const side = view?.sides[i];
  return { team: side?.actual ?? side?.picked ?? null, actual: !!side?.actual };
};

/**
 * Every team's place, and the lines between them, the bracket turned to run back across the floor: the first round
 * nearest, each quarterfinal's top seed waiting a row back, then the semifinals, the championship, and its winner at
 * the back. Across, in teams; back, in rounds.
 */
function layOut(slots: Map<string, SlotView>) {
  const spots: Spot[] = [];
  const lines: [number, number, number, number][] = [];
  const put = (across: number, round: number, who: { team: CfpTeam | null; actual: boolean }) => spots.push({ across, round, ...who });
  // A game's two teams at `a` and `b` in `round`: lines back from each to halfway to the next round, across between
  // them, and on from the middle to where its winner stands. Its winner's place, across.
  const game = (a: number, b: number, round: number) => {
    const mid = round + 0.5;
    const won = (a + b) / 2;
    lines.push([a, round, a, mid], [b, round, b, mid], [a, mid, b, mid], [won, mid, won, round + 1]);
    return won;
  };
  const quarters: number[] = [];
  for (let i = 0; i < 4; i++) {
    const u = i * (3 + GROUP_GAP);
    const fr = slots.get(`FR${i + 1}`);
    const qf = slots.get(`QF${i + 1}`);
    put(u + 1, 0, sideOf(fr, 0));
    put(u + 2, 0, sideOf(fr, 1));
    const frWinner = game(u + 1, u + 2, 0);
    put(u, 1, sideOf(qf, 0));
    put(frWinner, 1, sideOf(qf, 1));
    quarters.push(game(u, frWinner, 1));
  }
  const semis: number[] = [];
  for (let i = 0; i < 2; i++) {
    const sf = slots.get(`SF${i + 1}`);
    put(quarters[2 * i], 2, sideOf(sf, 0));
    put(quarters[2 * i + 1], 2, sideOf(sf, 1));
    semis.push(game(quarters[2 * i], quarters[2 * i + 1], 2));
  }
  const f = slots.get("F");
  put(semis[0], 3, sideOf(f, 0));
  put(semis[1], 3, sideOf(f, 1));
  put(game(semis[0], semis[1], 3), 4, { team: f?.winner ?? f?.pick ?? null, actual: !!f?.winner });
  return { spots, lines, span: 4 * 3 + 3 * GROUP_GAP - 1 };
}

/**
 * The bracket you've made, laid along the floor: the first round nearest you, the championship at the back and its
 * winner behind it — nothing but the lines between the games and each team's logo standing up off the floor, square to
 * it, facing you. The teams actually there are solid; those only your picks put there, faded.
 */
export function BracketFloorMap({ room, slots }: { room: { width: number; height: number; share: number; bottom: number }; slots: Map<string, SlotView> }) {
  const { width, height, share, bottom } = room;
  const { spots, lines, span } = layOut(slots);
  const horizon = height * share;
  const near = floorDepth(bottom - MARGIN_BOTTOM, height, share);
  // Across: the teams as far apart as fits the screen at the floor's near edge, in the floor's px.
  const half = Math.min(width / 2 - MARGIN_X, (WIDEST * (bottom - horizon)) / 2) / floorScale(near);
  const step = (2 * half) / (span + 1);
  const acrossOf = (u: number) => -half + step * (u + 0.5);
  // Back: the five rows (the first round to the champion) from the near edge to as far back as leaves the champion's
  // logo standing clear under the horizon.
  const logo = LOGO * step;
  const champTop = (far: number) => floorPointUp(0, far, logo * CHAMPION, width, height, share)[1];
  let [lo, hi] = [0, near];
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (champTop(mid) < horizon + MARGIN_TOP) lo = mid;
    else hi = mid;
  }
  // Evenly down the screen, so the back rounds aren't crowded under the horizon.
  const [footY, farY] = [floorPoint(0, near, width, height, share)[1], floorPoint(0, hi, width, height, share)[1]];
  const depthOf = (r: number) => floorDepth(footY - (r / 4) * (footY - farY), height, share);
  const at = (u: number, r: number) => floorPoint(acrossOf(u), depthOf(r), width, height, share);

  // Stood up: its foot on the floor, as tall as a logo is — no taller than the floor to the round behind it shows.
  const stand = (s: Spot) => {
    const [across, d] = [acrossOf(s.across), depthOf(s.round)];
    const [x, foot] = floorPointUp(across, d, 0, width, height, share);
    const up = foot - floorPointUp(across, d, s.round === 4 ? logo * CHAMPION : logo, width, height, share)[1];
    const h = s.round === 4 ? up : Math.min(up, ROOM_BEHIND * (foot - floorPoint(across, depthOf(s.round + 1), width, height, share)[1]));
    return { x, foot, h };
  };

  return (
    <svg className="pointer-events-none fixed inset-0 z-10 h-full w-full" aria-hidden>
      {lines.map(([u1, r1, u2, r2], i) => {
        const [a, b] = [at(u1, r1), at(u2, r2)];
        return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--ink-muted)" strokeWidth={1} strokeLinecap="round" />;
      })}
      {/* From the back forward: the nearer in front. */}
      {[...spots]
        .sort((a, b) => b.round - a.round)
        .map((s, i) => {
          if (!s.team) return null;
          const { x, foot, h } = stand(s);
          const opacity = s.actual ? 1 : 0.5;
          return s.team.logo ? (
            <image key={i} href={s.team.logo} x={x - h / 2} y={foot - h} width={h} height={h} opacity={opacity} preserveAspectRatio="xMidYMax meet" />
          ) : (
            <text key={i} x={x} y={foot - 2} textAnchor="middle" fontSize={Math.max(7, h * 0.4)} fontWeight={800} fill="var(--ink-primary)" opacity={opacity}>
              {s.team.abbr || s.team.name}
            </text>
          );
        })}
    </svg>
  );
}
