"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Flame,
  Globe,
  Tv,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import type { TitleSummaryDto } from "@/lib/types";

interface SpotlightHeroProps {
  titles: TitleSummaryDto[];
  watchlistIds: Set<string>;
  savingWatchlistId: string | null;
  onToggleWatchlist: (titleId: string) => void;
  onSelectGenre: (genreSlug: string) => void;
  isAuthenticated: boolean;
  exploreLabel: string;
  watchlistLabel: string;
  inWatchlistLabel: string;
}

export function SpotlightHero({
  titles,
  watchlistIds,
  savingWatchlistId,
  onToggleWatchlist,
  onSelectGenre,
  isAuthenticated,
  exploreLabel,
  watchlistLabel,
  inWatchlistLabel,
}: SpotlightHeroProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const spotlight = titles.slice(0, 5);
  const safeIndex = spotlight.length > 0 ? activeIndex % spotlight.length : 0;
  const active = spotlight[safeIndex];

  useEffect(() => {
    if (spotlight.length <= 1 || paused) return;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setActiveIndex((prev) => (prev + 1) % spotlight.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [spotlight.length, paused]);

  if (!active) {
    return (
      <div className="relative h-[340px] w-full overflow-hidden rounded-3xl border border-white/[0.08] cb-shimmer sm:h-[400px]" />
    );
  }

  const inWatchlist = watchlistIds.has(active.id);
  const isSaving = savingWatchlistId === active.id;
  const rawHeroArt = active.backdropUrl ?? active.posterUrl;
  const heroArt = optimizePosterUrl(rawHeroArt, "w780") ?? rawHeroArt;

  return (
    <section
      aria-label="Featured trending spotlight"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0b0e17] shadow-2xl shadow-black/60"
    >
      {/* Full-bleed Cinema Backdrop */}
      <div className="pointer-events-none absolute inset-0">
        {heroArt ? (
          <img
            key={active.id}
            src={heroArt}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="h-full w-full object-cover object-center opacity-50"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-amber-500/15 via-slate-900 to-[#06070b]" />
        )}
        {/* Multi-layered editorial cinema gradients (zero GPU blur cost) */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#06070b] via-[#06070b]/85 to-[#06070b]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06070b] via-transparent to-[#06070b]/50" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_15%,rgba(245,184,65,0.18),transparent_48%)]" />
      </div>

      {/* Main Content */}
      <div className="relative z-10 grid grid-cols-1 gap-6 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end lg:p-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
          {/* Floating Cinema Poster */}
          {active.posterUrl && (
            <Link
              href={`/titles/${active.id}`}
              className="group relative hidden h-52 w-36 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl shadow-black/80 ring-1 ring-amber-400/20 sm:block"
            >
              <img
                src={optimizePosterUrl(active.posterUrl, "w342") ?? active.posterUrl}
                alt={`${active.canonicalTitle} poster`}
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </Link>
          )}

          {/* Editorial Copy */}
          <div className="max-w-2xl space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-[#1f1606]/90 px-3 py-1 text-xs font-semibold tracking-wide text-amber-200">
                <Flame className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                #{safeIndex + 1} Trending Spotlight
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  active.type === "SERIES"
                    ? "border-teal-400/35 bg-[#071c1b]/90 text-teal-200"
                    : "border-white/15 bg-[#0d1018]/85 text-slate-200"
                }`}
              >
                {active.type === "SERIES" ? (
                  <Tv className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Film className="h-3 w-3" aria-hidden="true" />
                )}
                {active.type === "SERIES" ? "TV Series" : "Feature Film"}
              </span>
              {active.releaseYear && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#06070b]/80 px-2.5 py-1 text-xs text-slate-300">
                  <Calendar className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  {active.releaseYear}
                </span>
              )}
              {active.runtimeMinutes && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#06070b]/80 px-2.5 py-1 text-xs text-slate-300">
                  <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  {active.runtimeMinutes}m
                </span>
              )}
              {active.originalLanguage && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#06070b]/80 px-2.5 py-1 text-xs uppercase text-slate-300">
                  <Globe className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  {active.originalLanguage}
                </span>
              )}
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white drop-shadow sm:text-4xl lg:text-[2.65rem] lg:leading-[1.08]">
              {active.canonicalTitle}
            </h1>

            {active.overview && (
              <p className="line-clamp-3 max-w-xl text-sm leading-relaxed text-slate-200/90 sm:text-[15px]">
                {active.overview}
              </p>
            )}

            {/* Clickable Genre Pills */}
            {active.genres.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {active.genres.slice(0, 4).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectGenre(g.slug)}
                    className="rounded-lg border border-white/10 bg-[#0e121c]/85 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/50 hover:bg-amber-400/15 hover:text-amber-200"
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href={`/titles/${active.id}`}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-105"
              >
                {exploreLabel}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              {isAuthenticated ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onToggleWatchlist(active.id)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${
                    inWatchlist
                      ? "border-emerald-400/50 bg-[#0c261d]/90 text-emerald-200 hover:bg-emerald-500/30"
                      : "border-white/15 bg-[#121726]/90 text-white hover:border-amber-400/50 hover:bg-white/[0.14]"
                  }`}
                >
                  {inWatchlist ? (
                    <BookmarkCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                  )}
                  {inWatchlist ? inWatchlistLabel : watchlistLabel}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#121726]/90 px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/50 hover:bg-white/[0.13]"
                >
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  Sign in to Watchlist
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Spotlight Carousel Controls & Thumbnail Switcher */}
        {spotlight.length > 1 && (
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous featured title"
                onClick={() =>
                  setActiveIndex((prev) => (prev - 1 + spotlight.length) % spotlight.length)
                }
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#0a0d15]/90 text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next featured title"
                onClick={() => setActiveIndex((prev) => (prev + 1) % spotlight.length)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#0a0d15]/90 text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {spotlight.map((item, idx) => {
                const isSelected = idx === safeIndex;
                const thumbSrc = optimizePosterUrl(item.posterUrl, "w185");
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Spotlight ${idx + 1}: ${item.canonicalTitle}`}
                    aria-pressed={isSelected}
                    className={`group relative h-14 w-10 overflow-hidden rounded-lg border transition-opacity ${
                      isSelected
                        ? "border-amber-400 ring-2 ring-amber-400/40"
                        : "border-white/15 opacity-60 hover:opacity-100"
                    }`}
                  >
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-slate-900 text-[10px] text-slate-400">
                        #{idx + 1}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
