"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useNFLState } from "@/hooks/useNFLState";
import { useCombinedRecord } from "@/hooks/useCombinedRecord";
import { appPages } from "@/components/TabBar";
import { useHeaderWeek } from "@/lib/header-week";
import { WeekPicker, weekLabel } from "@/components/WeekPicker";
import { setHeaderCenterSlot, setHeaderSlot, takeBackStep, useHeaderBare, useHeaderCenterTaken } from "@/lib/header-slot";
import { ChevronLeftIcon } from "@/components/ui/Icon";
import { litPlate, useProMember } from "@/lib/billing";
import { usePageViews } from "@/lib/page-views";

/**
 * The app's walkie-talkie on its own, no tile — in outline, in the text's color: antennas, push-to-talk button, a
 * screen up top and the speaker's lines below. Drawn on the app icon's own 1024 grid (public/icons), with its lines
 * thicker and one speaker line fewer so it holds up at the header's size. `filled` (you're home): the radio solid in
 * the text's color, its screen and speaker lines cut out of it in the page's. `neon` (a Commish Pro member's header):
 * drawn in the original neon's pink, cyan and green, top to bottom, in place of the text's color.
 */
export function Logo({ className, filled = false, neon = false }: { className?: string; filled?: boolean; neon?: boolean }) {
  const gradient = `logo-neon-${useId().replace(/:/g, "")}`;
  const ink = neon ? `url(#${gradient})` : "currentColor";
  const cut = filled ? "var(--page)" : ink;
  return (
    <svg
      viewBox="290 108 442 804"
      className={className}
      fill={filled ? ink : "none"}
      stroke={ink}
      strokeWidth={44}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {neon ? (
        // Across the whole drawing (not each line's own box: a straight line's is flat, and would take no color).
        <defs>
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="290" y1="108" x2="732" y2="912">
            <stop offset="0" stopColor="var(--pro-pink)" />
            <stop offset="0.5" stopColor="var(--pro-cyan)" />
            <stop offset="1" stopColor="var(--pro-green)" />
          </linearGradient>
        </defs>
      ) : null}
      <rect x="368" y="352" width="340" height="536" rx="56" />
      <path d="M436 352V166a35 35 0 0 1 70 0v186" />
      <path d="M590 352v-64a29 29 0 0 1 58 0v64" />
      <path d="M368 494h-26a28 28 0 0 0-28 28v92a28 28 0 0 0 28 28h26" />
      <rect x="428" y="412" width="220" height="160" rx="20" fill="none" stroke={cut} />
      <path d="M452 652h172M452 728h172M452 804h172" fill="none" stroke={cut} />
    </svg>
  );
}

// The header's square buttons, just their icons (the profile button, the back button).
const BARE_HEADER_BUTTON =
  "flex h-7 w-7 shrink-0 items-center justify-center text-ink-secondary transition-colors hover:text-ink-primary active:scale-90 disabled:opacity-30 disabled:hover:text-ink-secondary sm:h-9 sm:w-9";
// Your record's type, on the right (and its unseen copy sizing the logo's box on the left).
const RECORD_TEXT = "text-sm font-bold tabular-nums tracking-wide sm:text-lg";

/**
 * The page header, pinned to the top of the screen. It publishes its own
 * height as --header-h so whatever else sticks to the top (the phone league
 * ticker, the dashboard's columns) sits just beneath it.
 */
