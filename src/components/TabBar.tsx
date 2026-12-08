"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, LeagueRoomIcon, SwapIcon, TrendIcon, UserIcon } from "@/components/ui/Icon";
import { useProMember } from "@/lib/billing";
import { NEON_STOPS } from "@/lib/neon";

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
// column. The one you're on is told by its icon alone: grown into the room its column has round it, and drawn in the
// neon (pink to cyan to green, corner to corner) for a Commish Pro member, in the ink at full strength for anyone else.
const tabClass = (active: boolean) =>
  `flex h-full items-center justify-center transition-colors [-webkit-tap-highlight-color:transparent] ${active ? "text-ink-primary" : "text-ink-secondary hover:text-ink-primary active:scale-90"}`;
const iconClass = (active: boolean) =>
  `flex items-center justify-center transition-transform duration-200 ease-out motion-reduce:transition-none ${active ? "scale-[1.4]" : ""}`;
/** The neon an icon's drawn in (see tabClass): across its 20-unit box, corner to corner. */
const NEON_ID = "tabbar-neon";

/**
 * On a phone, the app's pages along the bottom of the screen: Profile & settings,
 * League, Home, Values and Trades — wider, the header has them (see NavBar), Home
 * there the logo.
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
      {/* As many columns as there are pages, the buttons spread evenly across the screen. */}
      <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(({ href, label, icon: Icon, active }) => (
          <Link key={href} href={href} aria-label={label} title={label} aria-current={active ? "page" : undefined} className={tabClass(active)}>
            <span className={iconClass(active)}>
              <Icon width={22} height={22} {...(active && member ? { stroke: `url(#${NEON_ID})` } : {})} />
            </span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
