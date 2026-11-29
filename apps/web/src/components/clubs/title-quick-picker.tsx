"use client";

import React, { useEffect, useState } from "react";
import { Film, Loader2, Search, X } from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import type { CommunityTitlePreviewDto } from "./types";

interface TitleQuickPickerProps {
  selected: CommunityTitlePreviewDto | null;
  onSelect: (title: CommunityTitlePreviewDto | null) => void;
  placeholder?: string;
}

export function TitleQuickPicker({
  selected,
  onSelect,
  placeholder = "Search 1,000+ movies & series...",
}: TitleQuickPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CommunityTitlePreviewDto[]>([]);
  const [loading, setLoading] = useState(false);

  const { debouncedQuery, flushNow } = useDebouncedSearchQuery(query, {
    delayMs: 400,
    minLength: 2,
  });

  useEffect(() => {
    if (debouncedQuery.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    const path = `/v1/catalog/titles?q=${encodeURIComponent(debouncedQuery)}&limit=6`;
    const cached = getCachedSearch<{ items?: CommunityTitlePreviewDto[] }>(path);
    if (cached) {
      setResults(cached.items ?? []);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    void cachedSearchRequest<{
      items: Array<{
        id: string;
        canonicalTitle: string;
        releaseYear: number | null;
        posterUrl: string | null;
      }>;
    }>(path, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setResults(res.items ?? []);
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) setResults([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [debouncedQuery]);

  if (selected) {
    const poster = optimizePosterUrl(selected.posterUrl, "w185");
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="h-11 w-8 shrink-0 overflow-hidden rounded-md bg-[#141926]">
            {poster ? (
              <img
                src={poster}
                alt={selected.canonicalTitle}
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
            <p className="truncate text-xs font-extrabold text-white">{selected.canonicalTitle}</p>
            {selected.releaseYear && (
              <p className="text-[10px] text-amber-200/80">{selected.releaseYear}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label="Clear selected film"
          onClick={() => onSelect(null)}
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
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
          placeholder={placeholder}
          className="w-full rounded-xl border border-white/15 bg-[#080b12] py-2 pl-9 pr-9 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
        />
        {loading ? (
          <Loader2
            className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-amber-300"
            aria-hidden="true"
          />
        ) : query ? (
          <button
            type="button"
            aria-label="Clear film search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              flushNow("");
            }}
            className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {results.length > 0 && (
        <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-white/10 bg-[#080b12] p-1.5 sm:grid-cols-2">
          {results.map((item) => {
            const poster = optimizePosterUrl(item.posterUrl, "w185");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item);
                  setQuery("");
                  setResults([]);
                }}
                className="flex items-center gap-2 rounded-lg border border-transparent bg-[#111623] p-1.5 text-left transition hover:border-amber-400/50"
              >
                <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-[#182034]">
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
                      <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-white">
                    {item.canonicalTitle}
                  </p>
                  <p className="text-[10px] text-slate-400">{item.releaseYear ?? "Catalog"}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
