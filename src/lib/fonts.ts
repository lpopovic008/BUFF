// The recap graphic's "college sports" display font for bowl/cup names —
// its file kept in the repo (src/fonts) and served with the site (no CDN
// call at build time or run time), same as the app's own Inconsolata in
// layout.tsx.
// Canvas text drawing can't read CSS classes, so recap-graphic.ts instead
// uses `recapDisplayFont.style.fontFamily` directly in its `ctx.font`
// strings — see RecapEditor.tsx, which also renders an invisible span in
// this font so the browser actually has a live use of it to load.

import localFont from "next/font/local";

// Anton, Latin.
export const recapDisplayFont = localFont({ src: "../fonts/anton-latin.woff2", weight: "400", display: "swap", fallback: ["sans-serif"] });

// The recap write-up's own body font — applied to the editor area in
// RecapEditor.tsx so it reads distinctly from the rest of the app's
// Inconsolata chrome, since this is the one place in the app meant to be
// read like a document rather than a UI.
// Karla (200–800), Latin.
export const recapBodyFont = localFont({ src: "../fonts/karla-latin.woff2", weight: "200 800", display: "swap", fallback: ["sans-serif"] });

