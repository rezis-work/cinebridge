import type { Metadata, Viewport } from "next";
import React from "react";
import { AuthProvider } from "@/components/auth-provider";
import { Navbar } from "@/components/navbar";
import { PwaProvider } from "@/components/pwa-provider";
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
      { url: "/icons/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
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
        <PwaProvider>
          <AuthProvider>
            <Navbar />
            <main
              id="main-content"
              className="mx-auto min-h-[calc(100vh-8rem)] max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
            >
              {children}
            </main>
            <footer
              className="border-t border-white/[0.07] bg-[#06070b] py-8 text-center text-xs text-slate-400"
              style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom, 0px))" }}
            >
              <div className="mx-auto max-w-7xl px-4">
                CineBridge — Global Film Companion &amp; Personal Cinema Diary. Legal discovery
                only; all third-party metadata attributed to source providers.
              </div>
            </footer>
          </AuthProvider>
        </PwaProvider>
      </body>
    </html>
  );
}
