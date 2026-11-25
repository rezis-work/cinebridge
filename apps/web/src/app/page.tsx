"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Film, Search, SlidersHorizontal, Sparkles, Tv } from "lucide-react";
import { AttributionBar, Badge, DegradedBanner } from "@/components/ui";
import { apiRequest } from "@/lib/api-client";
import type { CatalogSearchResultDto, TitleSummaryDto } from "@/lib/types";

export default function DiscoverPage() {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | "MOVIE" | "SERIES">("");
  const [genreFilter, setGenreFilter] = useState("");
  const [yearFrom, setYearFrom] = useState("");
  const [runtimeMax, setRuntimeMax] = useState("");
  const [results, setResults] = useState<CatalogSearchResultDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (typeFilter) params.set("type", typeFilter);
      if (genreFilter.trim()) params.set("genre", genreFilter.trim());
      if (yearFrom.trim()) params.set("yearFrom", yearFrom.trim());
      if (runtimeMax.trim()) params.set("runtimeMax", runtimeMax.trim());
      params.set("limit", "24");

      const data = await apiRequest<CatalogSearchResultDto>(
        `/v1/catalog/titles?${params.toString()}`,
      );
      setResults(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog");
    } finally {
      setLoading(false);
    }
  }, [query, typeFilter, genreFilter, yearFrom, runtimeMax]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCatalog();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchCatalog]);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#141a29] via-[#111521] to-[#0b0e16] p-6 sm:p-8">
        <div className="max-w-3xl">
          <Badge variant="gold">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Discover • Collect • Cinema Diary
          </Badge>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Discover films. Remember every cinema visit.
          </h1>
          <p className="mt-2 text-sm text-slate-300 sm:text-base">
            Search our normalized catalog with typo tolerance, check country-aware legal streaming
            availability, curate shareable collections, and keep a private cinema memory album.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchCatalog();
          }}
          role="search"
          aria-label="Search movies and TV series"
          className="mt-6 space-y-3"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="catalog-search-input" className="sr-only">
              Search films and series
            </label>
            <input
              id="catalog-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles (e.g. Interstellar, Dune, Severance — typo tolerant)..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Filters:
            </span>
            <select
              aria-label="Filter by media type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "" | "MOVIE" | "SERIES")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
            >
              <option value="">All Types</option>
              <option value="MOVIE">Movies</option>
              <option value="SERIES">TV Series</option>
            </select>

            <input
              aria-label="Filter by genre"
              type="text"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              placeholder="Genre (e.g. Drama)"
              className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
            />

            <input
              aria-label="Released from year"
              type="number"
              min={1888}
              max={2100}
              value={yearFrom}
              onChange={(e) => setYearFrom(e.target.value)}
              placeholder="Year from"
              className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
            />

            <input
              aria-label="Maximum runtime in minutes"
              type="number"
              min={1}
              max={600}
              value={runtimeMax}
              onChange={(e) => setRuntimeMax(e.target.value)}
              placeholder="Max min"
              className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
            />

            {(query || typeFilter || genreFilter || yearFrom || runtimeMax) && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setTypeFilter("");
                  setGenreFilter("");
                  setYearFrom("");
                  setRuntimeMax("");
                }}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:border-slate-500 hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
        </form>
      </section>

      {results && <DegradedBanner sources={results.degradedSources} />}

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      <section aria-labelledby="catalog-results-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="catalog-results-heading" className="text-lg font-semibold text-white">
            {query.trim() ? `Results for "${query.trim()}"` : "Trending & Featured Catalog"}
          </h2>
          {results && (
            <span className="text-xs text-slate-400">{results.items.length} titles shown</span>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
              />
            ))}
          </div>
        ) : results && results.items.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#111521] p-10 text-center">
            <p className="text-base font-medium text-white">No titles matched your filters.</p>
            <p className="mt-1 text-sm text-slate-400">
              Try broadening your search or syncing catalog metadata in the Admin console.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {results?.items.map((title) => (
              <TitleCard key={title.id} title={title} />
            ))}
          </div>
        )}
      </section>

      {results && <AttributionBar attributions={results.attributions} />}
    </div>
  );
}

function TitleCard({ title }: { title: TitleSummaryDto }) {
  return (
    <Link
      href={`/titles/${title.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#111521] transition hover:-translate-y-0.5 hover:border-amber-500/50"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
        {title.posterUrl ? (
          <img
            src={title.posterUrl}
            alt={`${title.canonicalTitle} poster`}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-600">
            {title.type === "SERIES" ? (
              <Tv className="h-10 w-10" aria-hidden="true" />
            ) : (
              <Film className="h-10 w-10" aria-hidden="true" />
            )}
          </div>
        )}
        <div className="absolute left-3 top-3 flex gap-1.5">
          <Badge variant={title.type === "SERIES" ? "emerald" : "gold"}>
            {title.type === "SERIES" ? "Series" : "Film"}
          </Badge>
          {title.releaseYear && <Badge variant="slate">{title.releaseYear}</Badge>}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-1 text-base font-semibold text-white group-hover:text-amber-300">
          {title.canonicalTitle}
        </h3>
        {title.overview && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
            {title.overview}
          </p>
        )}

        <div className="mt-auto pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {title.genres.slice(0, 3).map((g) => (
              <span
                key={g.id}
                className="rounded-md bg-slate-800/90 px-2 py-0.5 text-[11px] text-slate-300"
              >
                {g.name}
              </span>
            ))}
            {title.runtimeMinutes && (
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {title.runtimeMinutes}m
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
