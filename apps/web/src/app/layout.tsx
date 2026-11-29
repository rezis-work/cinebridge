import type { Metadata, Viewport } from "next";
import React from "react";
import { AuthProvider } from "@/components/auth-provider";
import { CookieProvider } from "@/components/cookie-provider";
import { Navbar } from "@/components/navbar";
import { NavigationProvider } from "@/components/navigation-provider";
import { PwaProvider } from "@/components/pwa-provider";
import { PwaRouteTransition } from "@/components/pwa-route-transition";
import { SiteFooter } from "@/components/site-footer";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#06070b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  applicationName: "CineBridge",
  title: "CineBridge — Discover Films, Remember Every Cinema Visit",
  description:
    "Discover movies and TV series, check legal availability, curate themed collections, explore actor filmographies, and keep a private personal cinema visit diary.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "CineBridge",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  formatDetection: {
    telephone: false,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#06070b] text-slate-100 antialiased selection:bg-amber-400/30 selection:text-amber-100">
        <CookieProvider>
          <PwaProvider>
            <AuthProvider>
              <NavigationProvider>
                <Navbar />
                <PwaRouteTransition>{children}</PwaRouteTransition>
                <SiteFooter />
              </NavigationProvider>
            </AuthProvider>
          </PwaProvider>
        </CookieProvider>
      </body>
    </html>
  );
}
