"use client";

import { useCountUp } from "@/hooks/useCountUp";

/**
 * A number shown counting up to `value` (see useCountUp) — from 0 when it's first shown, from where it was when it
 * changes — to `digits` places; held while `hold`.
 */
export function CountUp({ value, digits = 0, hold = false, from = 0 }: { value: number; digits?: number; hold?: boolean; from?: number }) {
  const shown = useCountUp(value, { from, hold });
  return <>{shown.toFixed(digits)}</>;
}
