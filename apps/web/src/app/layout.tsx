import type { Metadata } from "next";
import React from "react";
import { AuthProvider } from "@/components/auth-provider";
import { Navbar } from "@/components/navbar";
import "./globals.css";

export const metadata: Metadata = {
  title: "CineBridge — Discover Films, Remember Every Cinema Visit",
  description:
    "Discover movies and TV series, check legal availability, curate themed collections, and keep a private personal cinema visit diary.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#06070b] text-slate-100 antialiased selection:bg-amber-400/30 selection:text-amber-100">
        <AuthProvider>
          <Navbar />
          <main id="main-content" className="mx-auto min-h-[calc(100vh-8rem)] max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
          <footer className="border-t border-white/[0.07] bg-[#06070b]/80 py-8 text-center text-xs text-slate-400 backdrop-blur-md">
            <div className="mx-auto max-w-7xl px-4">
              CineBridge — Global Film Companion &amp; Personal Cinema Diary. Legal discovery only;
              all third-party metadata attributed to source providers.
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
