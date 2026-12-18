"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BracketIcon, HomeIcon, LeagueRoomIcon, SwapIcon, TrendIcon, UserIcon } from "@/components/ui/Icon";
import { useProMember } from "@/lib/billing";
import { NEON_STOPS } from "@/lib/neon";
import { PageViews, usePageViews } from "@/lib/page-views";

/** Profile & settings: from tablet width up and on a phone alike, a button at the header's right (see NavBar). */
export function profilePage(pathname: string) {
  return { href: "/settings", label: "Profile & settings", icon: UserIcon, active: pathname === "/settings" || pathname.startsWith("/settings/") };
}

/**
 * The app's pages, in order, and whether each is the one at `pathname` — the phone's tab bar (`home`: Home among them)
 * and, Home left out, the header's tabs from tablet width up, where the logo's home.
 */
export function appPages(pathname: string, home = false) {
  const at = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  return [
    { href: "/bracket", label: "Bracket", icon: BracketIcon, active: at("/bracket") },
    { href: "/league", label: "League", icon: LeagueRoomIcon, active: at("/league") || at("/team") },
    ...(home ? [{ href: "/", label: "Home", icon: HomeIcon, active: pathname === "/" }] : []),
    { href: "/values", label: "Values", icon: TrendIcon, active: at("/values") },
    { href: "/monitor", label: "Trades", icon: SwapIcon, active: at("/monitor") },
  ];
}

/** The pages standing in the room, whose floor runs right under the tab bar to the screen's bottom. */
const ROOM_PAGES = new Set(["/", "/league", "/values", "/monitor", "/settings", "/bracket"]);

// Each button is its whole column of the bar, to tap — not lit, nor, tapped, given the phone's own grey flash over the
// column. The one you're on is told by its icon alone: grown well into the room its column has round it, and drawn in
// the neon (pink to cyan to green, corner to corner) for a Commish Pro member, in the ink at full strength for anyone
// else.
const tabClass = (active: boolean) =>
  `relative flex h-full min-w-0 flex-1 items-center justify-center transition-colors [-webkit-tap-highlight-color:transparent] ${
    active ? "text-ink-primary" : "text-ink-secondary hover:text-ink-primary active:scale-90"
  }`;
const iconClass = (active: boolean) =>
  `flex items-center justify-center transition-transform duration-200 ease-out motion-reduce:transition-none ${active ? "scale-[1.65]" : ""}`;
/** The neon an icon's drawn in (see tabClass): across its 20-unit box, corner to corner. */
const NEON_ID = "tabbar-neon";

/**
 * On a phone, the app's pages along the bottom of the screen: the Bracket Challenge,
 * League, Home, Values and Trades — wider, the header has them (see NavBar), Home
 * there the logo. (Profile & settings is at the header's right, on a phone too.) On a page with views of its own (the League's, the Trades', see
 * PageViews), its button fans its other views out over it in a straight row (see
 * ViewFan) — at once when it's gone to, and at a press when it's up; pressed again, it
 * puts up the view it opens on, and a view picked from the fan is put up, the fan
 * folding back into the button either way — the view picked then standing in the
 * button, its icon in the page's place.
 * It publishes its height as --tabbar-h, so the page leaves room for it under its end.
 */
