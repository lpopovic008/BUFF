"use client";

import { blurLayer, blurStepMask, blurStepStops, REFLECTION_BLUR_PX, REFLECTION_REACH_PX } from "@/lib/reflection";

/**
 * A reflection's copy blurred as every reflection is (see REFLECTION_BLUR_PX): sharp at its foot, more and more blurred
 * away from it, smoothly — drawn once for each step of its blur, each as blurred as its step, faded in and out across
 * it so that, added together, every point's steps make the whole of it. `reach`: how far down the floor the reflection
 * reaches (px), its blur that much less for a smaller one. For a copy turned over about its foot (`scaleY(-1)`), its
 * bottom on the floor.
 */
export function BlurredReflection({ reach = REFLECTION_REACH_PX, children }: { reach?: number; children: React.ReactNode }) {
  const scale = reach / REFLECTION_REACH_PX;
  return (
    <div className="relative" style={{ isolation: "isolate" }}>
      {REFLECTION_BLUR_PX.map((blur, k) => {
        const mask = blurStepMask(k, reach);
        return (
          <div
            key={k}
            aria-hidden
            className={k === 0 ? "" : "absolute inset-0"}
            style={{
              filter: blur > 0 ? `blur(${(blur * scale).toFixed(2)}px)` : undefined,
              maskImage: mask,
              WebkitMaskImage: mask,
              // Added to the steps under it, not laid over them: where two meet, their shares make the whole.
              mixBlendMode: k === 0 ? undefined : "plus-lighter",
            }}
          >
            {children}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The blur laid over a reflection already drawn (a list's copy, hanging down from the floor's surface at its box's
 * top): a layer for each step, each blurring what's under it a little more, coming in smoothly down from the one before
 * — `reach` px down.
 */
export function ReflectionBlurOverlay({ reach = REFLECTION_REACH_PX }: { reach?: number }) {
  return (
    <>
      {REFLECTION_BLUR_PX.slice(1).map((_, i) => {
        const { blur, mask } = blurLayer(i + 1, reach);
        const filter = `blur(${blur.toFixed(2)}px)`;
        return (
          <div
            key={i}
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
 * An SVG reflection blurred as every reflection is (see BlurredReflection): its content drawn once for each step of its
 * blur, each blurred as its step is and faded in and out across it, added together — the steps spread down from screen
 * y `top` (where it meets the floor) over `span` px (its height, or as far as it reaches). `id`: unique on the page,
 * for its filters and masks.
 */
export function SvgBlurredReflection({ id, top, span, children }: { id: string; top: number; span: number; children: React.ReactNode }) {
  const bottom = top + Math.max(1, span);
  return (
    <g style={{ isolation: "isolate" }}>
      <defs>
        {REFLECTION_BLUR_PX.map((blur, k) => (
          <g key={k}>
            <filter id={`${id}-blur${k}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation={blur / 2} />
            </filter>
            <linearGradient id={`${id}-band${k}-g`} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={bottom}>
              {blurStepStops(k).map((s, j) => (
                <stop key={j} offset={s.at} stopColor="white" stopOpacity={s.weight} />
              ))}
            </linearGradient>
            <mask id={`${id}-band${k}`} maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">
              <rect x="-100000" y="-100000" width="200000" height="200000" fill={`url(#${id}-band${k}-g)`} />
            </mask>
          </g>
        ))}
      </defs>
      {REFLECTION_BLUR_PX.map((blur, k) => (
        <g
          key={k}
          mask={`url(#${id}-band${k})`}
          filter={blur > 0 ? `url(#${id}-blur${k})` : undefined}
          style={k === 0 ? undefined : { mixBlendMode: "plus-lighter" }}
        >
          {children}
        </g>
      ))}
    </g>
  );
}
