import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { themeScript } from "@/lib/theme";
import { TopBar } from "./top-bar";
import { TrackClicks } from "./track";
import { NavProgress } from "./nav-progress";
import { Suspense } from "react";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
  variable: "--font-archivo",
});

export const metadata: Metadata = {
  title: "Chicago, for last-minute planners",
  description: "Concerts, shows, library programs, markets and more happening in Chicago and New York over the next two months, refreshed every morning.",
  // Add to Home Screen: opens full screen like an app, with its own icon and name.
  appleWebApp: { capable: true, title: "Last Minute", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F8FA" },
    { media: "(prefers-color-scheme: dark)", color: "#0D1622" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <TopBar />
        {children}
        <TrackClicks />
        <Suspense fallback={null}><NavProgress /></Suspense>
      </body>
    </html>
  );
}
