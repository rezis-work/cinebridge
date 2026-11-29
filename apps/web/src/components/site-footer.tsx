"use client";

import React from "react";
import Link from "next/link";
import { Clapperboard, Cookie, FileText, Shield } from "lucide-react";
import { useCookieConsent } from "./cookie-provider";
import { useNavigationPreferences } from "./navigation-provider";

export function SiteFooter() {
  const { openManager } = useCookieConsent();
  const { mobileNavMode } = useNavigationPreferences();
  const year = new Date().getFullYear();

  return (
    <footer
      className={`border-t border-white/[0.08] bg-[#06070b] text-xs text-slate-400 ${
        mobileNavMode === "bottom" ? "pb-20 lg:pb-0" : ""
      }`}
      style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {/* Brand & Mission */}
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950">
                <Clapperboard className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Cine
                <span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">
                  Bridge
                </span>
              </span>
            </Link>
            <p className="max-w-xs leading-relaxed text-slate-400">
              Global film companion, legal streaming discovery, and private personal cinema diary.
              Metadata attributed to licensed source providers (TMDB, TVmaze, Watchmode).
            </p>
          </div>

          {/* Explore Links */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Explore
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/" className="transition hover:text-amber-300">
                Discover
              </Link>
              <Link href="/library" className="transition hover:text-amber-300">
                Personal Library
              </Link>
              <Link href="/people" className="transition hover:text-amber-300">
                Actors &amp; Directors
              </Link>
              <Link href="/diary" className="transition hover:text-amber-300">
                Cinema Diary
              </Link>
              <Link href="/collections" className="transition hover:text-amber-300">
                Collections
              </Link>
              <Link href="/feed" className="transition hover:text-amber-300">
                Community Feed
              </Link>
            </div>
          </div>

          {/* Legal & Privacy */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Legal &amp; Privacy
            </p>
            <div className="flex flex-col items-start gap-2">
              <Link
                href="/privacy"
                className="inline-flex items-center gap-1.5 transition hover:text-amber-300"
              >
                <Shield className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Privacy Policy
              </Link>
              <Link
                href="/terms"
                className="inline-flex items-center gap-1.5 transition hover:text-amber-300"
              >
                <FileText className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Terms of Service
              </Link>
              <Link
                href="/cookies"
                className="inline-flex items-center gap-1.5 transition hover:text-amber-300"
              >
                <Cookie className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Cookie Policy
              </Link>
              <button
                type="button"
                onClick={openManager}
                className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111521] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-amber-400/45 hover:text-amber-200"
              >
                <Cookie className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Manage Cookie Preferences
              </button>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/[0.06] pt-6 text-[11px] text-slate-500 sm:flex-row">
          <p>© {year} CineBridge. All rights reserved. Legal discovery only.</p>
          <p>
            This product uses the TMDB API and TVmaze API but is not endorsed or certified by TMDB
            or TVmaze.
          </p>
        </div>
      </div>
    </footer>
  );
}
