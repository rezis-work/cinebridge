"use client";

import React from "react";
import { BarChart3, Calendar, Film, Globe2, Repeat2, Star, Tv } from "lucide-react";
import type { WatchStatsDto } from "./types";

interface TasteInsightsProps {
  stats: WatchStatsDto;
  activeGenre: string;
  onSelectGenre: (slug: string) => void;
}

export function TasteInsights({ stats, activeGenre, onSelectGenre }: TasteInsightsProps) {
  const maxRatingBucket = Math.max(
    1,
    ...stats.ratingDistribution.map((bucket) => bucket.count),
  );
  const maxGenreCount = Math.max(1, ...stats.topGenres.map((g) => g.count));
  const totalTyped = stats.moviesCount + stats.seriesCount;
  const moviesPct = totalTyped > 0 ? Math.round((stats.moviesCount / totalTyped) * 100) : 0;
  const seriesPct = totalTyped > 0 ? 100 - moviesPct : 0;

  const recentYears = stats.watchedByYear.slice(-8);
  const maxYearCount = Math.max(1, ...recentYears.map((y) => y.count));

  return (
    <section
      aria-label="Personal Taste & Rating Insights"
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      {/* 1. Letterboxd-Style Rating Histogram */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-500/10 text-amber-300">
              <Star className="h-4 w-4 fill-current" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Rating Distribution</h3>
              <p className="text-[11px] text-slate-400">
                {stats.ratedCount} rated{" "}
                {stats.averageRating ? `· ${stats.averageRating.toFixed(2)}★ avg` : ""}
              </p>
            </div>
          </div>
          {stats.averageRating !== null && (
            <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-200">
              ★ {stats.averageRating.toFixed(1)}
            </span>
          )}
        </div>

        {stats.ratedCount === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-white/10 bg-[#080b12] py-8 text-center text-xs text-slate-400">
            Rate titles in your library to see your personal star curve.
          </div>
        ) : (
          <div className="mt-5">
            <div className="grid h-32 grid-cols-10 items-end gap-1.5 sm:gap-2">
              {stats.ratingDistribution.map((bucket) => {
                const heightPct =
                  bucket.count > 0 ? Math.max(12, Math.round((bucket.count / maxRatingBucket) * 100)) : 4;
                return (
                  <div
                    key={bucket.score}
                    className="group flex h-full flex-col items-center justify-end gap-1"
                    title={`${bucket.score}★: ${bucket.count} ${bucket.count === 1 ? "title" : "titles"}`}
                  >
                    <span className="text-[10px] font-semibold text-slate-400 transition group-hover:text-amber-300">
                      {bucket.count > 0 ? bucket.count : ""}
                    </span>
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-md transition ${
                        bucket.count > 0
                          ? "bg-gradient-to-t from-amber-500/80 to-amber-300 group-hover:from-amber-400 group-hover:to-amber-200"
                          : "bg-white/5"
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 grid grid-cols-10 gap-1.5 text-center text-[10px] font-medium text-slate-400 sm:gap-2">
              {stats.ratingDistribution.map((bucket) => (
                <span key={bucket.score}>
                  {Number.isInteger(bucket.score) ? `${bucket.score}★` : "½"}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Top Genres */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-400/25 bg-teal-500/10 text-teal-300">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Top Genres</h3>
              <p className="text-[11px] text-slate-400">Click any genre to filter your library</p>
            </div>
          </div>
          {activeGenre && (
            <button
              type="button"
              onClick={() => onSelectGenre("")}
              className="text-[11px] font-semibold text-amber-300 hover:underline"
            >
              Clear filter
            </button>
          )}
        </div>

        {stats.topGenres.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-white/10 bg-[#080b12] py-8 text-center text-xs text-slate-400">
            Track titles to reveal your signature genres.
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {stats.topGenres.slice(0, 6).map((genre) => {
              const pct = Math.max(8, Math.round((genre.count / maxGenreCount) * 100));
              const isSelected = activeGenre === genre.slug;
              return (
                <button
                  key={genre.slug}
                  type="button"
                  onClick={() => onSelectGenre(isSelected ? "" : genre.slug)}
                  className={`block w-full rounded-lg p-1.5 text-left transition ${
                    isSelected ? "bg-amber-400/15 ring-1 ring-amber-400/40" : "hover:bg-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`font-semibold ${isSelected ? "text-amber-200" : "text-slate-200"}`}
                    >
                      {genre.name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {genre.count} {genre.count === 1 ? "title" : "titles"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/5">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${
                        isSelected
                          ? "bg-gradient-to-r from-amber-500 to-amber-300"
                          : "bg-gradient-to-r from-teal-500/80 to-emerald-400"
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Format Split & Milestones */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-400/25 bg-sky-500/10 text-sky-300">
            <Film className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Movies vs. Series & Milestones</h3>
            <p className="text-[11px] text-slate-400">Library balance and viewing habits</p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-amber-200">
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                Movies: {stats.moviesCount} ({moviesPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5 text-teal-200">
                <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                Series: {stats.seriesCount} ({seriesPct}%)
              </span>
            </div>
            <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-white/5">
              {totalTyped > 0 && (
                <>
                  <div
                    style={{ width: `${moviesPct}%` }}
                    className="h-full bg-gradient-to-r from-amber-500 to-amber-300"
                  />
                  <div
                    style={{ width: `${seriesPct}%` }}
                    className="h-full bg-gradient-to-r from-teal-500 to-cyan-300"
                  />
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-white/10 bg-[#080b12] p-3">
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <Repeat2 className="h-3 w-3 text-violet-300" aria-hidden="true" />
                Rewatches
              </div>
              <div className="mt-1 text-lg font-bold text-white">{stats.totalRewatches}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#080b12] p-3">
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <Tv className="h-3 w-3 text-teal-300" aria-hidden="true" />
                Finished TV
              </div>
              <div className="mt-1 text-lg font-bold text-white">
                {stats.completedSeriesCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#080b12] p-3">
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <Globe2 className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                Countries
              </div>
              <div className="mt-1 text-lg font-bold text-white">
                {stats.distinctCountries.length}
              </div>
            </div>
          </div>

          {stats.distinctCountries.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {stats.distinctCountries.slice(0, 14).map((code) => (
                <span
                  key={code}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-slate-300"
                >
                  {code}
                </span>
              ))}
              {stats.distinctCountries.length > 14 && (
                <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                  +{stats.distinctCountries.length - 14} more
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. Watched by Year Timeline */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10 text-violet-300">
            <Calendar className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Watched Timeline</h3>
            <p className="text-[11px] text-slate-400">Titles logged with watch dates by year</p>
          </div>
        </div>

        {recentYears.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-white/10 bg-[#080b12] py-8 text-center text-xs text-slate-400">
            Mark titles as Watched to build your annual cinema log.
          </div>
        ) : (
          <div className="mt-5">
            <div className="flex h-32 items-end gap-2.5">
              {recentYears.map((item) => {
                const heightPct = Math.max(14, Math.round((item.count / maxYearCount) * 100));
                return (
                  <div
                    key={item.year}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  >
                    <span className="text-[11px] font-bold text-slate-200">{item.count}</span>
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full max-w-[44px] rounded-t-lg bg-gradient-to-t from-violet-500/75 to-sky-300"
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex gap-2.5 text-center text-[11px] font-medium text-slate-400">
              {recentYears.map((item) => (
                <span key={item.year} className="flex-1">
                  {item.year}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
