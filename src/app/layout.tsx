import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AutoSync } from "@/components/AutoSync";
import { AutoSupabaseSync } from "@/components/AutoSupabaseSync";
import { NativeBridge } from "@/components/NativeBridge";
import { UsernamePrompt } from "@/components/UsernamePrompt";
import { STORAGE_MIGRATION_SCRIPT } from "@/lib/storage-migration";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

// Inconsolata (400–700, Latin), kept in the repo rather than fetched from Google Fonts at build time, so a build
// never fails on a font download.
const inconsolata = localFont({
  src: "../fonts/inconsolata-latin.woff2",
  variable: "--font-inconsolata",
  weight: "400 700",
  fallback: ["monospace"],
  adjustFontFallback: false,
});

// What search engines and a shared link's preview say about the site (each page can name itself: "Values — Commi$h").
export const metadata: Metadata = {
  title: { default: "Commi$h — Fantasy League HQ", template: "%s — Commi$h" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: "Commi$h — Fantasy League HQ",
    description: SITE_DESCRIPTION,
    url: `${SITE_URL}/`,
    images: [{ url: `${SITE_URL}/og.png`, width: 1200, height: 630, alt: "Commi$h" }],
  },
  twitter: { card: "summary_large_image", title: "Commi$h — Fantasy League HQ", description: SITE_DESCRIPTION, images: [`${SITE_URL}/og.png`] },
};

export const viewport: Viewport = {
  // Edge to edge on a phone, so the header's background runs up around the camera (it pads itself down
  // by the safe area: see NavBar). The status bar's color — its theme color — is set to match the page's
  // background in the theme in use, before first paint, by THEME_INIT_SCRIPT.
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
  // A text box under 16px tapped on an iPhone would otherwise zoom the page in on it, and leave it zoomed in once the
  // keyboard's gone. (Pinching to zoom still works there: iOS keeps that whatever this says.)
  maximumScale: 1,
};

// Same basePath Next.js itself is built with (see next.config.ts) — GitHub
// Pages serves this site from /<repo name>, but Next's own metadata.manifest/
// metadata.icons fields don't get that prefix applied automatically (unlike
// next/link or next/image), so a plain "/manifest.json" 404s once deployed.
// Hand-writing these tags with the same prefix google-auth.ts's
// redirectUri() already uses keeps every basePath-sensitive URL in the app
// resolved the same way.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline theme script sets data-theme on
    // <html> before React hydrates, so the server markup never has it.
    <html lang="en" className={`${inconsolata.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: STORAGE_MIGRATION_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="manifest" href={`${basePath}/manifest.json`} />
        <link rel="icon" href={`${basePath}/icons/favicon-32.png`} sizes="32x32" type="image/png" />
        <link rel="icon" href={`${basePath}/icons/favicon-16.png`} sizes="16x16" type="image/png" />
        <link rel="apple-touch-icon" href={`${basePath}/icons/apple-touch-icon.png`} sizes="180x180" type="image/png" />
        {/* iOS only ever honored its own prefixed tag for "add to home screen -> full-screen, no Safari chrome" — Next's own metadata API only emits the newer unprefixed mobile-web-app-capable (present too, via generated metadata), which older iOS ignores. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Commi$h" />
      </head>
      <body className="min-h-full bg-page">
        <AutoSync />
        <AutoSupabaseSync />
        <NativeBridge />
        {children}
        <UsernamePrompt />
      </body>
    </html>
  );
}
