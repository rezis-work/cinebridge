"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, Clock, Film, Loader2, Plus, Sparkles, Users } from "lucide-react";
import { AiMessageRenderer } from "@/components/companion/ai-message-renderer";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";

interface WeekendPick {
  id: string;
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl?: string | null;
  runtimeMinutes?: number | null;
  genres?: string[];
  score: number;
  explanation: string;
}

interface WeekendLineupPanelProps {
  signedIn: boolean;
  countryCode: string;
  watchlistIds: Set<string>;
  onAddToWatchlist: (titleId: string, titleName: string) => Promise<void>;
  onHostOutingForTitle: (titleId: string, titleName: string, slotLabel: string) => Promise<void>;
}

const SLOTS = [
  { day: "Friday Night", accent: "text-amber-300 border-amber-400/35 bg-amber-500/15" },
  { day: "Saturday Main Event", accent: "text-violet-200 border-violet-400/35 bg-violet-500/15" },
  { day: "Sunday Matinee", accent: "text-teal-200 border-teal-400/35 bg-teal-500/15" },
] as const;

export function WeekendLineupPanel({
  signedIn,
  countryCode,
  watchlistIds,
  onAddToWatchlist,
  onHostOutingForTitle,
}: WeekendLineupPanelProps) {
  const [vibe, setVibe] = useState("a thrilling Friday, an epic Saturday, and a cozy Sunday");
  const [picks, setPicks] = useState<WeekendPick[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!signedIn || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        assistantMessage: string;
        recommendations: WeekendPick[];
      }>("/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message: `Build my 3-movie weekend lineup (Friday Night, Saturday Main Event, Sunday Matinee) matched to my Taste DNA: ${vibe}`,
          countryCode,
          excludeWatched: true,
        }),
      });
      setSummary(res.assistantMessage);
      setPicks((res.recommendations ?? []).slice(0, 3));
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not build weekend lineup — make sure AI Companion is enabled in /companion.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="relative overflow-hidden rounded-3xl border border-violet-400/25 bg-[#0d111b] p-5 sm:p-6">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_85%_at_100%_0%,rgba(167,139,250,0.14),transparent_60%)]"
        aria-hidden="true"
      />

      <div className="relative space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-violet-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              LangGraph + Upstash Vector Weekend Concierge
            </div>
            <h2 className="mt-0.5 text-lg font-extrabold text-white">
              AI Weekend Triple-Bill Planner
            </h2>
            <p className="text-xs text-slate-400">
              Generate a personalized Friday / Saturday / Sunday movie lineup from your Taste DNA.
            </p>
          </div>

          {signedIn ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={vibe}
                onChange={(e) => setVibe(e.target.value)}
                placeholder="Weekend vibe..."
                className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs text-white sm:w-64"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerate()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {busy ? "Curating Weekend..." : "Build My Weekend Lineup"}
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
            >
              Sign in for AI Weekend Planner
            </Link>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {summary && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#080b12]/80 p-4">
            <AiMessageRenderer content={summary} recommendations={picks} />
          </div>
        )}

        {picks.length > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {picks.map((pick, idx) => {
              const slot = SLOTS[idx] ?? SLOTS[0];
              const poster = optimizePosterUrl(pick.posterUrl, "w342");
              const inWl = watchlistIds.has(pick.titleId);
              return (
                <article
                  key={pick.id}
                  className="cb-card flex flex-col justify-between rounded-2xl border border-white/10 bg-[#080b12] p-3.5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${slot.accent}`}
                      >
                        {slot.day}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-amber-300">
                        {Math.min(99, Math.max(60, Math.round(pick.score * 100)))}% Fit
                      </span>
                    </div>

                    <div className="flex gap-3">
                      <Link
                        href={`/titles/${pick.titleId}`}
                        className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]"
                      >
                        {poster ? (
                          <img
                            src={poster}
                            alt={pick.canonicalTitle}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            <Film className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </Link>
                      <div className="min-w-0">
                        <Link
                          href={`/titles/${pick.titleId}`}
                          className="line-clamp-2 text-sm font-extrabold text-white hover:text-amber-300"
                        >
                          {pick.canonicalTitle}
                        </Link>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                          {pick.releaseYear && <span>{pick.releaseYear}</span>}
                          {pick.runtimeMinutes && (
                            <span className="inline-flex items-center gap-0.5">
                              · <Clock className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                              {pick.runtimeMinutes}m
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="line-clamp-3 text-[11px] leading-relaxed text-slate-300">
                      {pick.explanation}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-2.5">
                    <button
                      type="button"
                      disabled={inWl}
                      onClick={() => void onAddToWatchlist(pick.titleId, pick.canonicalTitle)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        inWl
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                          : "border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                      }`}
                    >
                      {inWl ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      )}
                      {inWl ? "Saved" : "Watchlist"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void onHostOutingForTitle(pick.titleId, pick.canonicalTitle, slot.day)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-bold text-violet-200 hover:bg-violet-500/25"
                    >
                      <Users className="h-3 w-3" aria-hidden="true" />
                      Host Night
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
