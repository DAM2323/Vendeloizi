import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const protest = localFont({
  src: "./fonts/protest-strike-latin.woff2",
  weight: "400",
  variable: "--font-protest",
  display: "swap",
});
const atkinson = localFont({
  src: "./fonts/atkinson-hyperlegible-next-latin.woff2",
  weight: "200 800",
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Vendeloizi: snap it, list it, sell it", template: "%s | Vendeloizi" },
  description: "Take one photo of a garment. In under a minute it is in your stock and in your online store.",
};
export const viewport: Viewport = { themeColor: "#1238c4", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${protest.variable} ${atkinson.variable}`}>
      <body>{children}</body>
    </html>
  );
}
