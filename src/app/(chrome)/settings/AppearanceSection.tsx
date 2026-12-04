"use client";

import { useSyncExternalStore } from "react";
import { ThemePreference, getThemePreference, setThemePreference, subscribeThemePreference } from "@/lib/theme";
import { playSound, setSoundOn, setSoundVolume, soundOn, soundVolume, subscribeSound, unlockSound } from "@/lib/sound";

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Light / dark / match-the-OS switch, and the app's sounds (see sound.ts): on or off, and how loud. Each applies
 * instantly and is remembered on this device. */
export function AppearanceSection() {
  // null during the static prerender, where there's no localStorage to read.
  const preference = useSyncExternalStore(subscribeThemePreference, getThemePreference, () => null);

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Theme" className="flex w-fit">
        {OPTIONS.map(({ value, label }) => {
          const active = preference === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setThemePreference(value)}
              className={`${SEGMENT} ${active ? SEGMENT_ON : SEGMENT_OFF}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <SoundControls />
    </div>
  );
}

const SEGMENT = "-ml-px border px-4 py-1.5 text-sm font-medium transition-colors first:ml-0";
const SEGMENT_ON = "relative border-[var(--map-tag)] bg-[var(--map-tag)] text-[var(--map-tag-ink)]";
const SEGMENT_OFF = "border-border text-ink-secondary hover:bg-page hover:text-ink-primary";

/** The app's sounds: on or off, and how loud — a slider ticking as it moves, higher the louder. */
function SoundControls() {
  const on = useSyncExternalStore(subscribeSound, soundOn, () => null);
  const volume = useSyncExternalStore(subscribeSound, soundVolume, () => null);
  if (on === null || volume === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="radiogroup" aria-label="Sounds" className="flex w-fit">
        {[
          { value: true, label: "Sounds on" },
          { value: false, label: "Off" },
        ].map(({ value, label }) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={on === value}
            // (Turning them on is heard: the sound it makes once it's on.)
            data-sound="none"
            onClick={() => {
              unlockSound();
              setSoundOn(value);
              if (value) playSound("confirm");
            }}
            className={`${SEGMENT} ${on === value ? SEGMENT_ON : SEGMENT_OFF}`}
          >
            {label}
          </button>
        ))}
      </div>
      {on ? (
        <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-secondary">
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
    </div>
  );
}
