"use client";

// A small window over the page — a site's sign-in, a how-to — floating as the app's lists do (see Dropdown), the page
// blurred behind it. Closed by its ×, by Escape, or by a tap outside it.

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "./Icon";
import { FLOAT_BACKDROP } from "./Dropdown";

export function Popup({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-page/40 p-4 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`${FLOAT_BACKDROP} flex max-h-[85svh] w-full max-w-sm animate-[dropdown_0.12s_ease-out] flex-col gap-3 overflow-y-auto border border-ink-primary/40 p-4`}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-ink-primary">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-ink-muted transition-colors hover:text-ink-primary">
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
