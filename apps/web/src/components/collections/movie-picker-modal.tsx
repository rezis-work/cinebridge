"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Check,
  Clock,
  Film,
  Heart,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  Ticket,
  Tv,
  Wand2,
  X,
} from "lucide-react";
import { apiRequest, formatShortDate, optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import type { TitleSummaryDto } from "@/lib/types";

export interface SelectedPickerItem {
  key: string;
  targetType: "TITLE" | "CINEMA_VISIT";
  titleId?: string;
  cinemaVisitId?: string;
  label: string;
  posterUrl: string | null;
  note?: string;
}

interface MoviePickerModalProps {
  open: boolean;
  collectionName: string;
  existingTitleIds: Set<string>;
  existingVisitIds: Set<string>;
  defaultTab?: "catalog" | "library" | "diary" | "ai";
  onClose: () => void;
  onAddBatch: (items: SelectedPickerItem[], sharedNote: string) => Promise<void>;
}

interface LibraryItemLite {
  id: string;
  titleId: string;
  status: string;
  isFavorite: boolean;
  rating: number | null;
  title: {
    id: string;
    type: string;
    canonicalTitle: string;
    releaseYear: number | null;
    runtimeMinutes?: number | null;
    posterUrl: string | null;
    genres?: Array<{ slug: string; name: string }>;
  } | null;
}

interface DiaryVisitLite {
  id: string;
  titleId: string;
  visitedAt: string;
  format: string;
  manualCinemaName: string | null;
  cinema: { name: string; city: string } | null;
  personalRating: number | null;
  title: {
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
}

interface AiPickItem {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
  reason: string;
}

const DECADES: Array<{ label: string; from?: number; to?: number }> = [
  { label: "All Eras" },
  { label: "2020s", from: 2020, to: 2029 },
  { label: "2010s", from: 2010, to: 2019 },
  { label: "2000s", from: 2000, to: 2009 },
  { label: "90s", from: 1990, to: 1999 },
  { label: "Classics", from: 1900, to: 1989 },
];

const AI_PROMPTS = [
  "Rainy Tokyo neo-noir",
  "Mind-bending sci-fi thrillers",
  "Emotional dramas under 2 hours",
  "90s crime masterpieces",
  "Cozy animated adventures",
];

export function MoviePickerModal({
  open,
  collectionName,
  existingTitleIds,
  existingVisitIds,
  defaultTab = "catalog",
  onClose,
  onAddBatch,
}: MoviePickerModalProps) {
  const [tab, setTab] = useState<"catalog" | "library" | "diary" | "ai">(defaultTab);

  // Batch selection queue (persists across tabs & searches!)
  const [selected, setSelected] = useState<SelectedPickerItem[]>([]);
  const [sharedNote, setSharedNote] = useState("");
  const [adding, setAdding] = useState(false);

  // Tab 1: Catalog Search
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | "MOVIE" | "SERIES">("");
  const [genreFilter, setGenreFilter] = useState("");
  const [decadeIdx, setDecadeIdx] = useState(0);
  const [sortMode, setSortMode] = useState("popularity");
  const [genres, setGenres] = useState<Array<{ slug: string; name: string }>>([]);
  const [catalogItems, setCatalogItems] = useState<TitleSummaryDto[]>([]);
  const [catalogTotal, setCatalogTotal] = useState<number | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Tab 2: My Library
  const [libraryItems, setLibraryItems] = useState<LibraryItemLite[]>([]);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<"ALL" | "FAVS" | "WATCHED" | "WATCH_LATER" | "HIGH">("ALL");
  const [librarySearch, setLibrarySearch] = useState("");

  // Tab 3: Cinema Diary
  const [diaryVisits, setDiaryVisits] = useState<DiaryVisitLite[]>([]);
  const [diaryLoaded, setDiaryLoaded] = useState(false);

  // Tab 4: AI Theme Curator
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPicks, setAiPicks] = useState<AiPickItem[]>([]);
  const [aiSourceLabel, setAiSourceLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab);
    setSelected([]);
    setSharedNote("");
    void apiRequest<{ genres: Array<{ slug: string; name: string }> }>("/v1/catalog/facets")
      .then((res) => setGenres(res.genres ?? []))
      .catch(() => undefined);
  }, [open, defaultTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const { debouncedQuery, flushNow: flushCatalogSearch } = useDebouncedSearchQuery(query, {
    delayMs: 400,
    minLength: 2,
  });

  // Live Catalog Search Effect (400ms text debounce + instant filters + 60s cache + AbortController)
  useEffect(() => {
    if (!open || tab !== "catalog") return;

    const params = new URLSearchParams();
    params.set("limit", "36");
    params.set("sort", sortMode);
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (typeFilter) params.set("type", typeFilter);
    if (genreFilter) params.set("genres", genreFilter);
    const dec = DECADES[decadeIdx];
    if (dec?.from) params.set("yearFrom", String(dec.from));
    if (dec?.to) params.set("yearTo", String(dec.to));

    const path = `/v1/catalog/titles?${params.toString()}`;
    const cached = getCachedSearch<{ items: TitleSummaryDto[]; totalCount?: number }>(path);
    if (cached) {
      setCatalogItems(cached.items);
      setCatalogTotal(typeof cached.totalCount === "number" ? cached.totalCount : cached.items.length);
      setCatalogLoading(false);
      return;
    }

    const controller = new AbortController();
    setCatalogLoading(true);
    void cachedSearchRequest<{ items: TitleSummaryDto[]; totalCount?: number }>(
      path,
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setCatalogItems(res.items);
          setCatalogTotal(typeof res.totalCount === "number" ? res.totalCount : res.items.length);
        }
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) setCatalogItems([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, tab, debouncedQuery, typeFilter, genreFilter, decadeIdx, sortMode]);

  // Lazy load Library tab
  useEffect(() => {
    if (!open || tab !== "library" || libraryLoaded) return;
    void apiRequest<{ items: LibraryItemLite[] }>("/v1/me/watch-history?limit=100")
      .then((res) => {
        setLibraryItems(res.items);
        setLibraryLoaded(true);
      })
      .catch(() => setLibraryLoaded(true));
  }, [open, tab, libraryLoaded]);

  // Lazy load Diary tab
  useEffect(() => {
    if (!open || tab !== "diary" || diaryLoaded) return;
    void apiRequest<{ items: DiaryVisitLite[] }>("/v1/cinema-visits?limit=100")
      .then((res) => {
        setDiaryVisits(res.items);
        setDiaryLoaded(true);
      })
      .catch(() => setDiaryLoaded(true));
  }, [open, tab, diaryLoaded]);

  const filteredLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return libraryItems.filter((item) => {
      if (!item.title) return false;
      if (libraryFilter === "FAVS" && !item.isFavorite) return false;
      if (libraryFilter === "WATCHED" && item.status !== "WATCHED" && item.status !== "REWATCH") {
        return false;
      }
      if (libraryFilter === "WATCH_LATER" && item.status !== "WATCH_LATER") return false;
      if (libraryFilter === "HIGH" && (item.rating === null || item.rating < 4)) return false;
      if (q && !item.title.canonicalTitle.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [libraryItems, libraryFilter, librarySearch]);

  if (!open) return null;

  const selectedKeys = new Set(selected.map((s) => s.key));

  const toggleSelect = (item: SelectedPickerItem) => {
    setSelected((prev) =>
      prev.some((x) => x.key === item.key)
        ? prev.filter((x) => x.key !== item.key)
        : [...prev, item],
    );
  };

  const runAiCurator = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? aiPrompt).trim();
    if (prompt.length < 3) return;
    if (promptOverride) setAiPrompt(promptOverride);
    setAiLoading(true);
    setAiPicks([]);
    setAiSourceLabel(null);
    try {
      try {
        const res = await apiRequest<{
          titles: Array<{ id: string; canonicalTitle: string; releaseYear: number | null; reason: string }>;
        }>("/v1/ai/collections/suggest", {
          method: "POST",
          body: JSON.stringify({ themePrompt: prompt, maxTitles: 8 }),
        });

        // Enrich posters in parallel via catalog detail/search
        const enriched = await Promise.all(
          res.titles.map(async (t) => {
            const d = await apiRequest<{ posterUrl?: string | null }>(
              `/v1/catalog/titles/${t.id}`,
            ).catch(() => null);
            return {
              id: t.id,
              canonicalTitle: t.canonicalTitle,
              releaseYear: t.releaseYear,
              posterUrl: d?.posterUrl ?? null,
              reason: t.reason,
            };
          }),
        );
        setAiPicks(enriched);
        setAiSourceLabel("AI Theme Curator");
      } catch {
        // Smart multi-keyword catalog fallback when AI consent/quota unavailable
        const keywords = prompt
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 2 && !["the", "and", "for", "with", "under", "movies", "films"].includes(w));
        const matchedGenre = genres.find((g) =>
          keywords.some(
            (kw) => g.slug.includes(kw) || g.name.toLowerCase().includes(kw),
          ),
        );
        const qs = new URLSearchParams({ limit: "12", sort: "popularity" });
        if (matchedGenre) qs.set("genres", matchedGenre.slug);
        else if (keywords[0]) qs.set("q", keywords[0]);
        if (/\bunder 2\b|\bshort\b|\b90\b/i.test(prompt)) qs.set("runtimeMax", "120");
        if (/\b90s\b/i.test(prompt)) {
          qs.set("yearFrom", "1990");
          qs.set("yearTo", "1999");
        }

        const cat = await apiRequest<{ items: TitleSummaryDto[] }>(
          `/v1/catalog/titles?${qs.toString()}`,
        );
        setAiPicks(
          cat.items.slice(0, 8).map((t) => ({
            id: t.id,
            canonicalTitle: t.canonicalTitle,
            releaseYear: t.releaseYear,
            posterUrl: t.posterUrl,
            reason: `Matches "${prompt}"${t.genres.length > 0 ? ` · ${t.genres.slice(0, 2).map((g) => g.name).join(", ")}` : ""}`,
          })),
        );
        setAiSourceLabel("Smart Catalog Match");
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmBatch = async () => {
    if (selected.length === 0) return;
    setAdding(true);
    try {
      await onAddBatch(selected, sharedNote.trim());
      onClose();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="movie-picker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0d111b] shadow-2xl">
        {/* Top Header + Tabs */}
        <div className="border-b border-white/10 px-4 py-3.5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add to &ldquo;{collectionName}&rdquo;
              </div>
              <h2 id="movie-picker-title" className="mt-0.5 text-lg font-extrabold text-white">
                Movie &amp; Memory Picker
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close movie picker"
              className="rounded-xl border border-white/10 bg-[#141926] p-1.5 text-slate-400 hover:border-white/25 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* 4 Power Tabs */}
          <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: "catalog", label: "Search Catalog (926+)", icon: Search },
                { id: "library", label: "From My Library", icon: Bookmark },
                { id: "diary", label: "From Cinema Diary", icon: Ticket },
                { id: "ai", label: "AI Theme Curator", icon: Wand2 },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    active
                      ? "border-amber-400 bg-amber-400 text-slate-950"
                      : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ============================================================
            TAB 1: COMMAND-STYLE INSTANT CATALOG SEARCH
        ============================================================ */}
        {tab === "catalog" && (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Search + Instant Facets */}
            <div className="space-y-2.5 border-b border-white/10 bg-[#080b12] px-4 py-3 sm:px-6">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-300"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        flushCatalogSearch();
                      } else if (e.key === "Escape" && query) {
                        e.preventDefault();
                        e.stopPropagation();
                        setQuery("");
                        flushCatalogSearch("");
                      }
                    }}
                    placeholder="Search any movie or series by title… (click posters to multi-select)"
                    className="w-full rounded-xl border border-white/15 bg-[#111623] py-2.5 pl-9 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                  />
                  {catalogLoading ? (
                    <Loader2
                      className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-300"
                      aria-hidden="true"
                    />
                  ) : query ? (
                    <button
                      type="button"
                      aria-label="Clear catalog search"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setQuery("");
                        flushCatalogSearch("");
                      }}
                      className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <select
                  aria-label="Sort catalog search"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value)}
                  className="rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-semibold text-white"
                >
                  <option value="popularity">Sort: Popular</option>
                  <option value="newest">Sort: Newest</option>
                  <option value="oldest">Sort: Oldest</option>
                  <option value="title_asc">Sort: Title A–Z</option>
                  <option value="runtime_asc">Sort: Shortest</option>
                  <option value="runtime_desc">Sort: Longest</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Media Type */}
                <div className="inline-flex rounded-lg border border-white/10 bg-[#111623] p-0.5 text-[11px] font-bold">
                  {(
                    [
                      { v: "", l: "All" },
                      { v: "MOVIE", l: "Movies" },
                      { v: "SERIES", l: "Series" },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.l}
                      type="button"
                      onClick={() => setTypeFilter(o.v)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        typeFilter === o.v
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {o.l}
                    </button>
                  ))}
                </div>

                {/* Genre Select */}
                <select
                  aria-label="Filter by genre"
                  value={genreFilter}
                  onChange={(e) => setGenreFilter(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
                >
                  <option value="">All Genres</option>
                  {genres.map((g) => (
                    <option key={g.slug} value={g.slug}>
                      {g.name}
                    </option>
                  ))}
                </select>

                {/* Decade Pills */}
                <div className="flex flex-wrap items-center gap-1">
                  {DECADES.map((d, idx) => (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setDecadeIdx(idx)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                        decadeIdx === idx
                          ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                          : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                {catalogTotal !== null && (
                  <span className="ml-auto text-[11px] text-slate-400">
                    {catalogTotal.toLocaleString()} results
                  </span>
                )}
              </div>
            </div>

            {/* Results Poster Grid */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {catalogItems.length === 0 && !catalogLoading ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  No titles matched your search. Try another title or clear a filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {catalogItems.map((t) => {
                    const alreadyIn = existingTitleIds.has(t.id);
                    const key = `title:${t.id}`;
                    const isPicked = selectedKeys.has(key);
                    const poster = optimizePosterUrl(t.posterUrl, "w342");

                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={alreadyIn}
                        onClick={() =>
                          toggleSelect({
                            key,
                            targetType: "TITLE",
                            titleId: t.id,
                            label: t.canonicalTitle,
                            posterUrl: t.posterUrl,
                          })
                        }
                        className={`cb-card group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                          alreadyIn
                            ? "cursor-not-allowed border-emerald-400/25 bg-[#090d14] opacity-65"
                            : isPicked
                              ? "border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/60"
                              : "border-white/10 bg-[#080b12] hover:border-amber-400/50"
                        }`}
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#141926]">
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
                              {t.type === "SERIES" ? (
                                <Tv className="h-7 w-7" aria-hidden="true" />
                              ) : (
                                <Film className="h-7 w-7" aria-hidden="true" />
                              )}
                            </div>
                          )}

                          {/* Top-right selection badge */}
                          <div className="absolute right-1.5 top-1.5">
                            {alreadyIn ? (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-extrabold text-slate-950">
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                In List
                              </span>
                            ) : isPicked ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                                <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                              </span>
                            ) : (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-[#06070b]/80 text-white opacity-85 group-hover:border-amber-400 group-hover:text-amber-300">
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>

                          {t.runtimeMinutes && (
                            <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded bg-[#06070b]/85 px-1.5 py-0.5 text-[9px] font-semibold text-slate-200">
                              <Clock className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                              {t.runtimeMinutes}m
                            </span>
                          )}
                        </div>

                        <div className="p-2">
                          <p className="line-clamp-1 text-xs font-bold text-white">
                            {t.canonicalTitle}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-400">
                            {t.releaseYear ?? "—"} · {t.type === "SERIES" ? "Series" : "Movie"}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================
            TAB 2: FROM MY LIBRARY
        ============================================================ */}
        {tab === "library" && (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#080b12] px-4 py-3 sm:px-6">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && librarySearch) {
                      e.preventDefault();
                      e.stopPropagation();
                      setLibrarySearch("");
                    }
                  }}
                  placeholder="Filter your library…"
                  className="w-full rounded-xl border border-white/10 bg-[#111623] py-1.5 pl-8 pr-8 text-xs text-white"
                />
                {librarySearch && (
                  <button
                    type="button"
                    aria-label="Clear library filter"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setLibrarySearch("")}
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "FAVS", label: "Favorites ♥" },
                    { id: "WATCHED", label: "Watched" },
                    { id: "WATCH_LATER", label: "Watchlist" },
                    { id: "HIGH", label: "4★+" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLibraryFilter(f.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                      libraryFilter === f.id
                        ? "border-amber-400 bg-amber-400 text-slate-950"
                        : "border-white/10 bg-[#141926] text-slate-300"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {!libraryLoaded ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading your library…
                </div>
              ) : filteredLibrary.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  No titles found in this library filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {filteredLibrary.map((entry) => {
                    const t = entry.title!;
                    const alreadyIn = existingTitleIds.has(entry.titleId);
                    const key = `title:${entry.titleId}`;
                    const isPicked = selectedKeys.has(key);
                    const poster = optimizePosterUrl(t.posterUrl, "w342");

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        disabled={alreadyIn}
                        onClick={() =>
                          toggleSelect({
                            key,
                            targetType: "TITLE",
                            titleId: entry.titleId,
                            label: t.canonicalTitle,
                            posterUrl: t.posterUrl,
                          })
                        }
                        className={`cb-card relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                          alreadyIn
                            ? "cursor-not-allowed border-emerald-400/25 bg-[#090d14] opacity-65"
                            : isPicked
                              ? "border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/60"
                              : "border-white/10 bg-[#080b12] hover:border-amber-400/50"
                        }`}
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#141926]">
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
                              <Film className="h-7 w-7" aria-hidden="true" />
                            </div>
                          )}

                          <div className="absolute right-1.5 top-1.5">
                            {alreadyIn ? (
                              <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-extrabold text-slate-950">
                                In List
                              </span>
                            ) : isPicked ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-slate-950">
                                <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                              </span>
                            ) : (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-[#06070b]/80 text-white">
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>

                          <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1">
                            {entry.isFavorite && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-white">
                                <Heart className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              </span>
                            )}
                            {entry.rating !== null && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950">
                                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                {entry.rating}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-2">
                          <p className="line-clamp-1 text-xs font-bold text-white">
                            {t.canonicalTitle}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {t.releaseYear ?? "—"} · {entry.status.replace("_", " ")}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================
            TAB 3: FROM CINEMA DIARY (CINEMA_VISIT ITEMS)
        ============================================================ */}
        {tab === "diary" && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {!diaryLoaded ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Loading your cinema visits…
              </div>
            ) : diaryVisits.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No cinema visits logged in your diary yet. Log screenings in Cinema Diary to attach
                theatrical memories here!
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {diaryVisits.map((v) => {
                  const alreadyIn = existingVisitIds.has(v.id);
                  const key = `visit:${v.id}`;
                  const isPicked = selectedKeys.has(key);
                  const poster = optimizePosterUrl(v.title?.posterUrl, "w185");
                  const venue = v.cinema?.name || v.manualCinemaName || "Cinema Visit";

                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={alreadyIn}
                      onClick={() =>
                        toggleSelect({
                          key,
                          targetType: "CINEMA_VISIT",
                          cinemaVisitId: v.id,
                          label: `${v.title?.canonicalTitle ?? "Cinema Visit"} (${venue})`,
                          posterUrl: v.title?.posterUrl ?? null,
                        })
                      }
                      className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                        alreadyIn
                          ? "cursor-not-allowed border-emerald-400/25 bg-[#090d14] opacity-65"
                          : isPicked
                            ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50"
                            : "border-white/10 bg-[#080b12] hover:border-amber-400/50"
                      }`}
                    >
                      <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
                        {poster ? (
                          <img
                            src={poster}
                            alt={v.title?.canonicalTitle ?? "Poster"}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            <Ticket className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">
                          {v.title?.canonicalTitle ?? "Cinema Visit"}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          {venue} · {formatShortDate(v.visitedAt)}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-bold text-amber-200">
                            {v.format.replace("_", " ")}
                          </span>
                          {v.personalRating !== null && (
                            <span className="text-amber-300 font-bold">★ {v.personalRating}</span>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">
                        {alreadyIn ? (
                          <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                            In List
                          </span>
                        ) : isPicked ? (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-slate-950">
                            <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                          </span>
                        ) : (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 text-slate-300">
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            TAB 4: AI THEME CURATOR
        ============================================================ */}
        {tab === "ai" && (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="space-y-3 border-b border-white/10 bg-[#080b12] px-4 py-4 sm:px-6">
              <div className="flex flex-wrap gap-2">
                <input
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void runAiCurator();
                    }
                  }}
                  placeholder='Describe a vibe, mood, or theme (e.g. "Rainy Tokyo neo-noir")…'
                  className="min-w-[220px] flex-1 rounded-xl border border-white/15 bg-[#111623] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={aiLoading || aiPrompt.trim().length < 3}
                  onClick={() => void runAiCurator()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                >
                  {aiLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wand2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  Curate Films
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400">Ideas:</span>
                {AI_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void runAiCurator(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
                  >
                    <Sparkles className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {aiLoading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-300" aria-hidden="true" />
                  Curating matching catalog titles…
                </div>
              ) : aiPicks.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400">
                  Enter any mood, era, or visual vibe above and click{" "}
                  <strong className="text-white">Curate Films</strong>.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-200">
                      {aiSourceLabel} · {aiPicks.length} picks
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const addable = aiPicks.filter((p) => !existingTitleIds.has(p.id));
                        setSelected((prev) => {
                          const existing = new Set(prev.map((x) => x.key));
                          const extras: SelectedPickerItem[] = [];
                          for (const p of addable) {
                            const key = `title:${p.id}`;
                            if (!existing.has(key)) {
                              extras.push({
                                key,
                                targetType: "TITLE",
                                titleId: p.id,
                                label: p.canonicalTitle,
                                posterUrl: p.posterUrl,
                                note: p.reason,
                              });
                            }
                          }
                          return [...prev, ...extras];
                        });
                      }}
                      className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      Select All Picks
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {aiPicks.map((p) => {
                      const alreadyIn = existingTitleIds.has(p.id);
                      const key = `title:${p.id}`;
                      const isPicked = selectedKeys.has(key);
                      const poster = optimizePosterUrl(p.posterUrl, "w185");

                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={alreadyIn}
                          onClick={() =>
                            toggleSelect({
                              key,
                              targetType: "TITLE",
                              titleId: p.id,
                              label: p.canonicalTitle,
                              posterUrl: p.posterUrl,
                              note: p.reason,
                            })
                          }
                          className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition ${
                            alreadyIn
                              ? "cursor-not-allowed border-emerald-400/25 bg-[#090d14] opacity-65"
                              : isPicked
                                ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50"
                                : "border-white/10 bg-[#080b12] hover:border-amber-400/50"
                          }`}
                        >
                          <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
                            {poster ? (
                              <img
                                src={poster}
                                alt={p.canonicalTitle}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-600">
                                <Film className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-white">
                              {p.canonicalTitle}
                              {p.releaseYear ? (
                                <span className="ml-1.5 text-xs font-normal text-slate-400">
                                  ({p.releaseYear})
                                </span>
                              ) : null}
                            </p>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                              {p.reason}
                            </p>
                          </div>
                          <div className="shrink-0 pt-0.5">
                            {alreadyIn ? (
                              <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                                In List
                              </span>
                            ) : isPicked ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-slate-950">
                                <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                              </span>
                            ) : (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 text-slate-300">
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================
            FLOATING RAPID MULTI-SELECT BATCH BAR
        ============================================================ */}
        <div className="border-t border-white/10 bg-[#090c14] px-4 py-3 sm:px-6">
          {selected.length > 0 && (
            <div className="no-scrollbar mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {selected.map((item) => (
                <span
                  key={item.key}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 py-0.5 pl-2.5 pr-1.5 text-[11px] font-semibold text-amber-100"
                >
                  <span className="max-w-[140px] truncate">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => toggleSelect(item)}
                    aria-label={`Deselect ${item.label}`}
                    className="rounded-full p-0.5 text-amber-200 hover:bg-amber-400/20"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setSelected([])}
                className="shrink-0 text-[11px] font-semibold text-slate-400 hover:text-rose-300"
              >
                Clear all
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={sharedNote}
              onChange={(e) => setSharedNote(e.target.value)}
              placeholder="Optional curator note for selected items…"
              className="flex-1 rounded-xl border border-white/10 bg-[#0d111b] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selected.length === 0 || adding}
                onClick={() => void handleConfirmBatch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {adding ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Adding…
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add {selected.length > 0 ? `${selected.length} Selected` : "Selected"}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
