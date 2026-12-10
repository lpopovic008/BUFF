"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_PALETTE,
  ThemePreference,
  getShownPalette,
  getThemePreference,
  setThemePreference,
  subscribeThemePreference,
} from "@/lib/theme";
import { playSound, setSoundOn, setSoundVolume, soundOn, soundVolume, subscribeSound, unlockSound } from "@/lib/sound";
import { CycleSetting } from "./CycleSetting";

/** Light / dark / match-the-OS — for the app's own look (the others are light or dark of their own, see Theme), and the
 * app's sounds (see sound.ts): on or off, and how loud. Each applies instantly and is remembered on this device. */
export function AppearanceSection() {
  // null during the static prerender, where there's no localStorage to read.
  const preference = useSyncExternalStore(subscribeThemePreference, getThemePreference, () => null);
  const palette = useSyncExternalStore(subscribeThemePreference, getShownPalette, () => DEFAULT_PALETTE);
  return (
    <div className="flex flex-col gap-3">
      {palette === DEFAULT_PALETTE ? (
        <CycleSetting<ThemePreference>
          name="Appearance"
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          value={preference}
          onChange={setThemePreference}
        />
      ) : null}
      <SoundControls />
    </div>
  );
}

/** The app's sounds: on or off, and how loud — a slider ticking as it moves, higher the louder. */
function SoundControls() {
  const on = useSyncExternalStore(subscribeSound, soundOn, () => null);
  const volume = useSyncExternalStore(subscribeSound, soundVolume, () => null);
  if (on === null || volume === null) return null;
  return (
    <>
      <CycleSetting
        name="Sounds"
        options={[
          { value: true, label: "On" },
          { value: false, label: "Off" },
        ]}
        value={on}
        // (Turning them on is heard: the sound it makes once it's on.)
        sound="none"
        onChange={(value) => {
          unlockSound();
          setSoundOn(value);
          if (value) playSound("confirm");
        }}
      />
      {on ? (
        <label className="flex items-center justify-between gap-3 text-xs font-bold uppercase tracking-wide text-ink-primary">
          Volume
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(volume * 100)}
            onChange={(e) => {
              const v = Number(e.target.value) / 100;
              unlockSound();
              setSoundVolume(v);
              playSound("tick", { pitch: 0.6 + v });
            }}
            aria-label="Volume"
            className="w-32 accent-[var(--ink-primary)]"
          />
        </label>
      ) : null}
    </>
  );
}
