"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { TitleWithHistory } from "@/components/HistoryButtons";
import { LeagueHistory } from "@/components/LeagueHistory";

function LeagueHistoryContent() {
  const leagueId = useSearchParams().get("id");
  return (
    <div className="flex flex-col gap-6 animate-[rise_0.5s_ease-out_backwards]">
      <TitleWithHistory>
        <h1 className="text-2xl font-semibold text-ink-primary">League history</h1>
      </TitleWithHistory>
      <LeagueHistory leagueId={leagueId} />
    </div>
  );
}

export default function LeagueHistoryPage() {
  return (
    <Suspense fallback={<Card className="p-12 text-center text-sm text-ink-secondary">Loading…</Card>}>
      <LeagueHistoryContent />
    </Suspense>
  );
}
