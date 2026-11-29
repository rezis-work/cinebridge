"use client";

import React, { useEffect, useState } from "react";
import { Bookmark, Check, Film, Loader2, Search, Sparkles, X } from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import type { TitleSummaryDto } from "@/lib/types";

interface MovieSearchPickerProps {
  selectedTitle: TitleSummaryDto | null;
  onSelect: (title: TitleSummaryDto) => void;
  quickPicks: TitleSummaryDto[];
  quickPickLabel?: string;
}

export function MovieSearchPicker({
  selectedTitle,
  onSelect,
  quickPicks,
  quickPickLabel = "Quick Picks",
}: MovieSearchPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TitleSummaryDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [changing, setChanging] = useState(!selectedTitle);

  const { debouncedQuery, flushNow } = useDebouncedSearchQuery(query, {
    delayMs: 400,
    minLength: 2,
  });

  useEffect(() => {
    if (!selectedTitle) setChanging(true);
  }, [selectedTitle]);

  useEffect(() => {
    if (debouncedQuery.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    const path = `/v1/catalog/titles?q=${encodeURIComponent(debouncedQuery)}&limit=12`;
    const cached = getCachedSearch<{ items: TitleSummaryDto[] }>(path);
    if (cached) {
      setResults(cached.items);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    void cachedSearchRequest<{ items: TitleSummaryDto[] }>(path, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setResults(res.items);
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) setResults([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearching(false);
      });

    return () => {
      controller.abort();
    };
  }, [debouncedQuery]);

  // Locked-in selected state
  if (selectedTitle && !changing) {
    const poster = optimizePosterUrl(selectedTitle.posterUrl, "w185");
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-[#080b12] p-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
            {poster ? (
              <img
                src={poster}
                alt={selectedTitle.canonicalTitle}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-600">
                <Film className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <Check className="h-3 w-3" aria-hidden="true" />
              Selected Film
            </div>
            <p className="truncate text-sm font-bold text-white">
              {selectedTitle.canonicalTitle}
            </p>
            <p className="text-xs text-slate-400">
              {[
                selectedTitle.releaseYear,
                selectedTitle.type === "SERIES" ? "Series" : "Movie",
                selectedTitle.runtimeMinutes ? `${selectedTitle.runtimeMinutes}m` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setChanging(true);
            setQuery("");
          }}
          className="shrink-0 rounded-xl border border-white/15 bg-[#141926] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
        >
          Change
        </button>
      </div>
    );
  }

  const displayedList = debouncedQuery.length >= 2 ? results : quickPicks;

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
      {/* Live Search Input */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-300"
          aria-hidden="true"
        />
        <input
          type="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              flushNow();
            } else if (e.key === "Escape" && query) {
              e.preventDefault();
              setQuery("");
              flushNow("");
            }
          }}
          placeholder="Search all 1,000+ movies & series (e.g. Dune, Interstellar, Oppenheimer)…"
          className="w-full rounded-xl border border-white/15 bg-[#111623] py-2.5 pl-9 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
        />
        {searching ? (
          <Loader2
            className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-300"
            aria-hidden="true"
          />
        ) : query ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              flushNow("");
            }}
            aria-label="Clear movie search"
            className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Results / Quick Picks Header */}
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          {debouncedQuery.length >= 2 ? (
            <>
              <Sparkles className="h-3 w-3 text-amber-300" aria-hidden="true" />
              Search Results ({results.length})
            </>
          ) : (
            <>
              <Bookmark className="h-3 w-3 text-amber-300" aria-hidden="true" />
              {quickPickLabel}
            </>
          )}
        </span>
        {selectedTitle && (
          <button
            type="button"
            onClick={() => setChanging(false)}
            className="normal-case text-amber-300 hover:underline"
          >
            Keep {selectedTitle.canonicalTitle}
          </button>
        )}
      </div>

      {/* Poster Results Grid */}
      {displayedList.length === 0 ? (
        <p className="py-5 text-center text-xs text-slate-400">
          {searching
            ? "Searching catalog…"
            : query.trim()
              ? `No titles found matching "${query.trim()}". Try another spelling.`
              : "Type any movie title above to search the catalog."}
        </p>
      ) : (
        <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
          {displayedList.map((t) => {
            const poster = optimizePosterUrl(t.posterUrl, "w185");
            const isSelected = selectedTitle?.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onSelect(t);
                  setChanging(false);
                }}
                className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                  isSelected
                    ? "border-amber-400 bg-amber-500/15"
                    : "border-white/10 bg-[#111623] hover:border-amber-400/50 hover:bg-[#171e2e]"
                }`}
              >
                <div className="h-12 w-8 shrink-0 overflow-hidden rounded-md border border-white/10 bg-[#1a2133]">
                  {poster ? (
                    <img
                      src={poster}
                      alt={t.canonicalTitle}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-600">
                      <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">{t.canonicalTitle}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {t.releaseYear ?? "—"} · {t.type === "SERIES" ? "Series" : "Movie"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
