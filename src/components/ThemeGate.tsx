"use client";

import { useEffect } from "react";
import { useProAccess } from "@/lib/billing";
import { allowPalettes } from "@/lib/theme";

/** Keeps the app in its own look for one without Commish Pro (the others are Pro's, see pro.ts), once that's known. */
export function ThemeGate() {
  const { pro, loaded } = useProAccess();
  useEffect(() => {
    if (loaded) allowPalettes(pro);
  }, [pro, loaded]);
  return null;
}
