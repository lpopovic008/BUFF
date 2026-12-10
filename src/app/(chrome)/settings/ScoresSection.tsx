"use client";

import { setAsItStands } from "@/lib/localStore";
import { useAsItStands } from "@/hooks/useAsItStands";
import { CycleSetting } from "./CycleSetting";

/**
 * Whether the week being played counts before it's over: "Final" waits for Sleeper to make it official; "As it
 * stands" counts it as if it ended now — records, standings, streaks, head-to-heads and payouts.
 */
export function ScoresSection() {
  const asItStands = useAsItStands();
  return (
    <CycleSetting
      name="Scores"
      options={[
        { value: false, label: "Final" },
        { value: true, label: "As it stands" },
      ]}
      value={asItStands}
      onChange={setAsItStands}
    />
  );
}
