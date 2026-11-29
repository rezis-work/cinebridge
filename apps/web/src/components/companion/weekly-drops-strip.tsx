"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, Check, Film, Plus, Sparkles, Tv } from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import type { WeeklyPersonalDropsDto } from "./types";

interface WeeklyDropsStripProps {
  enabled: boolean;
  watchlistIds?: Set<string>;
  onAddToWatchlist?: (titleId: string, titleName: string) => Promise<void>;
  compact?: boolean;
}

const BADGE_STYLE: Record<
  WeeklyPersonalDropsDto["items"][number]["badge"],
  { label: string; cls: string }
> = {
  NEW_RELEASE: {
    label: "New Release",
    cls: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
  UPCOMING_DROP: {
    label: "Dropping Soon",
    cls: "border-violet-400/40 bg-violet-500/15 text-violet-200",
  },
  EPISODE_DROP: {
    label: "New Episode",
    cls: "border-teal-400/40 bg-teal-500/15 text-teal-200",
  },
};

export function WeeklyDropsStrip({
  enabled,
  watchlistIds,
  onAddToWatchlist,
  compact = false,
}: WeeklyDropsStripProps) {
  const [drops, setDrops] = useState<WeeklyPersonalDropsDto | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [localSavedIds, setLocalSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void apiRequest<WeeklyPersonalDropsDto>("/v1/ai/weekly-drops")
      .then((res) => {
        if (active && res.items && res.items.length > 0) setDrops(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [enabled]);

  if (!enabled || !drops || drops.items.length === 0) return null;

  const handleSave = async (titleId: string, titleName: string) => {
    setSavingId(titleId);
    try {
      if (onAddToWatchlist) {
        await onAddToWatchlist(titleId, titleName);
      } else {
        await apiRequest(`/v1/me/watch-history/${titleId}`, {
          method: "PUT",
          body: JSON.stringify({ status: "WATCH_LATER" }),
        });
      }
      setLocalSavedIds((prev) => new Set(prev).add(titleId));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section
      aria-label="Weekly personal new drops"
      className={`rounded-3xl border border-amber-400/20 bg-[#0d111b] ${compact ? "p-4 sm:p-5" : "p-5"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Weekly Personal Drops
            </span>
            {drops.tasteVectorUsed && (
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                Taste Vector Matched
              </span>
            )}
          </div>
          <h2 className="text-base font-extrabold text-white">
            Top 3 New &amp; Upcoming Drops Made For You
          </h2>
        </div>

        <Link
          href="/calendar"
          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b12] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
        >
          <Calendar className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          Full Release Calendar
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {drops.items.map((item) => {
          const poster = optimizePosterUrl(item.posterUrl, "w185");
          const badge = BADGE_STYLE[item.badge];
          const saved = Boolean(watchlistIds?.has(item.titleId) || localSavedIds.has(item.titleId));
          return (
            <article
              key={item.titleId}
              className="cb-card flex gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3 transition hover:border-amber-400/40"
            >
              <Link
                href={`/titles/${item.titleId}`}
                className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]"
              >
                {poster ? (
                  <img
                    src={poster}
                    alt={item.canonicalTitle}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-600">
                    {item.type === "SERIES" ? (
                      <Tv className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Film className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                )}
                <span className="absolute left-1 top-1 rounded bg-amber-400 px-1 py-0.5 text-[9px] font-extrabold text-slate-950">
                  {item.matchPct}%
                </span>
              </Link>

              <div className="flex min-w-0 flex-1 flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    {item.releaseDate && (
                      <span className="font-mono text-[10px] text-slate-400">
                        {item.releaseDate}
                      </span>
                    )}
                  </div>
                  <Link
                    href={`/titles/${item.titleId}`}
                    className="mt-1 block truncate text-xs font-extrabold text-white transition hover:text-amber-300"
                  >
                    {item.canonicalTitle}
                  </Link>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-400">
                    {item.whyForYou}
                  </p>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saved || savingId === item.titleId}
                    onClick={() => void handleSave(item.titleId, item.canonicalTitle)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                      saved
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                        : "border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                    }`}
                  >
                    {saved ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Saved
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Watchlist
                      </>
                    )}
                  </button>
                  <Link
                    href={`/titles/${item.titleId}`}
                    className="text-[10px] font-semibold text-slate-400 hover:text-amber-200"
                  >
                    Details →
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
