"use client";

import React, { useEffect, useState } from "react";
import { Film, Loader2, Search, X } from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import type { CommunityTitlePreviewDto } from "./types";

interface TitleQuickPickerProps {
  selected: CommunityTitlePreviewDto | null;
  onSelect: (title: CommunityTitlePreviewDto | null) => void;
  placeholder?: string;
}

export function TitleQuickPicker({
  selected,
  onSelect,
  placeholder = "Search 926+ movies & series...",
}: TitleQuickPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CommunityTitlePreviewDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      setLoading(true);
      void apiRequest<{
        items: Array<{
          id: string;
          canonicalTitle: string;
          releaseYear: number | null;
          posterUrl: string | null;
        }>;
      }>(`/v1/catalog/titles?q=${encodeURIComponent(trimmed)}&limit=6`)
        .then((res) => setResults(res.items ?? []))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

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
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-white/15 bg-[#080b12] py-2 pl-9 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
        />
        {loading && (
          <Loader2
            className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-amber-300"
            aria-hidden="true"
          />
        )}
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
