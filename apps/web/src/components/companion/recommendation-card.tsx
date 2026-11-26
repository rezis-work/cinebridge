"use client";

import React from "react";
import Link from "next/link";
import { Check, Clock, Film, Plus, Sparkles, Tv } from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import type { GroundedRecDto } from "./types";

interface RecommendationCardProps {
  rec: GroundedRecDto;
  inWatchlist: boolean;
  onAddToWatchlist: (titleId: string, titleName: string) => Promise<void>;
  onMoreLikeThis: (titleName: string) => void;
}

export function RecommendationCard({
  rec,
  inWatchlist,
  onAddToWatchlist,
  onMoreLikeThis,
}: RecommendationCardProps) {
  const poster = optimizePosterUrl(rec.posterUrl, "w342");
  const matchPct = Math.max(55, Math.min(99, Math.round(rec.score * 100)));

  return (
    <article className="cb-card flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3.5 transition hover:border-amber-400/45 sm:flex-row">
      {/* 2:3 Poster */}
      <Link
        href={`/titles/${rec.titleId}`}
        className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926] sm:w-28"
      >
        {poster ? (
          <img
            src={poster}
            alt={rec.canonicalTitle}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-300 hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-600">
            {rec.type === "SERIES" ? (
              <Tv className="h-7 w-7" aria-hidden="true" />
            ) : (
              <Film className="h-7 w-7" aria-hidden="true" />
            )}
          </div>
        )}
        <span className="absolute left-1.5 top-1.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
          {matchPct}% Fit
        </span>
      </Link>

      {/* Details & Explanation */}
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Link
              href={`/titles/${rec.titleId}`}
              className="text-sm font-extrabold text-white transition hover:text-amber-300 sm:text-base"
            >
              {rec.canonicalTitle}
              {rec.releaseYear ? (
                <span className="ml-1.5 text-xs font-medium text-slate-400">
                  ({rec.releaseYear})
                </span>
              ) : null}
            </Link>

            {rec.matchesUserSubscription && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                On Your Sub
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
            <span>{rec.type === "SERIES" ? "Series" : "Movie"}</span>
            {rec.runtimeMinutes ? (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  {rec.runtimeMinutes}m
                </span>
              </>
            ) : null}
            {(rec.genres ?? []).slice(0, 3).map((g) => (
              <span
                key={g}
                className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300"
              >
                {g}
              </span>
            ))}
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-200">{rec.explanation}</p>

          {rec.tradeoffs && (
            <p className="mt-1.5 text-[11px] text-amber-200/80">
              <strong className="font-semibold">Note:</strong> {rec.tradeoffs}
            </p>
          )}
        </div>

        {/* 1-Click Actions */}
        <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-white/5">
          <button
            type="button"
            disabled={inWatchlist}
            onClick={() => void onAddToWatchlist(rec.titleId, rec.canonicalTitle)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              inWatchlist
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                : "border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
            }`}
          >
            {inWatchlist ? (
              <>
                <Check className="h-3 w-3" aria-hidden="true" />
                In Watchlist
              </>
            ) : (
              <>
                <Plus className="h-3 w-3" aria-hidden="true" />
                Watchlist
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onMoreLikeThis(rec.canonicalTitle)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
          >
            <Sparkles className="h-3 w-3 text-amber-300" aria-hidden="true" />
            More like this
          </button>
        </div>
      </div>
    </article>
  );
}
