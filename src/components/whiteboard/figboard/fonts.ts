// The handwriting font for the Figboard presentation. Self-hosted & optimized by
// next/font (same pattern as the Geist fonts in src/app/layout.tsx) — no runtime
// request to Google, no layout shift. Caveat is a variable font (400–700), so a
// single import covers normal + bold "ink". We expose it as a CSS variable and
// apply it only on the Figboard root, so nothing else in the app is affected.

import { Caveat } from "next/font/google";

export const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
});
