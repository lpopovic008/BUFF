"use client";

import { ReactNode, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PlayerPathFloorContext } from "@/components/FloorPlayerPath";
import { useLeagueTrades } from "@/hooks/useLeagueTrades";
import { AnalyzedTrade, chartPieces, filterTrades, NEON_SIDE, playerRoute, TRADE_SORTS, TradeFilter, tradedPlayers, tradeGap, TradeAsset, TradeSide, TradeSort, tradeSideColors } from "@/lib/trades";
import { abbreviateFirstName } from "@/lib/format";
import { inkClass, inkColor, NEON_GRADIENT, NEON_STOPS, paintBg } from "@/lib/neon";
import { useProMember } from "@/lib/billing";
import { TradeViewer } from "@/components/TradeViewer";
import { useProAccess } from "@/lib/billing";
import { shownGrade, valueGrade } from "@/lib/player-values";
import { canvasFile, drawTradeGraphic } from "@/lib/trade-graphic";
import { getHomeView } from "@/lib/localStore";
import { CheckIcon, ImageIcon } from "@/components/ui/Icon";
import { FloatingList, FloatingOption, Select } from "@/components/ui/Dropdown";


const ADDED =
  "KTC's trade calculator's value adjustment: fewer, better pieces are worth more than the plain sum. Each piece counts for more the closer it is to the trade's best, the side ahead that way is ahead by a player worth the difference, and this evens the plain totals out to match. It's held at its value when traded, so the totals since show how lopsided the trade has become";

/** A value as the values page shows it: its whole grade (9,999 reads 99). */
/** A player's name as the chart has it, to save room: "L. Jackson" — a pick's label ("2027 1st") as it is. */
function shortName(asset: Pick<TradeAsset, "label" | "position">): string {
  return asset.position && !/^\d/.test(asset.label) ? abbreviateFirstName(asset.label) : asset.label;
}

/** A side's color for its names and values on the chart: its own — the neon (a Commish Pro member's) only for its lines. */
const textColor = (color: string) => (color === NEON_SIDE ? "var(--ink-primary)" : color);

/** A crown over the side ahead now: in the neon for a Commish Pro member, else the ink. */
function Crown({ neon }: { neon: boolean }) {
  const id = `crown-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 20 14" aria-hidden className={`h-3 w-[1.15rem] ${neon ? "" : "text-ink-primary"}`}>
      {neon ? (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            {NEON_STOPS.map((stop) => (
              <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
      ) : null}
      <path d="M1.5 12.5h17l-1.4-9.5-4.3 3.9L10 1l-2.8 5.9L2.9 3z" fill={neon ? `url(#${id})` : "currentColor"} />
    </svg>
  );
}

function grade(value: number): number {
  return shownGrade(valueGrade(value));
}

/** "+6" green, "−4" red, "0" grey — a change in whole grades. */
function Change({ from, to }: { from: number; to: number }) {
  const delta = grade(to) - grade(from);
  return (
    <span className={`tabular-nums ${delta > 0 ? "text-status-good" : delta < 0 ? "text-status-critical" : "text-ink-muted"}`}>
      {delta > 0 ? "+" : delta < 0 ? "−" : ""}
      {Math.abs(delta)}
    </span>
  );
}

/** A value as its grade, "–" with none. */
function Shown({ value }: { value: number | null }) {
  return <>{value !== null ? grade(value) : "–"}</>;
}

/** The least room between two labels beside the chart (px): they're moved apart no closer than this. */
const LABEL_PX = 13;

/** Labels' heights (percent down the chart) moved apart just enough not to overlap (`gap` percent), kept within it, in their order. */
function spread(ys: number[], gap: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + gap);
  const over = order.length > 0 ? order[order.length - 1].y - 100 : 0;
  if (over > 0) for (const o of order) o.y -= over;
  for (let k = order.length - 2; k >= 0; k--) order[k].y = Math.min(order[k].y, order[k + 1].y - gap);
  const out = Array<number>(ys.length);
  for (const o of order) out[o.i] = o.y;
  return out;
}


/** The day the sides were closest together, any week since the trade (see tradeGap). */
function closestDay(trade: AnalyzedTrade): number | null {
  const days = trade.sides[0]?.path.map((p) => p.day) ?? [];
  let best: { day: number; gap: number } | null = null;
  days.forEach((day, i) => {
    const gap = tradeGap(trade.sides, i).gap;
    if (!best || gap < best.gap) best = { day, gap };
  });
  return (best as { day: number; gap: number } | null)?.day ?? null;
}

