"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, LeagueRoomIcon, SwapIcon, TrendIcon, UserIcon } from "@/components/ui/Icon";
import { useProMember } from "@/lib/billing";
import { NEON_STOPS } from "@/lib/neon";
import { PageViews, usePageViews } from "@/lib/page-views";

/**
 * The app's pages, in order, and whether each is the one at `pathname` — the phone's tab bar and the header's tabs
 * alike. Home among them (`home`) only in the phone's tab bar: in the header, the logo's home.
 */
export function appPages(pathname: string, home = false) {
  const at = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  return [
    { href: "/settings", label: "Profile & settings", icon: UserIcon, active: at("/settings") },
    { href: "/league", label: "League", icon: LeagueRoomIcon, active: at("/league") || at("/team") },
    ...(home ? [{ href: "/", label: "Home", icon: HomeIcon, active: pathname === "/" }] : []),
    { href: "/values", label: "Values", icon: TrendIcon, active: at("/values") },
    { href: "/monitor", label: "Trades", icon: SwapIcon, active: at("/monitor") },
  ];
}

/** The pages standing in the room, whose floor runs right under the tab bar to the screen's bottom. */
const ROOM_PAGES = new Set(["/", "/league", "/values", "/monitor", "/settings"]);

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
 * On a phone, the app's pages along the bottom of the screen: Profile & settings,
 * League, Home, Values and Trades — wider, the header has them (see NavBar), Home
 * there the logo. On a page with views of its own (the League's, the Trades', see
 * PageViews), the page's own icon stands for the view it opens on, and the others rise
 * out of it into a pill floating just above the bar, centered over it (kept on the
 * screen) — the one that's up grown as a page is.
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
  return (
    <nav
      ref={ref}
      aria-label="Pages"
      // Its background down to the screen's bottom edge, its row of buttons sitting down on the phone's home indicator:
      // only the room the indicator takes left under them — its top's 13px up an iPhone's 34px safe area, and the
      // icons' bottoms (centered in their 44px row) 7px above that, so the row's bottom is 9px up: the safe area less
      // 25px (none on a phone without one). No line along its top; on the pages standing in the room (ROOM_PAGES),
      // nothing behind it at all — the room's floor right under its buttons.
      className={`fixed inset-x-0 bottom-0 z-50 pb-[max(0px,calc(env(safe-area-inset-bottom)-25px))] [transform:translateZ(0)] md:hidden ${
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
      <div className="flex h-11">
        {tabs.map(({ href, label, icon: Icon, active }) => {
          const sub = active && pageViews?.parent === href ? pageViews : null;
          if (!sub) {
            return (
              <Link key={href} href={href} aria-label={label} title={label} aria-current={active ? "page" : undefined} className={tabClass(active)}>
                <span className={iconClass(active)}>
                  <Icon width={22} height={22} {...neon(active)} />
                </span>
              </Link>
            );
          }
          const own = sub.views[0];
          const ownUp = sub.active === own.id;
          return (
            // The page's own button, its other views floating over it.
            <div key={href} role="group" aria-label={`${label}: views`} className="relative flex h-full min-w-0 flex-1">
              <Link
                href={href}
                aria-label={`${label}: ${own.label}`}
                title={own.label}
                aria-current={ownUp ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  sub.pick(own.id);
                }}
                // (In full ink while one of its views is up, though it's not grown: it's still the page you're on.)
                className={`${tabClass(ownUp)} ${ownUp ? "" : "!text-ink-primary"}`}
              >
                <span className={iconClass(ownUp)}>
                  <Icon width={22} height={22} {...neon(ownUp)} />
                </span>
              </Link>
              <ViewsAbove sub={sub} neon={neon} />
            </div>
          );
        })}
      </div>
    </nav>
  );
}

/** Room kept between the floating views and the screen's sides (px). */
const SIDE_GAP = 8;

/**
 * A page's other views (all but its own, which its button in the bar stands for), in a pill floating just above the
 * bar, centered over that button — slid in from a side of the screen as far as it has to be to stay on it — each
 * rising out of the button in turn.
 */
function ViewsAbove({ sub, neon }: { sub: PageViews; neon: (on: boolean) => { stroke?: string } }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const count = sub.views.length;
  useLayoutEffect(() => {
    const el = ref.current;
    const anchor = el?.parentElement;
    if (!el || !anchor) return;
    const place = () => {
      const at = anchor.getBoundingClientRect();
      const width = el.offsetWidth;
      const left = at.left + at.width / 2 - width / 2;
      const fit = Math.min(Math.max(left, SIDE_GAP), window.innerWidth - SIDE_GAP - width);
      setShift(fit - left);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [count]);
  return (
    <div
      ref={ref}
      className="absolute bottom-full left-1/2 mb-1.5 flex h-11 rounded-full border border-ink-primary/25 bg-page/70 px-1 backdrop-blur-[3px]"
      style={{ transform: `translateX(calc(-50% + ${shift}px))` }}
    >
      {sub.views.slice(1).map((v, k) => {
        const up = sub.active === v.id;
        return (
          <button
            key={v.id}
            type="button"
            aria-label={v.label}
            title={v.label}
            aria-current={up ? "page" : undefined}
            onClick={() => sub.pick(v.id)}
            className={`${tabClass(up)} w-11 flex-none animate-[tab-rise_0.35s_ease-out_both] motion-reduce:animate-none`}
            // (Each a moment after the one before, rising out of the page's button.)
            style={{ animationDelay: `${k * 45}ms` }}
          >
            <span className={iconClass(up)}>
              <v.icon width={19} height={19} {...neon(up)} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
