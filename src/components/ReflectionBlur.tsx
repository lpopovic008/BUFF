"use client";

import { blurBandMask, blurBandStops, REFLECTION_BLUR_PX, REFLECTION_REACH_PX } from "@/lib/reflection";

/**
 * A reflection's copy blurred as every reflection is (see REFLECTION_BLUR_PX): sharp at its foot, more and more blurred
 * away from it — drawn once for each band, each as blurred as its band is, shown only across that band. `reach`: how
 * far down the floor the reflection reaches (px), its blur that much less for a smaller one. For a copy turned over
 * about its foot (`scaleY(-1)`), its bottom on the floor.
 */
export function BlurredReflection({ reach = REFLECTION_REACH_PX, children }: { reach?: number; children: React.ReactNode }) {
  const scale = reach / REFLECTION_REACH_PX;
  return (
    <div className="relative">
      {REFLECTION_BLUR_PX.map((blur, k) => {
        const mask = blurBandMask(k, reach);
        return (
          <div
            key={k}
            aria-hidden
            className={k === 0 ? "" : "absolute inset-0"}
            style={{ filter: blur > 0 ? `blur(${(blur * scale).toFixed(2)}px)` : undefined, maskImage: mask, WebkitMaskImage: mask }}
          >
            {children}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The bands' blur laid over a reflection already drawn (a list's copy, hanging down from the floor's surface at its
 * box's top): each band blurring what's under it, as much as it's blurred — `reach` px down.
 */
export function ReflectionBlurOverlay({ reach = REFLECTION_REACH_PX }: { reach?: number }) {
  return (
    <>
      {REFLECTION_BLUR_PX.map((blur, k) => {
        if (blur === 0) return null;
        const mask = blurBandMask(k, reach, "to bottom");
        const filter = `blur(${blur}px)`;
        return (
          <div
            key={k}
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ backdropFilter: filter, WebkitBackdropFilter: filter, maskImage: mask, WebkitMaskImage: mask }}
          />
        );
      })}
    </>
  );
}

/**
 * An SVG reflection blurred as every reflection is (see REFLECTION_BLUR_PX): its content drawn once for each band, each
 * blurred as its band is and shown only across it — the bands spread down from screen y `top` (where it meets the
 * floor) over `span` px (its height, or as far as it reaches). `id`: unique on the page, for its filters and masks.
 */
export function SvgBlurredReflection({ id, top, span, children }: { id: string; top: number; span: number; children: React.ReactNode }) {
  const bottom = top + Math.max(1, span);
  return (
    <>
      <defs>
        {REFLECTION_BLUR_PX.map((blur, k) => (
          <g key={k}>
            <filter id={`${id}-blur${k}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation={blur / 2} />
            </filter>
            <linearGradient id={`${id}-band${k}-g`} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={bottom}>
              {blurBandStops(k).map((s, j) => (
                <stop key={j} offset={s.offset} stopColor="white" stopOpacity={s.opacity} />
              ))}
            </linearGradient>
            <mask id={`${id}-band${k}`} maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">
              <rect x="-100000" y="-100000" width="200000" height="200000" fill={`url(#${id}-band${k}-g)`} />
            </mask>
          </g>
        ))}
      </defs>
      {REFLECTION_BLUR_PX.map((blur, k) => (
        <g key={k} mask={`url(#${id}-band${k})`} filter={blur > 0 ? `url(#${id}-blur${k})` : undefined}>
          {children}
        </g>
      ))}
    </>
  );
}