/**
 * A trade's every piece on one chart, week by week from the trade to now: each a line in the color of the team that
 * got it (a pick's running on into whoever it became, a dot where it did) — and, outside the chart, on the left by
 * where it started its name ("L. Jackson", to save room) and its value when traded, and on the right by where it ends
 * its value now — or, for a pick that's become a player, his name and his value now. Names and values in the team's
 * color, but never the neon (a Commish Pro member's side's): that's for its lines alone. Inside the chart, two faint
 * wires: the week the sides were farthest apart, and the week they were closest.
 */
/** Where each neon line runs across a trade's chart (px from its left): its name's start (`from`), its value now's
 * start (`endAt`) and end (`to`), by line; and where the plot between them is. */
type NeonRun = { plotAt: number; plotWidth: number; lines: Record<string, { from: number; to: number; endAt: number }> };

function TradeChart({ trade, colorOf }: { trade: AnalyzedTrade; colorOf: (side: TradeSide) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const neonId = `trade-neon-${useId().replace(/:/g, "")}`;
  const [tall, setTall] = useState(176);
  const [wide, setWide] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setTall(el.clientHeight || 176);
      setWide(el.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // A line picked out from the rest: the one under the pointer, else the one clicked (its line, or the name or value at
  // either end of it) — the rest faded behind it. A click anywhere but on a line lets it go.
  const [hovered, setHovered] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (picked === null) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Element && box.current?.contains(e.target) && e.target.closest("[data-trade-line]"))) setPicked(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [picked]);
  // Where a line in the neon runs, end to end — from its name's start to its value's end at the other side (px across
  // the chart) — and where the chart itself is: so its name, its line and its value now are one gradient across.
  const middle = useRef<HTMLDivElement>(null);
  const [neonRun, setNeonRun] = useState<NeonRun | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const chart = middle.current;
    if (!el || !chart) return;
    const measure = () => {
      const at = el.getBoundingClientRect().left;
      const plot = chart.getBoundingClientRect();
      const lines: NeonRun["lines"] = {};
      el.querySelectorAll<HTMLElement>("[data-neon-start]").forEach((start) => {
        const i = start.dataset.neonStart!;
        const end = el.querySelector<HTMLElement>(`[data-neon-end="${i}"]`)?.getBoundingClientRect();
        lines[i] = { from: start.getBoundingClientRect().left - at, to: (end ? end.right : plot.right) - at, endAt: (end?.left ?? plot.right) - at };
      });
      const next = { plotAt: plot.left - at, plotWidth: plot.width, lines };
      setNeonRun((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    measure();
  }, [trade, tall, wide]);
  // A neon line's name or value, painted with the slice of its run's gradient that falls where it is (`at`, px across).
  const neonText = (i: number, at: (run: NeonRun["lines"][string]) => number): React.CSSProperties | undefined => {
    const run = neonRun?.lines[i];
    if (!run) return undefined;
    return { backgroundImage: NEON_GRADIENT, backgroundSize: `${run.to - run.from}px 100%`, backgroundPosition: `${run.from - at(run)}px 0`, backgroundRepeat: "no-repeat" };
  };
  const days = trade.sides[0]?.path.map((p) => p.day) ?? [];
  const [first, last] = [days[0] ?? 0, days[days.length - 1] ?? 0];
  // A line a piece — the same pieces one line, "2× 2027 2nd" (see chartPieces).
  const lines = trade.sides.flatMap((side) =>
    chartPieces(side.got).map((asset) => ({ asset, color: colorOf(side), points: asset.path.map((p) => ({ day: p.day, value: p.value ?? 0 })) }))
  );
  if (lines.length === 0) return null;
  // One scale for every piece, the trade's lowest value to its highest (a piece with no value sits at 0).
  const values = lines.flatMap((l) => [...l.points.map((p) => p.value), l.asset.then ?? 0, l.asset.now ?? 0]);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const span = hi - lo || 1;
  // Percent down the chart, a little room kept at the top and bottom; and across it.
  const y = (value: number) => 4 + (1 - (value - lo) / span) * 92;
  // A trade made today has its values only for today: each line drawn flat across the chart at its value.
  const today = last <= first;
  const gap = (LABEL_PX / Math.max(1, tall)) * 100;
  const firstValue = (l: (typeof lines)[number]) => l.points[0]?.value ?? l.asset.then ?? 0;
  const lastValue = (l: (typeof lines)[number]) => l.points[l.points.length - 1]?.value ?? l.asset.now ?? 0;
  // Where each line starts and ends on the chart — its name by its start, and its value now (or who it became) by its
  // end, moved apart only as far as they'd otherwise overlap (a tick then joining a value to its line's end).
  const starts = lines.map((l) => y(firstValue(l)));
  const ends = lines.map((l) => y(lastValue(l)));
  const lefts = spread(starts, gap);
  const rights = spread(ends, gap);
  // Each line as its values were, nothing drawn that wasn't: from its first value at the chart's left edge, week by
  // week — its name moved apart from the others' where they'd overlap, never its line.
  const x = (day: number) => (last > first ? ((day - first) / (last - first)) * 100 : 0);
  // Where each pick became a player: its line's point that day.
  const dots = lines.flatMap((l, i) => {
    const at = l.asset.became?.at;
    if (at === undefined || at < first || at > last) return [];
    const point = l.points.find((p) => p.day >= at) ?? l.points[l.points.length - 1];
    // On its line: at the line's point for that week, not the day itself (which falls between two of its points).
    return point ? [{ i, left: x(point.day), top: y(point.value), color: l.color, name: l.asset.became!.name }] : [];
  });
  const widest = x(trade.widest.day);
  const closestOn = closestDay(trade);
  const closest = closestOn !== null ? x(closestOn) : null;
  const label = "absolute -translate-y-1/2 whitespace-nowrap text-xs leading-none";
  const lit = hovered ?? picked;
  // Everything of a line's — its line, its name, its values, its dot — faded while another's picked out.
  const fade = (i: number) => (lit !== null && lit !== i ? "opacity-25" : "opacity-100");
  // What picks a line out: pointed at, or clicked (or tapped).
  const pickOut = (i: number) => ({
    "data-trade-line": i,
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && setHovered(i),
    onPointerLeave: () => setHovered(null),
    onClick: () => setPicked(i),
  });
  // The picked-out line drawn last, over the rest.
  const order = lines.map((_, i) => i).sort((a, b) => Number(a === lit) - Number(b === lit));
  return (
    <div
      ref={box}
      // Each side as wide as its longest name (or value) needs and no wider, the chart the rest.
      className="grid min-h-[5rem] flex-1 grid-cols-[auto_minmax(0,1fr)_auto] gap-x-0 gap-y-1.5"
      role="group"
      aria-label="Each piece's value from the trade to now"
    >
      {/* Each piece's name, right beside where its line starts. */}
      <div className="relative">
        {/* (Unseen, its names one under another: what sets how wide it is.) */}
        <div aria-hidden className="invisible h-0 overflow-hidden pr-1.5">
          {lines.map((l, i) => (
            <div key={i} className="whitespace-nowrap text-xs font-semibold leading-none">
              {shortName(l.asset)} <span className="font-bold tabular-nums">{grade(firstValue(l))}</span>
            </div>
          ))}
        </div>
        {/* Its name ("L. Jackson"), and its value when traded after it. */}
        {lines.map((l, i) => (
          <span
            key={i}
            {...pickOut(i)}
            data-neon-start={l.color === NEON_SIDE ? i : undefined}
            className={`${label} right-1.5 cursor-pointer font-semibold transition-opacity ${fade(i)} ${l.color === NEON_SIDE && neonRun?.lines[i] ? "pro-ink" : ""}`}
            style={{ top: `${lefts[i]}%`, color: textColor(l.color), ...(l.color === NEON_SIDE ? neonText(i, (run) => run.from) : undefined) }}
            title={[l.asset.label, l.asset.became ? `became ${l.asset.became.name}` : null, l.asset.pickOf ? `(${l.asset.pickOf})` : null, `· ${grade(firstValue(l))} when traded`].filter(Boolean).join(" ")}
          >
            {shortName(l.asset)} <span className="font-bold tabular-nums">{grade(firstValue(l))}</span>
          </span>
        ))}
      </div>
      <div ref={middle} className="relative border-x border-border">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
          {/* The neon (a Commish Pro member's side), from the trade to now — across the chart, so a flat line takes it too;
              each such line's its own, laid along its whole run, its name to its value now (see neonRun), so the part
              across the chart is the middle of the one gradient. */}
          {lines.some((l) => l.color === NEON_SIDE) ? (
            <defs>
              {lines.map((l, i) => {
                if (l.color !== NEON_SIDE) return null;
                const run = neonRun?.lines[i];
                const across = (px: number) => (neonRun && neonRun.plotWidth > 0 ? ((px - neonRun.plotAt) / neonRun.plotWidth) * 100 : 0);
                return (
                  <linearGradient key={i} id={`${neonId}-${i}`} gradientUnits="userSpaceOnUse" x1={run ? across(run.from) : 0} y1="0" x2={run ? across(run.to) : 100} y2="0">
                    {NEON_STOPS.map((s) => (
                      <stop key={s.offset} offset={s.offset} stopColor={s.color} />
                    ))}
                  </linearGradient>
                );
              })}
            </defs>
          ) : null}
          {/* The week the sides were farthest apart, and the week they were closest. */}
          {(today ? [] : [widest, closest]).map((at, i) =>
            at === null ? null : (
              // As thin and faint as the chart's ends (its border): one pixel, kept crisp rather than blurred over two.
              <line key={i} x1={at} x2={at} y1={0} y2={100} stroke="var(--border)" strokeWidth={1} vectorEffect="non-scaling-stroke" shapeRendering="crispEdges" />
            )
          )}
          {order.map((i) => {
            const l = lines[i];
            if (l.points.length < 2 && !today) return null;
            // Week by week (or, a trade made today, flat across at its value).
            const points = (
              today || l.points.length < 2 ? [`0,${y(lastValue(l))}`, `100,${y(lastValue(l))}`] : l.points.map((p) => `${x(p.day)},${y(p.value)}`)
            ).join(" ");
            return (
              <g key={i} {...pickOut(i)} className="cursor-pointer">
                {/* A wider band along it, unseen, so it's easy to point at. */}
                <polyline points={points} fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" pointerEvents="stroke" />
                <polyline
                  points={points}
                  fill="none"
                  stroke={l.color === NEON_SIDE ? `url(#${neonId}-${i})` : l.color}
                  strokeWidth={lit === i ? 2.75 : 1.5}
                  vectorEffect="non-scaling-stroke"
                  className={`transition-opacity ${fade(i)}`}
                />
              </g>
            );
          })}
        </svg>
        {/* Where each pick became a player. */}
        {dots.map((d) => (
          <span
            key={`dot-${d.i}`}
            className={`absolute h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-[var(--page)] transition-opacity ${fade(d.i)}`}
            style={{ left: `${d.left}%`, top: `${d.top}%`, background: paintBg(d.color) }}
            title={`Drafted: ${d.name}`}
          />
        ))}
      </div>
      {/* By where each line ends: its value now — or, a pick that's become a player, who he is. */}
      <div className="relative">
        {/* (Unseen, what's by each line's end one under another: what sets how wide it is.) */}
        <div aria-hidden className="invisible h-0 overflow-hidden pl-1.5">
          {lines.map((l, i) => (
            <div key={i} className={`whitespace-nowrap text-xs leading-none ${l.asset.became ? "font-semibold" : "font-bold tabular-nums"}`}>
              {l.asset.became ? (
                <>
                  {abbreviateFirstName(l.asset.became.name)} <span className="font-bold tabular-nums"><Shown value={l.asset.now} /></span>
                </>
              ) : (
                <Shown value={l.asset.now} />
              )}
            </div>
          ))}
        </div>
        {lines.map((l, i) =>
          l.asset.became ? (
            <span
              key={i}
              {...pickOut(i)}
              data-neon-end={l.color === NEON_SIDE ? i : undefined}
              className={`${label} left-1.5 cursor-pointer font-semibold transition-opacity ${fade(i)} ${l.color === NEON_SIDE && neonRun?.lines[i] ? "pro-ink" : ""}`}
              style={{ top: `${rights[i]}%`, color: textColor(l.color), ...(l.color === NEON_SIDE ? neonText(i, (run) => run.endAt) : undefined) }}
              title={`${l.asset.label} became ${l.asset.became.name}`}
            >
              {abbreviateFirstName(l.asset.became.name)} <span className="font-bold tabular-nums"><Shown value={l.asset.now} /></span>
            </span>
          ) : (
            <span
              key={i}
              {...pickOut(i)}
              data-neon-end={l.color === NEON_SIDE ? i : undefined}
              className={`${label} left-1.5 cursor-pointer font-bold tabular-nums transition-opacity ${fade(i)} ${l.color === NEON_SIDE && neonRun?.lines[i] ? "pro-ink" : "text-ink-primary"}`}
              style={{ top: `${rights[i]}%`, ...(l.color === NEON_SIDE ? neonText(i, (run) => run.endAt) : undefined) }}
              title="Now"
            >
              <Shown value={l.asset.now} />
            </span>
          )
        )}
      </div>
    </div>
  );
}

/**
 * The trade as a picture to send to the league (see trade-graphic.ts), in the export theme picked in Settings: handed
 * to the share sheet where there is one (a phone's — Messages, the group chat) as the picture alone, no text with it, else
 * copied to paste, else saved.
 */
function TradeExport({ trade, leagueName }: { trade: AnalyzedTrade; leagueName: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "saved" | "error">("idle");
  // The export's themes past the default are Commish Pro's (see pro.ts).
  const { pro } = useProAccess();
  const settle = (next: typeof status) => {
    setStatus(next);
    window.setTimeout(() => setStatus("idle"), 2200);
  };
  const exportIt = async () => {
    let file: File;
    try {
      const canvas = document.createElement("canvas");
      drawTradeGraphic(canvas, trade, leagueName, pro ? getHomeView().exportTheme : undefined);
      const day = new Date(trade.at).toISOString().slice(0, 10);
      file = canvasFile(canvas, `trade-${day}.png`);
    } catch {
      settle("error");
      return;
    }
    // Straight to the share sheet, in this same tap.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": file })]);
      settle("copied");
      return;
    } catch {
      // On to saving it.
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    settle("saved");
  };
  const label = status === "copied" ? "Copied" : status === "saved" ? "Saved" : status === "error" ? "Couldn't export" : "Export this trade as a picture";
  // Just its icon (a tick once it's done) — what it does read out, and shown on hover.
  return (
    <button
      type="button"
      onClick={exportIt}
      title="Export this trade as a picture to send to your league"
      aria-label={label}
      aria-live="polite"
      className={`flex shrink-0 items-center justify-center border p-1 transition-colors hover:border-ink-primary ${status === "error" ? "border-status-critical text-status-critical" : "border-border text-ink-primary"}`}
    >
      {status === "copied" || status === "saved" ? <CheckIcon className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
    </button>
  );
}

/**
 * A trade: its date in the middle across the top, with a way to export it as a picture at the right; each team's name
 * (yours underlined) in its color under that, each where its totals start below — the last's against the right wall;
 * its pieces on one chart (see TradeChart); and under it each side's totals, then and now — any added value over the
 * then, and a crown over the now of whoever's haul is worth the most now — the fantasy points its players have scored
 * since, and FAAB, the last side's mirrored so each side's change sits innermost. `height`: as tall as that (px), the
 * chart taking what's left — else as tall as it needs.
 */
function TradeCard({ trade, leagueName, height }: { trade: AnalyzedTrade; leagueName: string; height?: number | null }) {
  const worth = (s: TradeSide) => s.now + s.added;
  const leader = trade.sides.reduce((best, s) => (worth(s) > worth(best) ? s : best), trade.sides[0]);
  const madeOn = new Date(trade.at);
  // Each side's color (see tradeSideColors): a Commish Pro member's own in the neon.
  const colors = tradeSideColors(trade.sides, useProMember());
  const colorOf = (side: TradeSide) => colors[Math.max(0, trade.sides.indexOf(side))];
  const member = colors.includes(NEON_SIDE);
  // The sides side by side — the same columns at the top (their names) as at the foot (their totals) — the last
  // against the right wall, mirrored (see `mirrored`).
  const n = trade.sides.length;
  const columns = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };
  // The last side's (of two or more) laid out from the right wall in: its name, its totals read inward from it — so
  // each side's change sits innermost, toward the middle.
  const mirrored = (i: number) => n > 1 && i === n - 1;
  // Who's scored the most since the trade, and by how much over the next — none while nobody has.
  const byPoints = [...trade.sides].sort((a, b) => b.points - a.points);
  const pointsLead = byPoints.length > 1 && byPoints[0].points > byPoints[1].points ? { side: byPoints[0], by: byPoints[0].points - byPoints[1].points } : null;
  const points = (p: number) => p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <li data-trade-id={trade.id} className="flex flex-col gap-2 py-2 sm:py-3" style={height ? { height } : undefined}>
      {/* Its date in the middle, over both teams' names, and at the right a way to export it as a picture. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-2">
        <span />
        <span className="whitespace-nowrap text-[0.6875rem] font-semibold uppercase leading-none tracking-wide text-ink-secondary tabular-nums" title="When the trade was made">
          {madeOn.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </span>
        {/* (Taller than the date, but let to overhang it rather than make its row any taller.) */}
        <span className="-my-1.5 flex justify-end">
          <TradeExport trade={trade} leagueName={leagueName} />
        </span>
      </div>
      {/* Each team's name in its color, starting where its totals do at the foot — the last's against the right wall. */}
      <div className="grid items-baseline gap-x-4" style={columns}>
        {trade.sides.map((side, i) => (
          <span
            key={side.rosterId}
            className={`min-w-0 truncate text-xs font-bold ${mirrored(i) ? "text-right" : ""} ${inkClass(colorOf(side))} ${side.mine ? "underline decoration-2 underline-offset-2" : ""}`}
            style={{ color: inkColor(colorOf(side)) }}
            title={side.team}
          >
            {side.team}
          </span>
        ))}
      </div>
      <TradeChart trade={trade} colorOf={colorOf} />
      {/* Each side's totals, in its color: what it got at its whole grades, added up, then → now and the change — any
          added value over the then (its last digit over the then's), a crown over the now of whoever's ahead now; under
          that the fantasy points its players have scored since, the most by how many more, and under those its points a
          week since; then any FAAB (or, given nothing at all, "Nothing"). The last side's mirrored against the right wall,
          its change innermost too. (Room above them for the added value and the crown.) */}
      <div className="grid gap-x-4 border-t border-border pt-4" style={columns}>
        {trade.sides.map((side, i) => {
          const flip = mirrored(i);
          const row = `flex items-baseline gap-x-1 whitespace-nowrap lg:gap-x-2 ${flip ? "flex-row-reverse" : ""}`;
          const label = `text-xs ${inkClass(colorOf(side))}`;
          return (
            <div key={side.rosterId} className={`flex min-w-0 flex-col gap-y-1 ${flip ? "items-end" : "items-start"}`}>
              <div className={row}>
                <span className={label} style={{ color: inkColor(colorOf(side)) }}>
                  Total
                </span>
                <span className="relative text-base tabular-nums text-ink-muted lg:text-lg">
                  {grade(side.then + side.added)}
                  {side.added > 0 ? (
                    <span className="absolute bottom-full right-0 whitespace-nowrap text-[0.625rem] leading-none text-ink-secondary" title={ADDED}>
                      <span className="italic">added</span> <span className="tabular-nums">{grade(side.added)}</span>
                    </span>
                  ) : null}
                </span>
                <span className="text-ink-muted">{flip ? "←" : "→"}</span>
                <span className={`relative text-xl font-bold tabular-nums lg:text-2xl ${inkClass(colorOf(side))}`} style={{ color: inkColor(colorOf(side)) }}>
                  {grade(side.now + side.added)}
                  {/* Ahead now: its crown. */}
                  {side === leader && side.now > 0 ? (
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2" title={`${side.team} — worth the most now`}>
                      <Crown neon={member} />
                    </span>
                  ) : null}
                </span>
                <span className="text-base lg:text-lg">
                  <Change from={side.then + side.added} to={side.now + side.added} />
                </span>
              </div>
              <div className={row} title="Fantasy points its players have scored since the trade">
                <span className={label} style={{ color: inkColor(colorOf(side)) }}>
                  Points
                </span>
                <span className="text-sm font-semibold tabular-nums text-ink-primary">{points(side.points)}</span>
                {pointsLead?.side === side ? <span className="text-sm tabular-nums text-status-good">+{points(pointsLead.by)}</span> : null}
              </div>
              {/* Those a week since — "–" before a week's been played. */}
              <div className={row} title="Those points a week, over the weeks played since the trade">
                <span className={label} style={{ color: inkColor(colorOf(side)) }}>
                  Per week
                </span>
                <span className="text-sm tabular-nums text-ink-secondary">{side.perWeek !== null ? points(side.perWeek) : "–"}</span>
              </div>
              {side.faab > 0 ? <span className="text-xs text-ink-muted">${side.faab} FAAB</span> : null}
              {side.got.length === 0 && side.faab === 0 ? <span className="text-xs text-ink-muted">Nothing</span> : null}
            </div>
          );
        })}
      </div>
    </li>
  );
}

const FIELD = "min-w-0 border-b border-border bg-transparent py-1 text-xs text-ink-primary outline-none focus:border-ink-primary";

/**
 * Finding a player: typed and picked from everyone the trades moved — those whose names have what's typed in them
 * offered under it as every dropdown's options are (see FloatingList), the arrow keys and Enter picking one too —
 * cleared, anyone's.
 */
function PlayerSearch({ players, player, onChange }: { players: string[]; player: string | null; onChange: (player: string | null) => void }) {
  const listId = useId();
  const [text, setText] = useState(player ?? "");
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(-1);
  const [box, setBox] = useState<HTMLInputElement | null>(null);
  const typed = text.trim().toLowerCase();
  const offered = useMemo(() => (typed ? players.filter((p) => p.toLowerCase().includes(typed)) : players).slice(0, 50), [players, typed]);
  // Typed out in full (any case), they're picked.
  const pickFrom = (value: string) => {
    setText(value);
    setLit(-1);
    setOpen(true);
    const was = value.trim().toLowerCase();
    if (was === "") return onChange(null);
    const match = players.find((p) => p.toLowerCase() === was);
    if (match) onChange(match);
  };
  const take = (name: string) => {
    setText(name);
    setOpen(false);
    onChange(name);
  };
  // The one lit from the keyboard kept in sight as it moves down the list.
  useEffect(() => {
    if (open && lit >= 0) document.getElementById(listId)?.children[lit]?.scrollIntoView({ block: "nearest" });
  }, [lit, open, listId]);
  return (
    <>
      <input
        ref={setBox}
        type="search"
        aria-label="Player"
        placeholder="Any player"
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={open}
        value={text}
        onChange={(e) => pickFrom(e.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") return setOpen(false);
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
          e.preventDefault();
          if (e.key === "ArrowDown") {
            setOpen(true);
            setLit((i) => Math.min(offered.length - 1, i + 1));
          } else if (e.key === "ArrowUp") setLit((i) => Math.max(0, i - 1));
          else if (offered[Math.max(0, lit)]) take(offered[Math.max(0, lit)]);
        }}
        className={`${FIELD} w-32 ${player ? "border-ink-primary" : ""}`}
      />
      <FloatingList anchor={box} open={open && offered.length > 0} onClose={() => setOpen(false)} id={listId} label="Players" takeFocus={false}>
        {offered.map((p, i) => (
          <FloatingOption key={p} lit={i === lit} selected={p === player && lit < 0} keepFocus onPointerEnter={() => setLit(i)} onSelect={() => take(p)}>
            {p}
          </FloatingOption>
        ))}
      </FloatingList>
    </>
  );
}

/**
 * Finding trades: a season, a team slot (by its latest name), a player (his way round the league on the room's floor,
 * see FloorPlayerPath), and the order they're in — on one line where they fit.
 */
function TradeFilters({
  trades,
  teams,
  filter,
  onChange,
}: {
  trades: AnalyzedTrade[];
  teams: { rosterId: number; name: string }[];
  filter: TradeFilter;
  onChange: (next: TradeFilter) => void;
}) {
  const seasons = useMemo(() => [...new Set(trades.map((t) => t.season))].sort().reverse(), [trades]);
  const players = useMemo(() => tradedPlayers(trades), [trades]);
  return (
      <div className="flex flex-wrap gap-x-2.5 gap-y-1">
        <Select
          aria-label="Season"
          value={filter.season ?? ""}
          onChange={(season) => onChange({ ...filter, season: season || null })}
          options={[{ value: "", label: "All seasons" }, ...seasons.map((s) => ({ value: s, label: s }))]}
          className={FIELD}
        />
        <Select<number | "">
          aria-label="Team"
          value={filter.team ?? ""}
          onChange={(team) => onChange({ ...filter, team: team === "" ? null : team })}
          options={[{ value: "", label: "All teams" }, ...teams.map((t) => ({ value: t.rosterId, label: t.name }))]}
          className={`${FIELD} max-w-[9rem]`}
        />
        <PlayerSearch players={players} player={filter.player} onChange={(player) => onChange({ ...filter, player })} />
        <Select<TradeSort>
          aria-label="Sort"
          value={filter.sort}
          onChange={(sort) => onChange({ ...filter, sort })}
          options={TRADE_SORTS.map((s) => ({ value: s.id, label: s.label }))}
          align="end"
          className={FIELD}
        />
      </div>
  );
}

const NO_FILTER: TradeFilter = { season: null, team: null, player: null, sort: "newest" };

/**
 * How far down its column the line a trade card's read at is, scrolled to its top: the card across it is the trade
 * shown. Scrolled further, the line goes on down with it, so it's at the column's foot at its end (and the last card's
 * read, however short).
 */
const READ_AT = 0.3;

/** How close to filling its column a card has to come to rest (a share of its height) to be eased the rest of the way. */
const SNAP_WITHIN = 0.25;
/** How long a column's scroll has to have stopped to have come to rest (ms). */
const SETTLE_MS = 160;

/** How far `card` is from filling its column `column` — its top at the column's, past its padding (px, + below). */
function offFill(column: HTMLElement, card: HTMLElement): number {
  const pad = parseFloat(getComputedStyle(column).paddingTop) || 0;
  return card.getBoundingClientRect().top - (column.getBoundingClientRect().top + pad);
}

/**
 * Every trade in a league, all its seasons, newest first: what each side got, what it was worth when traded
 * and now — in KTC dynasty values (superflex or 1QB, as the league plays), shown as the values page's grades —
 * and each side's haul from the trade to now on a little chart. Filters find a season's, a team's or a player's,
 * and reorder them.
 *
 * Laid out by `children` (handed the filters and the cards): the cards scrolled through in a column of
 * their own, each as tall as the column shows — the card a little way down it the trade shown on the room's floor
 * (see TradeViewer), a trade picked there scrolled to. With a player searched for, his way round the league on the
 * floor instead (see FloorPlayerPath).
 */
export function TradeAnalyzer({
  leagueId,
  leagueName,
  sleeperUserId,
  children,
}: {
  leagueId: string;
  leagueName: string;
  sleeperUserId: string | null;
  children: (parts: { filters: ReactNode; cards: ReactNode }) => ReactNode;
}) {
  const data = useLeagueTrades(leagueId, sleeperUserId);
  const [filter, setFilter] = useState<TradeFilter>(NO_FILTER);
  const shown = useMemo(() => (data ? filterTrades(data.trades, filter) : []), [data, filter]);
  // The trade shown: the card read, or the trade picked on the floor.
  const [shownId, setShownId] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  // A trade picked on the floor scrolled to — not then taken for the cards being scrolled through, for a moment.
  const pickedAt = useRef(0);
  const showPicked = (id: string) => {
    setShownId(id);
    const card = list.current?.querySelector<HTMLElement>(`[data-trade-id="${CSS.escape(id)}"]`);
    const column = list.current?.closest<HTMLElement>("[data-scroll-list]");
    if (!card || !column) return;
    pickedAt.current = performance.now();
    // Its card filling the column (as tall as it shows, see cardHeight).
    column.scrollTo({ top: Math.max(0, column.scrollTop + offFill(column, card)) });
  };
  // The card across the line it's read at, as its column's scrolled.
  useEffect(() => {
    const el = list.current;
    const column = el?.closest<HTMLElement>("[data-scroll-list]");
    if (!el || !column) return;
    const read = () => {
      if (performance.now() - pickedAt.current < 400) return;
      const most = column.scrollHeight - column.clientHeight;
      const through = most > 0 ? Math.min(1, Math.max(0, column.scrollTop / most)) : 0;
      const line = column.getBoundingClientRect().top + column.clientHeight * (READ_AT + (1 - READ_AT) * through);
      const cards = [...el.querySelectorAll<HTMLElement>("[data-trade-id]")];
      const across = cards.find((c) => c.getBoundingClientRect().bottom > line) ?? cards.at(-1);
      const id = across?.dataset.tradeId;
      if (id) setShownId((was) => (was === id ? was : id));
    };
    read();
    // Scrolled as it is — but come to rest close to a card's filling the column (within a quarter of it), eased the
    // rest of the way there.
    let settle = 0;
    const settled = () => {
      const cards = [...el.querySelectorAll<HTMLElement>("[data-trade-id]")];
      const nearest = cards.map((c) => ({ c, off: offFill(column, c) })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0];
      if (!nearest || Math.abs(nearest.off) < 1 || Math.abs(nearest.off) > nearest.c.offsetHeight * SNAP_WITHIN) return;
      const top = Math.max(0, Math.min(column.scrollHeight - column.clientHeight, column.scrollTop + nearest.off));
      column.scrollTo({ top, behavior: "smooth" });
    };
    const scrolled = () => {
      read();
      window.clearTimeout(settle);
      settle = window.setTimeout(settled, SETTLE_MS);
    };
    column.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      window.clearTimeout(settle);
      column.removeEventListener("scroll", scrolled);
    };
  }, [shown]);

  // Each card as tall as its column shows: one trade fills it.
  const [cardHeight, setCardHeight] = useState<number | null>(null);
  useEffect(() => {
    const column = list.current?.closest<HTMLElement>("[data-scroll-list]");
    if (!column) return;
    const measure = () => {
      const style = getComputedStyle(column);
      const room = column.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
      setCardHeight((was) => (room > 0 && was !== room ? room : was));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => observer.disconnect();
  }, [shown]);

  // A player searched for: his way round the league, on the room's floor where there's one.
  const toPathFloor = useContext(PlayerPathFloorContext);
  const route = useMemo(() => (data && filter.player ? playerRoute(data.trades, filter.player) : null), [data, filter.player]);
  useEffect(() => {
    if (!toPathFloor) return;
    if (!data || !route || route.stops.length === 0 || !filter.player) return toPathFloor(null);
    const playerId = [...data.people].find(([, p]) => p.name === filter.player)?.[0] ?? null;
    toPathFloor({
      player: filter.player,
      playerId,
      stops: [...(route.from ? [{ rosterId: route.from.rosterId, at: null }] : []), ...route.stops.map((s) => ({ rosterId: s.rosterId, at: s.at, asPick: s.asPick }))],
      teams: data.teams,
      now: Date.now(),
    });
  }, [toPathFloor, data, route, filter.player]);
  useEffect(() => (toPathFloor ? () => toPathFloor(null) : undefined), [toPathFloor]);

  const filters = data && data.trades.length > 0 ? <TradeFilters trades={data.trades} teams={data.teams} filter={filter} onChange={setFilter} /> : null;
  const cardList = !data ? (
    <p className="py-4 text-center text-sm text-ink-secondary">Loading trades…</p>
  ) : data.trades.length === 0 ? (
    <p className="py-4 text-center text-sm text-ink-secondary">No trades yet.</p>
  ) : shown.length === 0 ? (
    <p className="py-4 text-center text-sm text-ink-secondary">No trades match.</p>
  ) : (
    <ol ref={list} className="flex flex-col gap-3">
      {shown.map((trade) => (
        <TradeCard key={trade.id} trade={trade} leagueName={leagueName} height={cardHeight} />
      ))}
    </ol>
  );

  return (
    <>
      {children({ filters, cards: cardList })}
      {/* The trade shown, on the room's floor (and nothing of it here: its card's in the column). */}
      {data && data.timeline.some((c) => c.kind === "trade") ? (
        <TradeViewer
          timeline={data.timeline}
          people={data.people}
          teams={data.teams}
          trades={data.trades}
          valueAt={data.valueAt}
          season={filter.season}
          shownId={shownId}
          onShow={showPicked}
        />
      ) : null}
    </>
  );
}
