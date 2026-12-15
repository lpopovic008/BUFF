"use client";

import { useEffect, useState } from "react";
import { getCurrentWeek, getWeeklyProjections } from "@/lib/sleeper";

/** Every player's projected points for the rest of a season, by player id, and how many weeks that is. */
export interface RestOfSeason {
  points: Map<string, number>;
  weeks: number;
}

/**
 * Every player's projected points for the rest of a league's season (see RestOfSeason): Sleeper's projections for
 * each week from this one through its last (`lastWeek`, the championship's), scored as the league scores (`scoring`)
 * — none while they load.
 */
export function useRestOfSeason(season: string | null, lastWeek: number, scoring?: Record<string, number>): RestOfSeason | null {
  const [data, setData] = useState<{ key: string; rest: RestOfSeason } | null>(null);
  const key = `${season}-${lastWeek}-${JSON.stringify(scoring ?? {})}`;
  useEffect(() => {
    if (!season) return;
    let cancelled = false;
    (async () => {
      const week = await getCurrentWeek();
      const weeks = Array.from({ length: Math.max(0, lastWeek - week + 1) }, (_, i) => week + i);
      const each = await Promise.all(weeks.map((w) => getWeeklyProjections(season, w, scoring)));
      const points = new Map<string, number>();
      for (const byId of each) for (const [id, pts] of Object.entries(byId)) points.set(id, (points.get(id) ?? 0) + pts);
      if (!cancelled) setData({ key, rest: { points, weeks: weeks.length } });
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
    // (The key says when what it's of changes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return data?.key === key ? data.rest : null;
}
