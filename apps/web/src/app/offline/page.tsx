"use client";

import React from "react";
import Link from "next/link";
import { Clapperboard, RefreshCw, WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-xl shadow-amber-500/20">
        <Clapperboard className="h-8 w-8" />
      </div>

      <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-medium text-slate-300">
        <WifiOff className="h-3.5 w-3.5 text-amber-300" />
        You&apos;re offline
      </div>

      <h1 className="mt-3 text-2xl font-extrabold text-white">Intermission — No Connection</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        CineBridge needs an internet connection to fetch live catalog details, streaming offers, and
        community reviews. Reconnect and try again.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try Again
        </button>
        <Link
          href="/"
          className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-amber-400/50"
        >
          Go to Discover
        </Link>
      </div>
    </div>
  );
}
