import localFont from "next/font/local";

/** Schibsted Grotesk, servida desde el propio sitio (sin pedirla a Google). */
export const fuenteMarca = localFont({
  src: [
    { path: "./fonts/schibsted-grotesk-latin-wght-normal.woff2", weight: "400 900", style: "normal" },
    { path: "./fonts/schibsted-grotesk-latin-ext-wght-normal.woff2", weight: "400 900", style: "normal" },
  ],
  variable: "--font-brand",
  display: "swap",
});
