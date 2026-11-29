"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  EyeOff,
  Film,
  Plus,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Tv,
  Users,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import type { GroundedRecDto, RecommendationFeedback } from "./types";

interface RecommendationCardProps {
  rec: GroundedRecDto;
  inWatchlist: boolean;
  onAddToWatchlist: (titleId: string, titleName: string, recId?: string) => Promise<void>;
  onMoreLikeThis: (titleName: string) => void;
  onFeedback?: (
    recId: string,
    feedback: RecommendationFeedback,
    reason?: string,
  ) => Promise<void>;
}

const DISMISS_REASONS: Array<{
  label: string;
  feedback: RecommendationFeedback;
  reason?: string;
}> = [
  { label: "Not my vibe", feedback: "DISMISSED", reason: "Not my vibe" },
  { label: "Already seen", feedback: "ALREADY_SEEN", reason: "Already seen" },
  { label: "Not my genre", feedback: "DISMISSED", reason: "Not my genre" },
  { label: "Too dark / slow", feedback: "DISMISSED", reason: "Too dark or slow" },
];

export function RecommendationCard({
  rec,
  inWatchlist,
  onAddToWatchlist,
  onMoreLikeThis,
  onFeedback,
}: RecommendationCardProps) {
  const [showDismissMenu, setShowDismissMenu] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const poster = optimizePosterUrl(rec.posterUrl, "w342");
  const matchPct = Math.max(55, Math.min(99, Math.round(rec.score * 100)));
  const currentFeedback: RecommendationFeedback = rec.feedback ?? "NONE";
  const isDismissed = currentFeedback === "DISMISSED" || currentFeedback === "ALREADY_SEEN";
  const isLiked = currentFeedback === "LIKED";

  const sendFeedback = async (feedback: RecommendationFeedback, reason?: string) => {
    if (!onFeedback || submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      await onFeedback(rec.id, feedback, reason);
      setShowDismissMenu(false);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  // Collapsed confirmation banner when dismissed / already seen (with 1-click Undo)
  if (isDismissed) {
    return (
      <article className="cb-card flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#080b12]/70 px-4 py-3 text-xs text-slate-400">
        <div className="flex min-w-0 items-center gap-2">
          <EyeOff className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          <span className="truncate">
            <strong className="font-semibold text-slate-200">{rec.canonicalTitle}</strong>
            {" · "}
            {currentFeedback === "ALREADY_SEEN"
              ? "Marked already seen — AI will skip it"
              : `Dismissed${rec.feedbackReason ? ` (${rec.feedbackReason})` : ""} — AI learned to avoid this`}
          </span>
        </div>
        {onFeedback && (
          <button
            type="button"
            disabled={submittingFeedback}
            onClick={() => void sendFeedback("NONE")}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Undo
          </button>
        )}
      </article>
    );
  }

  return (
    <article className="cb-card flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3.5 transition hover:border-amber-400/45 sm:flex-row">
      {/* 2:3 Poster */}
      <Link
        href={`/titles/${rec.titleId}`}
        onClick={() => {
          if (currentFeedback === "NONE" && onFeedback) {
            void onFeedback(rec.id, "ACCEPTED");
          }
        }}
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
              onClick={() => {
                if (currentFeedback === "NONE" && onFeedback) {
                  void onFeedback(rec.id, "ACCEPTED");
                }
              }}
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

          {rec.groupCompatibility && rec.groupCompatibility.length > 1 && (
            <div className="mt-2.5 rounded-xl border border-violet-400/25 bg-violet-500/[0.08] p-2">
              <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-violet-200">
                <Users className="h-3 w-3" aria-hidden="true" />
                Group Compatibility
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {rec.groupCompatibility.map((m) => (
                  <span
                    key={m.userId}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                      m.matchPct >= 85
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                        : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    <span>{m.matchPct}%</span>
                    <span className="font-medium text-slate-200">{m.displayName}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {rec.tradeoffs && (
            <p className="mt-1.5 text-[11px] text-amber-200/80">
              <strong className="font-semibold">Note:</strong> {rec.tradeoffs}
            </p>
          )}
        </div>

        {/* 1-Click Actions + Closed-Loop AI Feedback */}
        <div className="mt-3 space-y-2 border-t border-white/5 pt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={inWatchlist}
              onClick={() => void onAddToWatchlist(rec.titleId, rec.canonicalTitle, rec.id)}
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
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200"
            >
              <Sparkles className="h-3 w-3 text-amber-300" aria-hidden="true" />
              More Like This
            </button>

            {onFeedback && (
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  disabled={submittingFeedback}
                  aria-label="Love this AI recommendation"
                  title="Great pick — tune AI toward this vibe"
                  onClick={() => void sendFeedback(isLiked ? "NONE" : "LIKED")}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                    isLiked
                      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-emerald-400/40 hover:text-emerald-200"
                  }`}
                >
                  <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                  {isLiked ? "Liked" : ""}
                </button>
                <button
                  type="button"
                  disabled={submittingFeedback}
                  aria-label="Dismiss recommendation"
                  title="Not for me — tell AI why"
                  onClick={() => setShowDismissMenu((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                    showDismissMenu
                      ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-rose-400/40 hover:text-rose-200"
                  }`}
                >
                  <ThumbsDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {showDismissMenu && onFeedback && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-950/20 p-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200/80">
                Why skip?
              </span>
              {DISMISS_REASONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  disabled={submittingFeedback}
                  onClick={() => void sendFeedback(opt.feedback, opt.reason)}
                  className="rounded-lg border border-white/10 bg-[#0d111b] px-2 py-0.5 text-[10px] font-semibold text-slate-200 transition hover:border-rose-400/45 hover:text-rose-200 disabled:opacity-50"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