export function TabBar() {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  const member = useProMember();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    const publish = () => root.setProperty("--tabbar-h", `${el.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty("--tabbar-h");
    };
  }, []);

  const tabs = appPages(pathname, true);
  const pageViews = usePageViews();
  const neon = (on: boolean) => (on && member ? { stroke: `url(#${NEON_ID})` } : {});
  // The page whose views are fanned out over its button, if any — and the one to fan out once it's up, gone to from
  // another page by its button.
  const [fan, setFan] = useState<string | null>(null);
  const [fanOnArrival, setFanOnArrival] = useState<string | null>(null);
  useEffect(() => {
    if (!fanOnArrival || pageViews?.parent !== fanOnArrival) return;
    queueMicrotask(() => {
      setFan(fanOnArrival);
      setFanOnArrival(null);
    });
  }, [pageViews, fanOnArrival]);
  // Folded away by a press anywhere off the bar, or Escape, and on leaving the page.
  useEffect(() => {
    if (!fan) return;
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setFan(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFan(null);
    };
    document.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", key);
    };
  }, [fan]);
  const fanShown = fan !== null && pageViews?.parent === fan ? fan : null;
  return (
    <nav
      ref={ref}
      aria-label="Pages"
      // Its background down to the screen's bottom edge, its row of buttons sitting above the phone's home indicator,
      // as far above it as it is above the screen's bottom, 8px: the indicator's top is 13px up an iPhone's 34px safe
      // area, so the row's bottom is 21px up — the safe area less 13px (none on a phone without one). No line along its
      // top; on the pages standing in the room (ROOM_PAGES), nothing behind it at all — the room's floor right under its buttons.
      className={`fixed inset-x-0 bottom-0 z-50 pb-[max(0px,calc(env(safe-area-inset-bottom)-13px))] [transform:translateZ(0)] md:hidden ${
        ROOM_PAGES.has(pathname) ? "" : "bg-page/95 backdrop-blur"
      }`}
    >
      {member ? (
        <svg aria-hidden width={0} height={0} className="absolute">
          <defs>
            <linearGradient id={NEON_ID} gradientUnits="userSpaceOnUse" x1={2} y1={2} x2={18} y2={18}>
              {NEON_STOPS.map((s) => (
                <stop key={s.offset} offset={s.offset} stopColor={s.color} />
              ))}
            </linearGradient>
          </defs>
        </svg>
      ) : null}
      {/* The buttons spread evenly across the screen. */}
      <div className="flex h-16">
        {tabs.map(({ href, label, icon: Icon, active }) => {
          const sub = active && pageViews?.parent === href ? pageViews : null;
          const fanOpen = sub !== null && fanShown === href;
          // A view picked from its fan stands in its button once the fan's folded away; the page's own icon otherwise (and
          // while it's out, when a press of it puts up the view it opens on).
          const picked = sub && !fanOpen && sub.active !== sub.views[0].id ? sub.views.find((v) => v.id === sub.active) : undefined;
          const Shown = picked?.icon ?? Icon;
          return (
            <div key={href} className="relative flex h-full min-w-0 flex-1">
              <Link
                href={href}
                aria-label={picked ? `${label}: ${picked.label}` : label}
                title={picked ? picked.label : label}
                aria-current={active ? "page" : undefined}
                aria-expanded={sub ? fanOpen : undefined}
                onClick={(e) => {
                  if (sub) {
                    // On the page already: its views fanned out — or, fanned out, the view it opens on, and folded away.
                    e.preventDefault();
                    if (fanOpen) {
                      sub.pick(sub.views[0].id);
                      setFan(null);
                    } else setFan(href);
                  } else if (!active) {
                    // Off to it: its views fanned out once it's up, if it has any.
                    setFanOnArrival(href);
                  }
                }}
                className={tabClass(active)}
              >
                <span className={iconClass(active)}>
                  <Shown width={22} height={22} {...neon(active)} />
                </span>
              </Link>
              {sub ? <ViewFan views={sub} open={fanOpen} onPicked={() => setFan(null)} neon={neon} /> : null}
            </div>
          );
        })}
      </div>
    </nav>
  );
}

/** How far up over its button's middle a fan's row of views stands (px), and how far apart they stand (middle to
 * middle): their icons close, not touching. */
const FAN_LIFT = 58;
const FAN_GAP = 40;
/** Room kept between a view's middle and the screen's side (px). */
const FAN_SIDE = 26;
/** How far the bubble round the row reaches past its end views' middles, and how tall it is (px). */
const FAN_PAD = 22;
const FAN_TALL = 44;
/** How long after the one before each view shoots out (ms), and how long it takes. */
const FAN_STAGGER = 35;
const FAN_MS = 170;

/** How far across from its button's middle each of `count` views stands, for a button whose middle is `cx` across a
 * screen `width` wide: FAN_GAP apart in a straight row, centred over the button as far as staying on the screen lets
 * it be (squeezed together, if they'd not fit). */
function fanOffsets(count: number, cx: number, width: number): number[] {
  const room = Math.max(0, width - 2 * FAN_SIDE);
  const gap = count > 1 ? Math.min(FAN_GAP, room / (count - 1)) : 0;
  const span = gap * (count - 1);
  const left = Math.min(Math.max(cx - span / 2, FAN_SIDE), width - FAN_SIDE - span);
  return Array.from({ length: count }, (_, k) => left + gap * k - cx);
}

/**
 * A page's other views (all but the one it opens on, which its button stands for), fanned out over its button in a
 * straight row when `open`, in one bubble round them — each shooting out of the button in turn, very quickly — and
 * folded back into it, all at once, when not. The one that's up drawn in full ink.
 */
function ViewFan({
  views,
  open,
  onPicked,
  neon,
}: {
  views: PageViews;
  open: boolean;
  onPicked: () => void;
  neon: (on: boolean) => { stroke?: string };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ cx: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const anchor = ref.current?.parentElement;
    if (!anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      setAt({ cx: r.left + r.width / 2, width: window.innerWidth });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);
  const others = views.views.slice(1);
  const offsets = at ? fanOffsets(others.length, at.cx, at.width) : others.map((_, k) => (k - (others.length - 1) / 2) * FAN_GAP);
  // The bubble round them all, from its button's middle: as long as the row, round at its ends.
  const bubble =
    others.length > 0
      ? { left: offsets[0] - FAN_PAD, top: -FAN_LIFT - FAN_TALL / 2, width: offsets[others.length - 1] - offsets[0] + 2 * FAN_PAD, height: FAN_TALL }
      : null;
  return (
    <div ref={ref} role="group" aria-label="Views" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      {/* All of them in one bubble, a straight one: the bar's glass, blurring what's behind — growing out of the button
          with them, and back into it. */}
      {bubble ? (
        <div
          aria-hidden
          className={`absolute rounded-full border border-ink-primary/25 bg-page/70 backdrop-blur-[3px] transition-[transform,opacity] ease-out motion-reduce:transition-none ${open ? "opacity-100" : "opacity-0"}`}
          style={{
            ...bubble,
            transformOrigin: `${-bubble.left}px ${-bubble.top}px`,
            transform: open ? "none" : "scale(0.3)",
            transitionDuration: `${open ? FAN_MS + FAN_STAGGER * (others.length - 1) : FAN_MS * 0.8}ms`,
          }}
        />
      ) : null}
      {others.map((v, k) => {
        const up = views.active === v.id;
        const [dx, dy] = [offsets[k], -FAN_LIFT];
        return (
          <button
            key={v.id}
            type="button"
            aria-label={v.label}
            title={v.label}
            aria-current={up ? "page" : undefined}
            tabIndex={open ? 0 : -1}
            aria-hidden={!open}
            onClick={() => {
              views.pick(v.id);
              onPicked();
            }}
            // Just its icon, in the bubble they share, set off from whatever's behind by a halo of the page's color.
            className={`absolute left-0 top-0 flex h-9 w-9 items-center justify-center transition-[transform,opacity] ease-out [-webkit-tap-highlight-color:transparent] [filter:drop-shadow(0_0_2px_var(--page))_drop-shadow(0_0_4px_var(--page))] motion-reduce:transition-none ${
              open ? "pointer-events-auto opacity-100" : "opacity-0"
            } ${up ? "text-ink-primary" : "text-ink-secondary"}`}
            style={{
              transform: open ? `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))` : "translate(-50%, -50%) scale(0.3)",
              transitionDuration: `${open ? FAN_MS : FAN_MS * 0.8}ms`,
              // Out one at a time, in order; back in all together.
              transitionDelay: open ? `${k * FAN_STAGGER}ms` : "0ms",
            }}
          >
            <span className={`flex transition-transform ${up ? "scale-125" : ""}`}>
              <v.icon width={20} height={20} {...neon(up)} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
