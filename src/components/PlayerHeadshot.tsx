"use client";

import { useState } from "react";
import { playerHeadshotUrl } from "@/lib/sleeper";

/** Sleeper's player-photo CDN, the photo on whatever's behind it (no fill of its own, so it sits in a shaded room as it does on a card). Not every player has a real photo, so a failed load falls back to a faint circle rather than a broken-image icon. `size` is in px at the base 16px root, applied as rem so it scales with the app's fluid root size — or, `sizeClass` instead, sized by classes (to change with the screen). Round, or `square`: the biggest square that fits inside the round one, cut from it — the photo at the same scale, the square its width over √2, centered where the circle was — `domed`, with a half circle as wide as it on its top edge, so no one's head is cut off. */
export function PlayerHeadshot({
  playerId,
  size = 40,
  sizeClass,
  square = false,
  domed = false,
}: {
  playerId: string;
  size?: number;
  sizeClass?: string;
  square?: boolean;
  domed?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const dim = `${size / 16}rem`;
  const sized = sizeClass ? { className: sizeClass } : { style: { width: dim, height: dim } };
  if (failed) {
    return <span className={`shrink-0 bg-[color-mix(in_srgb,var(--ink-primary)_6%,transparent)] ${square ? "" : "rounded-full"} ${sizeClass ?? ""}`} style={sized.style} aria-hidden />;
  }
  if (square) {
    // The circle's box kept, so nothing around it moves; the square inset 14.645% (half of 1 − 1/√2) from each
    // edge, and the photo inside it at the circle's own size and place.
    return (
      <span className={`relative shrink-0 ${sizeClass ?? ""}`} style={sized.style}>
        <span className="absolute inset-[14.645%] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={playerHeadshotUrl(playerId)}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className="absolute -left-[20.711%] -top-[20.711%] h-[141.421%] w-[141.421%] max-w-none object-cover"
          />
        </span>
        {domed ? (
          // The dome: the top half of a circle as wide as the square (70.711% of the box), its middle on the square's
          // top edge — so from 20.711% above the box down to the square — showing the same photo at the same place
          // (the box's corner 20.711% left of the circle and 29.289% down it, in the circle's own width).
          <span className="absolute left-[14.645%] top-[-20.711%] h-[35.355%] w-[70.711%] overflow-hidden" aria-hidden>
            <span className="absolute left-0 top-0 h-[200%] w-full overflow-hidden rounded-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={playerHeadshotUrl(playerId)}
                alt=""
                loading="lazy"
                className="absolute -left-[20.711%] top-[29.289%] h-[141.421%] w-[141.421%] max-w-none object-cover"
              />
            </span>
          </span>
        ) : null}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={playerHeadshotUrl(playerId)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full object-cover ${sizeClass ?? ""}`}
      style={sized.style}
    />
  );
}