export function NavBar() {
  const phase = useNFLState();
  const record = useCombinedRecord();
  // A page showing a week of its own (the league page) makes the header's week its picker.
  const pickable = useHeaderWeek();
  const ref = useRef<HTMLElement>(null);
  // From tablet width up, the app's pages: Profile as an icon by your record, the rest as text tabs by the logo — the
  // logo itself home, filled in while you're there.
  const pathname = usePathname();
  const [profile, ...tabs] = appPages(pathname);
  // The page's own views, if it has any (the League's): named under its title.
  const pageViews = usePageViews();
  const viewsHere = !!pageViews && tabs.some((t) => t.active && t.href === pageViews.parent);
  const home = pathname === "/";
  // A page that's taken the header over (see header-slot.ts).
  const bare = useHeaderBare();
  // A page's leagues in the middle, from tablet width up (see useClaimHeaderCenter): the week over by your record.
  const centerTaken = useHeaderCenterTaken();
  const router = useRouter();
  // A Commish Pro member's header: the logo, the week and the page you're on in the neon's colors.
  const member = useProMember();

  // The week: the header's middle — or (`beside`) by your record on the right, set as it is.
  const week = (beside: boolean) =>
    phase.loaded && phase.label ? (
      <span className={`flex items-baseline ${beside ? "" : "justify-self-center"}`}>
        {pickable ? (
          <WeekPicker
            {...pickable}
            neon={member}
            compact={beside}
            // The NFL's own label ("Playoffs · Week 15") for the week it's in; else just the week.
            label={pickable.week === phase.week && pickable.week > 0 ? phase.label : weekLabel(pickable.week)}
          />
        ) : (
          <span className={`font-extrabold uppercase tracking-wide ${beside ? RECORD_TEXT : "text-lg sm:text-3xl"} ${member ? "pro-ink" : "text-ink-primary"}`}>{phase.label}</span>
        )}
      </span>
    ) : beside ? null : (
      <span />
    );

  // A page's leagues in the middle (from tablet width up): centred on the header, and no wider than leaves clear the
  // wider of its two sides — the logo, the tabs and any page's views under them; the week, your record and the
  // profile button — so a long name is cut short before it reaches either.
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  const [left, setLeft] = useState<HTMLDivElement | null>(null);
  const [right, setRight] = useState<HTMLDivElement | null>(null);
  const [centerMax, setCenterMax] = useState<number | null>(null);
  useEffect(() => {
    if (!centerTaken || !row || !left || !right) return;
    const measure = () => {
      const box = row.getBoundingClientRect();
      // (The views' row hangs out of the tabs' box: reach as far as it does.)
      const leftEnd = Math.max(left.getBoundingClientRect().right, ...[...left.querySelectorAll("[role=group]")].map((g) => g.getBoundingClientRect().right));
      const side = Math.max(leftEnd - box.left, box.right - right.getBoundingClientRect().left) + 16;
      setCenterMax(Math.max(0, box.width - 2 * side));
    };
    measure();
    const watch = new ResizeObserver(measure);
    [row, left, right].forEach((el) => watch.observe(el));
    const late = window.setTimeout(measure, 350);
    return () => {
      watch.disconnect();
      window.clearTimeout(late);
    };
  }, [centerTaken, row, left, right, viewsHere, pageViews?.active]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const publish = () => document.documentElement.style.setProperty("--header-h", `${el.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    // Padded down by the safe area, so on a phone its background fills the strip around the camera and
    // its contents start just under it — and no lower: a little less padding of its own on a phone.
    <header ref={ref} className="sticky top-0 z-50 border-b border-border bg-page/70 pt-[env(safe-area-inset-top)] backdrop-blur-[3px]">
      {bare ? (
        // Cleared by the page: back on the left, the page's own content in the middle, the app's icon (home) on the
        // right — the ends as wide as each other, so the middle's centred on the screen; the icon centred in a box the
        // back button's size, so the two sit as far in from their edges.
        <div className="relative grid grid-cols-[2.25rem_minmax(0,1fr)_2.25rem] items-center gap-2 px-4 py-2 sm:px-6 sm:py-3 md:px-1">
          <button
            type="button"
            aria-label="Back"
            title="Back"
            // One step back: what's open last closed (a player's card, a floor's panel…, see useBackStep) — with nothing
            // open, back where you came from, or, with nowhere to go back to (opened from a link), home.
            onClick={() => {
              if (takeBackStep()) return;
              if (window.history.length > 1) router.back();
              else router.push("/");
            }}
            className={BARE_HEADER_BUTTON}
          >
            <ChevronLeftIcon width={18} height={18} />
          </button>
          <div ref={setHeaderSlot} className="min-w-0" />
          <Link
            href="/"
            aria-label="Commi$h — home"
            title="Commi$h"
            className="flex h-7 w-7 items-center justify-center justify-self-end text-ink-primary transition-transform active:scale-90 sm:h-9 sm:w-9"
          >
            <Logo className="block h-7 sm:h-9" filled={home} neon={member} />
          </Link>
        </div>
      ) : (
      <>
      {/* The week centered — unless one side's too wide for that (the page tabs beside a long week, on a tablet), then just clear of it. */}
      <div ref={setRow} className="relative grid grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-2 px-4 py-2 sm:gap-3 sm:px-6 sm:py-3 md:px-1">
        {/* The app's icon, home (filled in while you're there) — and from tablet width up the other pages as text tabs,
            the one you're on lit like a map tag. (Back and forward sit just under the header: see HistoryButtons.) */}
        <div ref={setLeft} className="flex min-w-0 items-center gap-2 justify-self-start sm:gap-3 md:gap-0">
          {/* On a phone, centred in a box as wide as your record on the right (a copy of it, unseen), so the two sit
              mirrored, each centred as far in from its edge. From tablet width up, in a box the size of the profile
              button, halfway between the screen's edge and the first tab's word (past the tab's own padding). */}
          <Link
            href="/"
            aria-label="Commi$h — home"
            title="Commi$h"
            aria-current={home ? "page" : undefined}
            className="shrink-0 text-ink-primary transition-transform active:scale-90 max-md:grid max-md:place-items-center md:ml-1 md:mr-0.5 md:flex md:h-9 md:w-9 md:items-center md:justify-center lg:ml-3 lg:mr-2.5"
          >
            {record ? (
              <span aria-hidden className={`invisible ${RECORD_TEXT} [grid-area:1/1] md:hidden`}>
                {record}
              </span>
            ) : null}
            <Logo className="block h-7 [grid-area:1/1] sm:h-9" filled={home} neon={member} />
          </Link>
          {/* (On a page with views of its own — the League's — the titles up a little, its views named in a row under
              its title, branching from it: see PageViews. The header no taller for them.) */}
          <nav
            aria-label="Pages"
            className={`flex items-center gap-1 transition-transform duration-300 ease-out max-md:hidden lg:gap-2 ${viewsHere ? "-translate-y-2" : ""}`}
          >
            {tabs.map((tab) => (
              <span key={tab.href} className="relative">
                <Link
                  href={tab.href}
                  aria-current={tab.active ? "page" : undefined}
                  className={`block px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide transition-colors lg:text-sm ${
                    tab.active ? litPlate(member) : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {tab.label}
                </Link>
                {tab.active && viewsHere && pageViews ? (
                  <span
                    role="group"
                    aria-label={`${tab.label}: views`}
                    className="absolute left-1.5 top-full mt-1 flex animate-[fade-in_0.3s_ease-out] items-center gap-2.5 whitespace-nowrap border-l border-ink-primary/40 pl-2 lg:gap-3"
                  >
                    {pageViews.views.map((v) => {
                      const up = pageViews.active === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          aria-current={up ? "page" : undefined}
                          onClick={() => pageViews.pick(v.id)}
                          className={`text-[0.5625rem] font-bold uppercase leading-none tracking-wide transition-colors lg:text-[0.625rem] ${
                            up ? `${member ? "pro-ink" : "text-ink-primary"} underline decoration-2 underline-offset-[3px]` : "text-ink-muted hover:text-ink-primary"
                          }`}
                        >
                          {v.label}
                        </button>
                      );
                    })}
                  </span>
                ) : null}
              </span>
            ))}
          </nav>
        </div>

        {centerTaken ? (
          // The page's leagues (see useClaimHeaderCenter): the one shown named here, to swipe or pick another — centred
          // on the header itself, as wide as its name up to what both sides leave clear (see centerMax).
          <>
            <span />
            <div
              ref={setHeaderCenterSlot}
              className="absolute left-1/2 top-1/2 min-w-0 -translate-x-1/2 -translate-y-1/2"
              style={{ maxWidth: centerMax ?? undefined, visibility: centerMax === null ? "hidden" : undefined }}
            />
          </>
        ) : (
          week(false)
        )}

        {/* From tablet width up, the profile button's icon halfway between your record and the screen's edge. */}
        <div ref={setRight} className="flex items-center justify-self-end gap-2 sm:gap-4 md:gap-2.5">
          {/* The week, beside your record, while the middle's a page's leagues. */}
          {centerTaken ? week(true) : null}
          {/* Your record across the leagues you show (those hidden in Settings left out). */}
          {record ? <span className={`${RECORD_TEXT} text-ink-primary`}>{record}</span> : null}
          <Link
            href={profile.href}
            aria-label={profile.label}
            title={profile.label}
            aria-current={profile.active ? "page" : undefined}
            // On a phone it's in the tab bar along the bottom (see TabBar).
            // Lit like the tabs: a snug square of the tag color right around the icon, in the tag's ink — not the whole
            // button, nor its icon left in the bare button's grey.
            className={`${BARE_HEADER_BUTTON} max-md:hidden md:mr-1.5 [-webkit-tap-highlight-color:transparent]`}
          >
            <span className={`flex items-center justify-center p-1 ${profile.active ? litPlate(member) : ""}`}>
              <profile.icon width={18} height={18} />
            </span>
          </Link>
        </div>
      </div>
      </>
      )}
    </header>
  );
}
