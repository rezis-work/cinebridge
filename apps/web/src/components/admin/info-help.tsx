"use client";

import React, { useState } from "react";
import {
  BookOpen,
  Clock,
  Cpu,
  Database,
  HelpCircle,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

interface InfoTooltipProps {
  title: string;
  body: string;
}

/**
 * Accessible hover + tap explainer popover that works on desktop hover AND mobile tap.
 */
export function InfoTooltip({ title, body }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={`Explain ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="rounded-full p-0.5 text-slate-500 transition hover:text-amber-300 focus:text-amber-300 focus:outline-none"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-2xl border border-amber-400/35 bg-[#121726] p-3 text-left text-[11px] leading-relaxed text-slate-200 shadow-2xl"
        >
          <span className="block font-extrabold text-amber-300">{title}</span>
          <span className="mt-1 block text-slate-300">{body}</span>
        </span>
      )}
    </span>
  );
}

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
}

export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How CineBridge Automation & Operations Work"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-amber-400/30 bg-[#0d111b] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-white">
                How CineBridge Automation &amp; Admin Works
              </h2>
              <p className="text-xs text-slate-400">
                A plain-English guide to every background worker, AI index, and safety control.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close guide"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-2xl border border-amber-400/25 bg-[#080b12] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300">
              <Clock className="h-4 w-4" aria-hidden="true" />
              1. Freshness Sync (Every 12 Hours)
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Runs automatically on your 24/7 Fly.io <code>worker</code> machine. Pulls TMDB{" "}
              <strong>Now Playing</strong>, <strong>Upcoming</strong>, <strong>Trending</strong>{" "}
              movies &amp; <strong>TV On-the-Air</strong>, syncs 5 days of real TVmaze episode drops
              for <code>/calendar</code>, backfills 15 movies missing actors/directors, and embeds
              new titles into Upstash Vector.
            </p>
          </div>

          <div className="space-y-2 rounded-2xl border border-teal-400/25 bg-[#080b12] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-teal-300">
              <Layers className="h-4 w-4" aria-hidden="true" />
              2. Deep Expansion Sync (Every 7 Days)
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Grows your catalog automatically by rotating weekly through 8 curated slices: 2020s,
              2010s, 2000s, 90s, 70s–80s classics, <strong>Georgian (ka) cinema</strong>, World
              arthouse, and Documentaries/Animation — every title comes with up to 15 actors,
              character names, portraits &amp; directors.
            </p>
          </div>

          <div className="space-y-2 rounded-2xl border border-violet-400/25 bg-[#080b12] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-violet-300">
              <Search className="h-4 w-4" aria-hidden="true" />
              3. Live Search-Through (Real-Time)
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Whenever any user searches across CineBridge and Postgres has fewer than 4 matches,
              the API queries TMDB &amp; TVmaze live, permanently caches matching titles in
              Postgres, and immediately fetches full actors &amp; directors for the top 3 new
              matches.
            </p>
          </div>

          <div className="space-y-2 rounded-2xl border border-emerald-400/25 bg-[#080b12] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-300">
              <Database className="h-4 w-4" aria-hidden="true" />
              4. Upstash Vector AI Sync
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Uses SHA-256 content hashes in <code>embedding_records</code> so only brand-new or
              newly enriched titles are sent to OpenAI <code>text-embedding-3-small</code> (1536d)
              and Upstash Vector — powering your LangGraph AI Companion for pennies while staying
              safely under the 9,500-vector cap.
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-[#080b12] p-4">
          <div className="flex items-center gap-2 text-xs font-extrabold text-white">
            <ShieldCheck className="h-4 w-4 text-amber-300" aria-hidden="true" />
            Understanding Provider Circuit Breakers, Rights Gate &amp; Merge Reviews
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            <li>
              <strong className="text-emerald-300">Circuit CLOSED</strong> = Provider is healthy and
              accepting requests. <strong className="text-rose-300">OPEN</strong> = Provider timed
              out repeatedly, so CineBridge temporarily serves local Postgres data gracefully.
            </li>
            <li>
              <strong className="text-amber-300">Commercial Rights Gate</strong> = Prevents
              non-commercial attribution providers (TMDB / TVmaze free tiers) from running if{" "}
              <code>COMMERCIAL_MODE=true</code> is enabled before signing commercial licenses.
            </li>
            <li>
              <strong className="text-sky-300">Canonical Merge Reviews</strong> = When an incoming
              movie looks <em>almost</em> identical to an existing title (e.g. a remake or alternate
              year), CineBridge queues it here so you can safely choose <strong>Merge</strong> or{" "}
              <strong>Keep Separate</strong>.
            </li>
          </ul>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
            <Cpu className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            All worker &amp; admin runs write live audit entries into Postgres{" "}
            <code>sync_jobs</code>.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
