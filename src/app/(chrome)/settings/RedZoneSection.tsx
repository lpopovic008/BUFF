"use client";

import { setFullPlays } from "@/lib/localStore";
import { useFullPlays } from "@/hooks/useFullPlays";
import { CycleSetting } from "./CycleSetting";

/**
 * How the Red Zone describes a play: "Simple" says what each player did beside his name ("-1 yard rush"); "Full"
 * keeps ESPN's whole description under the play too.
 */
export function RedZoneSection() {
  const full = useFullPlays();
  return (
    <CycleSetting
      name="Red Zone"
      options={[
        { value: false, label: "Simple" },
        { value: true, label: "Full" },
      ]}
      value={full}
      onChange={setFullPlays}
    />
  );
}
