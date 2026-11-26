"use client";

import React from "react";
import Link from "next/link";
import {
  Brain,
  Cpu,
  Database,
  Dices,
  EyeOff,
  Film,
  Heart,
  Lock,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import type { ConsentDto, TasteDnaDto } from "./types";

interface TasteDnaStripProps {
  taste: TasteDnaDto | null;
  consent: ConsentDto | null;
  excludeWatched: boolean;
  includeDiary: boolean;
  busy: boolean;
  onToggleExcludeWatched: (val: boolean) => void;
  onToggleIncludeDiary: (val: boolean) => void;
  onUpdateConsent: (patch: Partial<ConsentDto>) => Promise<void>;
  onSurpriseMe: () => void;
}

export function TasteDnaStrip({
  taste,
  consent,
  excludeWatched,
  includeDiary,
  busy,
  onToggleExcludeWatched,
  onToggleIncludeDiary,
  onUpdateConsent,
  onSurpriseMe,
}: TasteDnaStripProps) {
  const isUpstashActive = taste?.vectorProvider === "upstash-vector";
  const isLangGraphActive = taste?.aiProvider === "langgraph-openai";

  return (
    <section
      aria-label="Your Taste DNA"
      className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b] p-5"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_95%_at_95%_0%,rgba(245,184,65,0.14),transparent_60%),radial-gradient(ellipse_55%_90%_at_0%_100%,rgba(45,212,191,0.08),transparent_60%)]"
        aria-hidden="true"
      />

      <div className="relative space-y-4">
        {/* Top Row: Title + Engine Pills + Surprise Me CTA */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                <Brain className="h-4 w-4" aria-hidden="true" />
                Your Live Taste DNA
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
                <Cpu className="h-3 w-3" aria-hidden="true" />
                {isLangGraphActive ? "LangGraph + OpenAI" : taste?.aiProvider || "LangGraph"}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  isUpstashActive
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                    : "border-sky-400/30 bg-sky-500/15 text-sky-200"
                }`}
              >
                <Database className="h-3 w-3" aria-hidden="true" />
                {isUpstashActive ? "Upstash Vector RAG Active" : "Hybrid Taste RAG"}
              </span>
              {taste?.recommendationStats?.tasteVectorActive && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Taste Vector Blending
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {taste && taste.watchedCount > 0
                ? `Personalized from your ${taste.watchedCount} watched titles${
                    taste.averageRating ? ` (${taste.averageRating}★ avg)` : ""
                  } and ${taste.favoritesCount} favorites.`
                : "Log or rate films in My Library to sharpen your personal Taste DNA."}
            </p>
          </div>

          <button
            type="button"
            disabled={busy || !consent?.aiEnabled}
            onClick={onSurpriseMe}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
          >
            <Dices className="h-4 w-4" aria-hidden="true" />
            Surprise Me Based on My Taste
          </button>
        </div>

        {/* Middle Row: Top Genres + Loved Anchor Posters */}
        {taste && (taste.topGenres.length > 0 || taste.lovedAnchors.length > 0) && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            {/* Top Genres */}
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Your Signature Genres
              </p>
              {taste.topGenres.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {taste.topGenres.map((g, idx) => (
                    <span
                      key={g.slug}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                        idx === 0
                          ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                          : "border-white/10 bg-white/5 text-slate-200"
                      }`}
                    >
                      {g.name}
                      <span className="text-[10px] opacity-65">{g.count}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">Rate a few films to unlock top genres.</p>
              )}
              {taste.avoidGenres && taste.avoidGenres.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300/80">
                    Down-weighted:
                  </span>
                  {taste.avoidGenres.map((g) => (
                    <span
                      key={g.slug}
                      className="rounded-md border border-rose-400/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-200"
                    >
                      {g.name}
                    </span>
                  ))}
                </div>
              )}
              {taste.dislikedTitles.length > 0 && (
                <p className="mt-2 truncate text-[11px] text-slate-500">
                  Avoiding vibes like:{" "}
                  <span className="text-slate-400">{taste.dislikedTitles.slice(0, 3).join(", ")}</span>
                </p>
              )}
            </div>

            {/* Loved Anchor Films */}
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  <Heart className="h-3 w-3 fill-current" aria-hidden="true" />
                  Loved Anchor Films Used by AI
                </p>
                <Link href="/library" className="text-[10px] font-semibold text-amber-300 hover:underline">
                  Edit Library →
                </Link>
              </div>
              {taste.lovedAnchors.length > 0 ? (
                <div className="no-scrollbar mt-2 flex items-center gap-2 overflow-x-auto pb-0.5">
                  {taste.lovedAnchors.map((a) => {
                    const poster = optimizePosterUrl(a.posterUrl, "w185");
                    return (
                      <Link
                        key={a.id}
                        href={`/titles/${a.id}`}
                        className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-[#111623] p-1.5 pr-2.5 transition hover:border-amber-400/50"
                      >
                        <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-[#1a2133]">
                          {poster ? (
                            <img
                              src={poster}
                              alt={a.title}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-600">
                              <Film className="h-3 w-3" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="max-w-[120px]">
                          <p className="truncate text-[11px] font-bold text-white">{a.title}</p>
                          <p className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                            {a.rating ? (
                              <>
                                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                {a.rating}
                              </>
                            ) : (
                              "Favorite"
                            )}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Favorite or rate films 4★+ so the concierge can anchor picks to films you love.
                </p>
              )}
            </div>
          </div>
        )}

        {/* AI Learning Loop & Match Accuracy Strip */}
        {taste?.recommendationStats && (
          <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                <Target className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-white">
                    AI Match Accuracy Loop
                  </p>
                  {taste.recommendationStats.hitRatePct !== null ? (
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200">
                      {taste.recommendationStats.hitRatePct}% Hit Rate
                    </span>
                  ) : (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      Calibrating
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {taste.recommendationStats.watchedFromAiCount > 0
                    ? `${taste.recommendationStats.lovedFromAiCount} of ${taste.recommendationStats.watchedFromAiCount} AI picks you watched were rated 4★+ or favorited.`
                    : "Tap 👍 / 👎 on picks or rate films you watch — CineBridge blends your Taste Vector automatically."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-semibold text-slate-300">
                <Sparkles className="h-3 w-3 text-amber-300" aria-hidden="true" />
                {taste.recommendationStats.totalRecommended} suggested
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-200">
                <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                {taste.recommendationStats.likedCount + taste.recommendationStats.acceptedCount} picked
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-200">
                <ThumbsDown className="h-3 w-3" aria-hidden="true" />
                {taste.recommendationStats.dismissedCount} filtered
              </span>
            </div>
          </div>
        )}

        {/* Bottom Controls: Exclude Watched, Spoiler Safe, Diary Context */}
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs">
          <button
            type="button"
            onClick={() => onToggleExcludeWatched(!excludeWatched)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold transition ${
              excludeWatched
                ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            Exclude Watched ({taste?.watchedCount ?? 0})
          </button>

          {consent && (
            <>
              <button
                type="button"
                onClick={() => void onUpdateConsent({ spoilerSafeMode: !consent.spoilerSafeMode })}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold transition ${
                  consent.spoilerSafeMode
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Spoiler-Safe {consent.spoilerSafeMode ? "On" : "Off"}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!consent.allowPrivateDiaryContext) {
                    void onUpdateConsent({ allowPrivateDiaryContext: true }).then(() =>
                      onToggleIncludeDiary(true),
                    );
                  } else {
                    onToggleIncludeDiary(!includeDiary);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold transition ${
                  consent.allowPrivateDiaryContext && includeDiary
                    ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                    : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                }`}
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Cinema Diary Context{" "}
                {consent.allowPrivateDiaryContext && includeDiary ? "On" : "Off"}
              </button>

              {!consent.aiEnabled && (
                <button
                  type="button"
                  onClick={() => void onUpdateConsent({ aiEnabled: true })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 font-bold text-slate-950"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Enable AI Companion
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
