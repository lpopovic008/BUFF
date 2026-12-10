"use client";

import { useIsNativeApp } from "@/lib/native";
import { useEffect } from "react";
import { useConfig } from "@/hooks/useConfig";
import { updateCommishFlags } from "@/lib/localStore";
import { getLeagueUsers } from "@/lib/sleeper";
import { LeaguesSection } from "./LeaguesSection";
import { GoogleDocsSection } from "./GoogleDocsSection";
import { AccountSection } from "./AccountSection";
import { AppearanceSection } from "./AppearanceSection";
import { ExportSection } from "./ExportSection";
import { RedZoneSection } from "./RedZoneSection";
import { ScoresSection } from "./ScoresSection";
import { SupportSection } from "./SupportSection";
import { NotificationsSection } from "./NotificationsSection";
import { ProSection } from "./ProSection";
import { paymentsOn } from "@/lib/pro";
import { RoomColumn, WallRoom, useWideRoom } from "@/components/WallRoom";

export default function SettingsPage() {
  const { config, loaded, refresh } = useConfig();
  const native = useIsNativeApp();
  const wide = useWideRoom();

  // Commissioner marks come straight from each league's site (Sleeper's is_owner, and the like elsewhere), re-checked
  // each time Settings opens so a league handed over to or from you stays right.
  const userId = config.sleeperUserId;
  const leagueIds = config.leagues.map((l) => l.leagueId).join(",");
  useEffect(() => {
    if (!loaded || !userId || !leagueIds) return;
    let cancelled = false;
    (async () => {
      const flags: Record<string, boolean> = {};
      await Promise.all(
        leagueIds.split(",").map(async (leagueId) => {
          const users = await getLeagueUsers(leagueId);
          if (users.length > 0) flags[leagueId] = Boolean(users.find((u) => u.user_id === userId)?.is_owner);
        })
      );
      if (!cancelled && updateCommishFlags(flags)) refresh();
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loaded, userId, leagueIds, refresh]);

  if (!loaded) {
    return (
      <WallRoom title="Settings">
        <RoomColumn label="Settings" className="flex-1">
          <p className="text-sm text-ink-secondary">Loading…</p>
        </RoomColumn>
      </WallRoom>
    );
  }

  // What every user has: you, your leagues and where they're saved to, and how the app looks, scores and alerts.
  const everyone = (
    <>
      <Section title="Account">
        <AccountSection />
      </Section>

      <Section title="Leagues">
        <LeaguesSection config={config} onChange={refresh} />
      </Section>

      {/* (Google's sign-in for Docs only works in a web browser, not in the app.) */}
      {native ? null : (
        <Section title="Google Docs">
          <GoogleDocsSection config={config} onChange={refresh} />
        </Section>
      )}

      <Section title="Appearance">
        <AppearanceSection />
      </Section>

      <Section title="Scores">
        <ScoresSection />
      </Section>

      {/* (Push notifications are the app's: a web browser here has none.) */}
      {native ? (
        <Section title="Notifications">
          <NotificationsSection />
        </Section>
      ) : null}

      <Section title="Red Zone">
        <RedZoneSection />
      </Section>
    </>
  );
  // Commish Pro's: the subscription itself (only once there's a way to pay for it set up — until then nothing's locked
  // behind it), and the write-up's exported graphic, its looks past the default Pro's; then, last, getting in touch.
  const premium = (
    <>
      {paymentsOn() ? (
        <div id="pro" className="scroll-mt-4">
          <Section title="Commish Pro">
            <ProSection />
          </Section>
        </div>
      ) : null}

      <Section title="Export">
        <ExportSection />
      </Section>

      {/* Anything for the app's developer — a bug, an idea, a comment — at the very bottom. */}
      <Section title="Contact & feedback">
        <SupportSection />
      </Section>
    </>
  );

  // A room, as the League Room, Values and Trades are: the room showing through behind every section, nothing of
  // its own behind them. From laptop width up, what every user has in a column on the left and Commish Pro's in one
  // on the right, each scrolling on its own; on a phone, one column, the left's first and the right's after it.
  return (
    <WallRoom title="Settings">
      {wide ? (
        <>
          <RoomColumn label="Settings" style={{ flex: "1 1 0%" }}>
            <div className="flex flex-col gap-6">{everyone}</div>
          </RoomColumn>
          <RoomColumn label="Commish Pro" style={{ flex: "1 1 0%" }}>
            <div className="flex flex-col gap-6">{premium}</div>
          </RoomColumn>
        </>
      ) : (
        <RoomColumn label="Settings" className="flex-1">
          <div className="flex flex-col gap-6">
            {everyone}
            {premium}
          </div>
        </RoomColumn>
      )}
    </WallRoom>
  );
}

/** A section, see-through as the room's columns are: its name over what it sets, a line under the name. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="border-b border-ink-primary/60 pb-1 text-xs font-bold uppercase tracking-wide text-ink-primary">{title}</h2>
      <div>{children}</div>
    </section>
  );
}
