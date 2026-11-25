"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  Film,
  Flame,
  Globe,
  Tv,
} from "lucide-react";
import type { TitleSummaryDto } from "@/lib/types";

interface TitleCardProps {
  title: TitleSummaryDto;
  inWatchlist: boolean;
  isSaving: boolean;
  isAuthenticated: boolean;
  onToggleWatchlist: (titleId: string) => void;
  onSelectGenre: (genreSlug: string) => void;
}

export function PosterTitleCard({
  title,
  inWatchlist,
  isSaving,
  isAuthenticated,
  onToggleWatchlist,
  onSelectGenre,
}: TitleCardProps) {
  const isSeries = title.type === "SERIES";

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e121c] shadow-lg shadow-black/30 transition-all duration-300 hover:-translate-y-1 hover:border-amber-400/45 hover:shadow-2xl hover:shadow-amber-500/10">
      {/* Classic 2:3 Cinema Poster */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#121726]">
        <Link href={`/titles/${title.id}`} className="block h-full w-full">
          {title.posterUrl ? (
            <img
              src={title.posterUrl}
              alt={`${title.canonicalTitle} poster`}
              loading="lazy"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 to-[#090c14] text-slate-600">
              {isSeries ? (
                <Tv className="h-10 w-10" aria-hidden="true" />
              ) : (
                <Film className="h-10 w-10" aria-hidden="true" />
              )}
              <span className="px-4 text-center text-xs font-medium text-slate-500">
                {title.canonicalTitle}
              </span>
            </div>
          )}
          {/* Bottom vignette */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0e121c] via-[#0e121c]/60 to-transparent" />
        </Link>

        {/* Top-left media type + year pills */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold backdrop-blur-md ${
              isSeries
                ? "border-teal-400/40 bg-teal-950/75 text-teal-200"
                : "border-amber-400/40 bg-amber-950/75 text-amber-200"
            }`}
          >
            {isSeries ? "Series" : "Film"}
          </span>
          {title.releaseYear && (
            <span className="rounded-full border border-white/15 bg-black/65 px-2 py-0.5 text-[11px] font-medium text-slate-200 backdrop-blur-md">
              {title.releaseYear}
            </span>
          )}
        </div>

        {/* Top-right Quick Watchlist Bookmark */}
        {isAuthenticated ? (
          <button
            type="button"
            disabled={isSaving}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleWatchlist(title.id);
            }}
            aria-label={
              inWatchlist
                ? `Remove ${title.canonicalTitle} from watchlist`
                : `Add ${title.canonicalTitle} to watchlist`
            }
            title={inWatchlist ? "In Watchlist" : "Add to Watchlist"}
            className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition ${
              inWatchlist
                ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40"
                : "border-white/15 bg-black/60 text-slate-200 opacity-90 hover:border-amber-400/70 hover:bg-amber-400/20 hover:text-amber-200 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
            }`}
          >
            {inWatchlist ? (
              <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Bookmark className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : null}

        {/* Bottom poster metadata strip */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2 flex items-center justify-between text-[11px] text-slate-200">
          <div className="flex items-center gap-1.5">
            {title.originalLanguage && (
              <span className="rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-300 backdrop-blur-sm">
                {title.originalLanguage}
              </span>
            )}
            {title.runtimeMinutes && (
              <span className="inline-flex items-center gap-0.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-slate-300 backdrop-blur-sm">
                <Clock className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                {title.runtimeMinutes}m
              </span>
            )}
          </div>
          {title.popularityScore >= 50 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-sm">
              <Flame className="h-2.5 w-2.5 text-amber-400" aria-hidden="true" />
              {Math.round(title.popularityScore)}
            </span>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-3.5">
        <Link href={`/titles/${title.id}`} className="group/title">
          <h3 className="line-clamp-1 text-[15px] font-semibold tracking-tight text-white transition group-hover/title:text-amber-300">
            {title.canonicalTitle}
          </h3>
        </Link>

        {title.overview ? (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
            {title.overview}
          </p>
        ) : (
          <p className="mt-1 text-xs italic text-slate-500">
            {title.networkName ? `Aired on ${title.networkName}` : "Explore cast, availability & trailers"}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-1 pt-3">
          {title.genres.slice(0, 2).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelectGenre(g.slug)}
              className="rounded-md border border-white/[0.06] bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-amber-400/40 hover:bg-amber-400/15 hover:text-amber-200"
            >
              {g.name}
            </button>
          ))}
          {title.genres.length > 2 && (
            <span className="px-1 text-[10px] text-slate-500">+{title.genres.length - 2}</span>
          )}
        </div>
      </div>
    </article>
  );
}

export function EditorialTitleRow({
  title,
  inWatchlist,
  isSaving,
  isAuthenticated,
  onToggleWatchlist,
  onSelectGenre,
}: TitleCardProps) {
  const isSeries = title.type === "SERIES";

  return (
    <article className="group flex flex-col gap-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e121c]/95 p-4 transition-all hover:border-amber-400/40 hover:bg-[#121726] sm:flex-row">
      {/* Poster Thumbnail */}
      <Link
        href={`/titles/${title.id}`}
        className="relative aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-slate-900 sm:w-32"
      >
        {title.posterUrl ? (
          <img
            src={title.posterUrl}
            alt={`${title.canonicalTitle} poster`}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-600">
            {isSeries ? <Tv className="h-8 w-8" /> : <Film className="h-8 w-8" />}
          </div>
        )}
      </Link>

      {/* Editorial Details */}
      <div className="flex flex-1 flex-col justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                isSeries
                  ? "border-teal-400/35 bg-teal-400/10 text-teal-200"
                  : "border-amber-400/35 bg-amber-400/10 text-amber-200"
              }`}
            >
              {isSeries ? "TV Series" : "Film"}
            </span>
            {title.releaseYear && (
              <span className="text-xs font-medium text-slate-300">{title.releaseYear}</span>
            )}
            {title.runtimeMinutes && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <Clock className="h-3 w-3 text-slate-500" />
                {title.runtimeMinutes}m
              </span>
            )}
            {title.originalLanguage && (
              <span className="inline-flex items-center gap-1 text-xs uppercase text-slate-400">
                <Globe className="h-3 w-3 text-slate-500" />
                {title.originalLanguage}
              </span>
            )}
            {title.networkName && (
              <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-300">
                {title.networkName}
              </span>
            )}
            {title.seriesStatus && (
              <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-400">
                {title.seriesStatus}
              </span>
            )}
          </div>

          <Link href={`/titles/${title.id}`} className="mt-1.5 inline-flex items-center gap-1.5">
            <h3 className="text-lg font-bold text-white transition group-hover:text-amber-300">
              {title.canonicalTitle}
            </h3>
            <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-300" />
          </Link>

          {title.originalTitle && title.originalTitle !== title.canonicalTitle && (
            <p className="text-xs text-slate-500">Original title: {title.originalTitle}</p>
          )}

          {title.overview && (
            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-300/90">
              {title.overview}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {title.genres.slice(0, 5).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGenre(g.slug)}
                className="rounded-lg border border-white/[0.07] bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 transition hover:border-amber-400/45 hover:bg-amber-400/15 hover:text-amber-200"
              >
                {g.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {isAuthenticated && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => onToggleWatchlist(title.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  inWatchlist
                    ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                    : "border-white/15 bg-white/[0.05] text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                }`}
              >
                {inWatchlist ? (
                  <BookmarkCheck className="h-3.5 w-3.5" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" />
                )}
                {inWatchlist ? "In Watchlist" : "Watchlist"}
              </button>
            )}
            <Link
              href={`/titles/${title.id}`}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/35 transition hover:bg-amber-400 hover:text-slate-950"
            >
              View Details
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export function CatalogSkeletonGrid({
  viewMode,
  count = 12,
}: {
  viewMode: "grid" | "list";
  count?: number;
}) {
  if (viewMode === "list") {
    return (
      <div className="space-y-4">
        {Array.from({ length: Math.min(count, 6) }).map((_, i) => (
          <div
            key={i}
            className="flex gap-4 rounded-2xl border border-white/[0.06] bg-[#0e121c] p-4"
          >
            <div className="aspect-[2/3] w-28 shrink-0 rounded-xl cb-shimmer sm:w-32" />
            <div className="flex-1 space-y-3 py-1">
              <div className="h-4 w-36 rounded-lg cb-shimmer" />
              <div className="h-6 w-2/3 rounded-lg cb-shimmer" />
              <div className="h-14 w-full rounded-lg cb-shimmer" />
              <div className="flex gap-2">
                <div className="h-6 w-16 rounded-lg cb-shimmer" />
                <div className="h-6 w-20 rounded-lg cb-shimmer" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0e121c]"
        >
          <div className="aspect-[2/3] w-full cb-shimmer" />
          <div className="space-y-2 p-3.5">
            <div className="h-4 w-4/5 rounded cb-shimmer" />
            <div className="h-3 w-full rounded cb-shimmer" />
            <div className="flex gap-1.5 pt-1">
              <div className="h-5 w-14 rounded cb-shimmer" />
              <div className="h-5 w-14 rounded cb-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
