"use client";

import { useIsNativeApp } from "@/lib/native";
import { useEffect, useRef } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { DownloadIcon, UploadIcon } from "@/components/ui/Icon";
import { useConfig } from "@/hooks/useConfig";
import { updateCommishFlags, exportAllData, importAllData } from "@/lib/localStore";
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
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  function handleExport() {
    const blob = new Blob([exportAllData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "commish-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importAllData(text);
    refresh();
    e.target.value = "";
  }

  if (!loaded) {
    return (
      <WallRoom title="Settings">
        <RoomColumn label="Settings" className="flex-1">
          <p className="text-sm text-ink-secondary">Loading…</p>
        </RoomColumn>
      </WallRoom>
    );
  }

  // What every user has: the leagues, the account and its backup, and how the app looks, scores and alerts.
  const everyone = (
    <>
      <Section title="Leagues">
        <LeaguesSection config={config} onChange={refresh} />
      </Section>

      <Section title="Account">
        <AccountSection />
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-grid pt-4">
          <span className="text-sm font-medium text-ink-secondary">Backup</span>
          <div className="flex gap-2">
            <IconButton icon={<DownloadIcon />} label="Export backup" onClick={handleExport} />
            <IconButton icon={<UploadIcon />} label="Import backup" onClick={() => fileInputRef.current?.click()} />
            <input ref={fileInputRef} type="file" accept="application/json" onChange={handleImport} className="hidden" />
          </div>
        </div>
      </Section>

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

      {/* (Google's sign-in for Docs only works in a web browser, not in the app.) */}
      {native ? null : (
        <Section title="Google Docs">
          <GoogleDocsSection config={config} onChange={refresh} />
        </Section>
      )}

      <Section title="Suggest an improvement">
        <SupportSection />
      </Section>
    </>
  );
  // Commish Pro's: the subscription itself (only once there's a way to pay for it set up — until then nothing's locked
  // behind it), and the write-up's exported graphic, its looks past the default Pro's.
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
