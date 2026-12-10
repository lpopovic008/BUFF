"use client";

import { LEAGUE_UNREACHABLE } from "@/lib/quiet-error";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { ChevronLeftIcon } from "@/components/ui/Icon";
import { RosterValueTable } from "@/components/RosterValueTable";
import {
  getLeague,
  getLeagueRosters,
  getLeagueUsers,
  isDynastyLeague,
  leagueQBFormat,
  SleeperLeague,
  SleeperRoster,
} from "@/lib/sleeper";
import { resolvePlayers } from "@/lib/players";
import { RankedPlayer, ValueMetric, rankPlayersByValue } from "@/lib/matchup-players";
import { displayManagerName, formatRecord } from "@/lib/format";
import rawSnapshot from "@/data/player-values.json";
import { PlayerValuesSnapshot } from "@/lib/player-values";
import { TitleWithHistory } from "@/components/HistoryButtons";

const snapshot = rawSnapshot as unknown as PlayerValuesSnapshot;

function TeamContent() {
  const searchParams = useSearchParams();
  const leagueId = searchParams.get("league");
  const rosterId = Number(searchParams.get("roster"));

  const [league, setLeague] = useState<SleeperLeague | null>(null);
  const [roster, setRoster] = useState<SleeperRoster | null>(null);
  const [managerName, setManagerName] = useState<string>("");
  const [players, setPlayers] = useState<RankedPlayer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!leagueId || !rosterId) return;
    let cancelled = false;
    (async () => {
      setPlayers(null);
      setError(null);
      try {
        const [leagueData, rosters, users] = await Promise.all([
          getLeague(leagueId),
          getLeagueRosters(leagueId),
          getLeagueUsers(leagueId),
        ]);
        if (cancelled) return;
        const targetRoster = rosters.find((r) => r.roster_id === rosterId);
        if (!leagueData || !targetRoster) {
          setError("Team not found.");
          return;
        }
        setLeague(leagueData);
        setRoster(targetRoster);
        const user = users.find((u) => u.user_id === targetRoster.owner_id);
        setManagerName(displayManagerName(user));

        const metric: ValueMetric = {
          listType: isDynastyLeague(leagueData) ? "dynasty" : "fantasy",
          format: leagueQBFormat(leagueData),
          tep: "standard",
        };
        const resolved = await resolvePlayers(targetRoster.players ?? []);
        if (cancelled) return;
        setPlayers(rankPlayersByValue(resolved, {}, snapshot, metric));
      } catch {
        if (!cancelled) setError(LEAGUE_UNREACHABLE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [leagueId, rosterId]);

  if (!leagueId || !rosterId) {
    return <Card className="p-12 text-center text-sm text-ink-secondary">No team selected.</Card>;
  }
  if (error) {
    return <Card className="p-12 text-center text-sm text-ink-secondary">{error}</Card>;
  }
  if (!league || !roster || !players) {
    return <Card className="p-12 text-center text-sm text-ink-secondary">Loading team…</Card>;
  }

  return (
    <div className="flex flex-col gap-6 animate-[rise_0.5s_ease-out_backwards]">
      <div>
        <Link
          href={`/league?id=${leagueId}`}
          className="flex items-center gap-1 text-sm font-medium text-accent-2 hover:underline"
        >
          <ChevronLeftIcon className="h-4 w-4" /> {league.name}
        </Link>
        <TitleWithHistory className="mt-2">
          <h1 className="min-w-0 text-2xl font-semibold text-ink-primary">{managerName}</h1>
        </TitleWithHistory>
        <p className="mt-1 text-sm text-ink-secondary">
          {formatRecord(roster.settings.wins ?? 0, roster.settings.losses ?? 0, roster.settings.ties ?? 0)}
        </p>
      </div>

      <Card className="p-5">
        <RosterValueTable players={players} />
      </Card>
    </div>
  );
}

export default function TeamPage() {
  return (
    <Suspense fallback={<Card className="p-12 text-center text-sm text-ink-secondary">Loading…</Card>}>
      <TeamContent />
    </Suspense>
  );
}
