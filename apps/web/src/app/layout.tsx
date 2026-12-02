import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { FormMemory } from "@/components/FormMemory";
import { NativeShell } from "@/components/NativeShell";
import { AppLinks } from "@/components/AppLinks";
import { NavProgress } from "@/components/NavProgress";
import { AdTracking } from "@/components/AdTracking";
import { Suspense } from "react";
import { IOS_APP_STORE_ID } from "@ck/core";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
// Headings and big numbers in the Dec 2026 design (open font licence; same file as the promo videos).
const calSans = localFont({
  src: "./fonts/CalSans-latin.woff2",
  variable: "--font-cal",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Chardikala Fitness", template: "%s | Chardikala Fitness" },
  description:
    "Training, progress and accountability, built for you by Chardikala Fitness.",
  manifest: "/manifest.webmanifest",
  // Apple's Smart App Banner: in Safari on an iPhone without the app, a small "Get" bar for the App Store
  // app; with the app installed it says "Open". Never shown on Android, computers or inside the app.
  itunes: { appId: IOS_APP_STORE_ID },
};

export const viewport: Viewport = {
  themeColor: "#1b1b36",
  width: "device-width",
  initialScale: 1,
  // Lets the page use the whole screen; the safe-area padding then keeps content clear of notches.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${calSans.variable}`}>
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-card focus:bg-white focus:px-4 focus:py-3"
        >
          Skip to main content
        </a>
        <NativeShell />
        <AppLinks />
        <NavProgress />
        <FormMemory />
        <Suspense fallback={null}>
          <AdTracking />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
