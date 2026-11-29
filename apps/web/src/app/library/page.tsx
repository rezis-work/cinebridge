"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Film,
  Heart,
  Hourglass,
  LayoutGrid,
  List,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ImportHistoryModal } from "@/components/library/import-history-modal";
import { LibraryCard } from "@/components/library/library-card";
import { TasteInsights } from "@/components/library/taste-insights";
import { TonightPicker } from "@/components/library/tonight-picker";
import { MySubscriptionsModal } from "@/components/streaming/my-subscriptions-modal";
import {
  formatDaysEquivalent,
  formatDuration,
  formatDurationCompact,
  getEntryRuntime,
  STATUS_META,
  WATCH_STATUS_ORDER,
  type CollectionSummaryDto,
  type WatchEntryDto,
  type WatchStatsDto,
  type WatchStatus,
} from "@/components/library/types";
import { apiRequest } from "@/lib/api-client";
import { getCookie, setPreferenceCookie } from "@/lib/cookies";
import {
  fetchBatchAvailability,
  type TitleWatchBadgesDto,
} from "@/lib/streaming-services";

type SortMode =
  | "UPDATED_DESC"
  | "RATING_DESC"
  | "RUNTIME_ASC"
  | "RUNTIME_DESC"
  | "YEAR_DESC"
  | "TITLE_ASC";

type RatingFilter = "ALL" | "HIGH" | "UNRATED";
type TypeFilter = "ALL" | "MOVIE" | "SERIES";

interface ToastState {
  message: string;
  tone: "success" | "error";
}

export default function LibraryPage() {
  const { account, loading: authLoading, country, selectedStreamingServices } = useAuth();

  // Data state
  const [entries, setEntries] = useState<WatchEntryDto[]>([]);
  const [availabilityByTitle, setAvailabilityByTitle] = useState<
    Record<string, TitleWatchBadgesDto>
  >({});
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [stats, setStats] = useState<WatchStatsDto | null>(null);
  const [collections, setCollections] = useState<CollectionSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyTitleId, setBusyTitleId] = useState<string | null>(null);

  // Panels & modals
  const [showInsights, setShowInsights] = useState(true);
  const [showTonightPicker, setShowTonightPicker] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [subsModalOpen, setSubsModalOpen] = useState(false);
  const [activateStreamableAfterSave, setActivateStreamableAfterSave] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Filters & view state
  const [statusFilter, setStatusFilter] = useState<"" | WatchStatus>("");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [streamableTonightOnly, setStreamableTonightOnly] = useState(false);
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("ALL");
  const [genreFilter, setGenreFilter] = useState("");
  const [maxRuntimeFilter, setMaxRuntimeFilter] = useState<number | null>(null);
  const [sortMode, setSortModeState] = useState<SortMode>("UPDATED_DESC");
  const [viewMode, setViewModeState] = useState<"grid" | "list">("grid");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedView = getCookie("cb_library_view") || window.localStorage.getItem("cb_library_view");
    if (savedView === "grid" || savedView === "list") {
      setViewModeState(savedView);
    }
    const savedSort = getCookie("cb_library_sort") || window.localStorage.getItem("cb_library_sort");
    if (
      savedSort === "UPDATED_DESC" ||
      savedSort === "RATING_DESC" ||
      savedSort === "RUNTIME_ASC" ||
      savedSort === "RUNTIME_DESC" ||
      savedSort === "YEAR_DESC" ||
      savedSort === "TITLE_ASC"
    ) {
      setSortModeState(savedSort);
    }
  }, []);

  const setViewMode = useCallback((mode: "grid" | "list") => {
    setViewModeState(mode);
    setPreferenceCookie("cb_library_view", mode, 180);
    try {
      window.localStorage.setItem("cb_library_view", mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setSortMode = useCallback((mode: SortMode) => {
    setSortModeState(mode);
    setPreferenceCookie("cb_library_sort", mode, 180);
    try {
      window.localStorage.setItem("cb_library_sort", mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const showToast = useCallback((message: string, tone: "success" | "error" = "success") => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const fetchAllWatchHistory = useCallback(async (): Promise<WatchEntryDto[]> => {
    const collected: WatchEntryDto[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page++) {
      const qs: string = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
      const res: { items: WatchEntryDto[]; nextCursor: string | null } = await apiRequest(
        `/v1/me/watch-history${qs}`,
      );
      collected.push(...res.items);
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }
    return collected;
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const statsRes = await apiRequest<WatchStatsDto>("/v1/me/watch-history/stats");
      setStats(statsRes);
    } catch {
      // Keep existing stats if background refresh fails
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!account) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [allEntries, statsRes, colRes] = await Promise.all([
        fetchAllWatchHistory(),
        apiRequest<WatchStatsDto>("/v1/me/watch-history/stats"),
        apiRequest<{ items: CollectionSummaryDto[] }>("/v1/collections?limit=30").catch(() => ({
          items: [],
        })),
      ]);
      setEntries(allEntries);
      setStats(statsRes);
      setCollections(colRes.items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load your library.", "error");
    } finally {
      setLoading(false);
    }
  }, [account, fetchAllWatchHistory, showToast]);

  useEffect(() => {
    if (!authLoading) void loadAll();
  }, [authLoading, loadAll]);

  // Derived data
  const watchlistEntries = useMemo(
    () => entries.filter((e) => e.status === "WATCH_LATER"),
    [entries],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<WatchStatus, number> = {
      WATCH_LATER: 0,
      WATCHING: 0,
      WATCHED: 0,
      REWATCH: 0,
      DROPPED: 0,
    };
    for (const e of entries) {
      if (e.status in counts) counts[e.status] += 1;
    }
    return counts;
  }, [entries]);

  const allGenres = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; count: number }>();
    for (const entry of entries) {
      for (const g of entry.title?.genres ?? []) {
        const prev = map.get(g.slug);
        if (prev) prev.count += 1;
        else map.set(g.slug, { slug: g.slug, name: g.name, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [entries]);

  // Batch-load live streaming availability for library & watchlist titles
  const entryTitleIdsKey = useMemo(
    () =>
      entries
        .slice(0, 48)
        .map((e) => e.titleId)
        .join(","),
    [entries],
  );

  useEffect(() => {
    if (!entryTitleIdsKey) return;
    const ids = entryTitleIdsKey.split(",").filter(Boolean);
    const controller = new AbortController();
    setLoadingAvail(true);
    void fetchBatchAvailability({
      titleIds: ids,
      country,
      services: selectedStreamingServices,
      enrichMissing: true,
      signal: controller.signal,
    })
      .then((byTitle) => {
        if (!controller.signal.aborted) {
          setAvailabilityByTitle(byTitle);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoadingAvail(false);
      });

    return () => {
      controller.abort();
    };
  }, [entryTitleIdsKey, country, selectedStreamingServices]);

  const filteredEntries = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const list = entries.filter((entry) => {
      if (statusFilter && entry.status !== statusFilter) return false;
      if (favoritesOnly && !entry.isFavorite) return false;
      if (streamableTonightOnly && selectedStreamingServices.length > 0) {
        if (!availabilityByTitle[entry.titleId]?.streamableOnMyApps) return false;
      }
      if (typeFilter !== "ALL" && entry.title?.type !== typeFilter) return false;
      if (ratingFilter === "HIGH" && (entry.rating === null || entry.rating < 4)) return false;
      if (ratingFilter === "UNRATED" && entry.rating !== null) return false;
      if (genreFilter && !(entry.title?.genres ?? []).some((g) => g.slug === genreFilter)) {
        return false;
      }
      if (maxRuntimeFilter !== null && getEntryRuntime(entry).minutes > maxRuntimeFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          entry.title?.canonicalTitle ?? "",
          entry.notes ?? "",
          ...(entry.title?.genres ?? []).map((g) => g.name),
          entry.title?.releaseYear ? String(entry.title.releaseYear) : "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortMode) {
        case "RATING_DESC":
          return (b.rating ?? -1) - (a.rating ?? -1);
        case "RUNTIME_ASC":
          return getEntryRuntime(a).minutes - getEntryRuntime(b).minutes;
        case "RUNTIME_DESC":
          return getEntryRuntime(b).minutes - getEntryRuntime(a).minutes;
        case "YEAR_DESC":
          return (b.title?.releaseYear ?? 0) - (a.title?.releaseYear ?? 0);
        case "TITLE_ASC":
          return (a.title?.canonicalTitle ?? "").localeCompare(b.title?.canonicalTitle ?? "");
        case "UPDATED_DESC":
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
    });
    return sorted;
  }, [
    entries,
    statusFilter,
    favoritesOnly,
    streamableTonightOnly,
    selectedStreamingServices.length,
    availabilityByTitle,
    typeFilter,
    ratingFilter,
    genreFilter,
    maxRuntimeFilter,
    deferredSearchQuery,
    sortMode,
  ]);

  const filteredTotalMinutes = useMemo(
    () => filteredEntries.reduce((acc, entry) => acc + getEntryRuntime(entry).minutes, 0),
    [filteredEntries],
  );

  const hasActiveFilters = Boolean(
    statusFilter ||
      searchQuery.trim() ||
      typeFilter !== "ALL" ||
      favoritesOnly ||
      streamableTonightOnly ||
      ratingFilter !== "ALL" ||
      genreFilter ||
      maxRuntimeFilter !== null,
  );

  const clearFilters = () => {
    setStatusFilter("");
    setSearchQuery("");
    setTypeFilter("ALL");
    setFavoritesOnly(false);
    setStreamableTonightOnly(false);
    setRatingFilter("ALL");
    setGenreFilter("");
    setMaxRuntimeFilter(null);
  };

  // Inline mutations
  const handleUpdateEntry = useCallback(
    async (
      entry: WatchEntryDto,
      patch: {
        status?: WatchStatus;
        isFavorite?: boolean;
        rewatchCount?: number;
        notes?: string | null;
      },
    ) => {
      setBusyTitleId(entry.titleId);
      const nextStatus = patch.status ?? entry.status;
      const nextFavorite = patch.isFavorite ?? entry.isFavorite;
      const nextRewatch = patch.rewatchCount ?? entry.rewatchCount;
      const nextNotes = patch.notes !== undefined ? patch.notes : entry.notes;
      const shouldStampWatched =
        (nextStatus === "WATCHED" || nextStatus === "REWATCH") && !entry.watchedAt;

      try {
        const updated = await apiRequest<{
          status: WatchStatus;
          isFavorite: boolean;
          rewatchCount: number;
          watchedAt: string | null;
          notes: string | null;
          updatedAt: string;
        }>(`/v1/me/watch-history/${entry.titleId}`, {
          method: "PUT",
          body: JSON.stringify({
            status: nextStatus,
            isFavorite: nextFavorite,
            rewatchCount: nextRewatch,
            notes: nextNotes,
            ...(shouldStampWatched ? { watchedAt: new Date().toISOString() } : {}),
          }),
        });

        setEntries((prev) =>
          prev.map((item) =>
            item.titleId === entry.titleId
              ? {
                  ...item,
                  status: updated.status,
                  isFavorite: updated.isFavorite,
                  rewatchCount: updated.rewatchCount,
                  watchedAt: updated.watchedAt,
                  notes: updated.notes,
                  updatedAt: updated.updatedAt,
                }
              : item,
          ),
        );

        const titleLabel = entry.title?.canonicalTitle ?? "Title";
        if (patch.status && patch.status !== entry.status) {
          showToast(`Moved "${titleLabel}" to ${STATUS_META[patch.status].label}`);
        } else if (patch.isFavorite !== undefined) {
          showToast(
            patch.isFavorite
              ? `Added "${titleLabel}" to Favorites`
              : `Removed "${titleLabel}" from Favorites`,
          );
        } else if (patch.rewatchCount !== undefined) {
          showToast(`Logged rewatch #${updated.rewatchCount} for "${titleLabel}"`);
        } else if (patch.notes !== undefined) {
          showToast(`Saved note for "${titleLabel}"`);
        }

        void refreshStats();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not update entry.", "error");
      } finally {
        setBusyTitleId(null);
      }
    },
    [refreshStats, showToast],
  );

  const handleRate = useCallback(
    async (entry: WatchEntryDto, score: number | null) => {
      setBusyTitleId(entry.titleId);
      const titleLabel = entry.title?.canonicalTitle ?? "Title";
      try {
        if (score === null) {
          await apiRequest(`/v1/me/ratings/${entry.titleId}`, { method: "DELETE" });
        } else {
          await apiRequest(`/v1/me/ratings/${entry.titleId}`, {
            method: "PUT",
            body: JSON.stringify({ score }),
          });
        }
        setEntries((prev) =>
          prev.map((item) =>
            item.titleId === entry.titleId ? { ...item, rating: score } : item,
          ),
        );
        showToast(
          score === null
            ? `Cleared rating for "${titleLabel}"`
            : `Rated "${titleLabel}" ${score}★`,
        );
        void refreshStats();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not save rating.", "error");
      } finally {
        setBusyTitleId(null);
      }
    },
    [refreshStats, showToast],
  );

  const handleDelete = useCallback(
    async (entry: WatchEntryDto) => {
      setBusyTitleId(entry.titleId);
      const titleLabel = entry.title?.canonicalTitle ?? "Title";
      try {
        await apiRequest(`/v1/me/watch-history/${entry.titleId}`, { method: "DELETE" });
        setEntries((prev) => prev.filter((item) => item.titleId !== entry.titleId));
        showToast(`Removed "${titleLabel}" from your library`);
        void refreshStats();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not remove title.", "error");
      } finally {
        setBusyTitleId(null);
      }
    },
    [refreshStats, showToast],
  );

  const handleAddToCollection = useCallback(
    async (entry: WatchEntryDto, collectionId: string) => {
      setBusyTitleId(entry.titleId);
      const col = collections.find((c) => c.id === collectionId);
      try {
        await apiRequest(`/v1/collections/${collectionId}/items`, {
          method: "POST",
          body: JSON.stringify({
            targetType: "TITLE",
            titleId: entry.titleId,
          }),
        });
        setCollections((prev) =>
          prev.map((c) =>
            c.id === collectionId ? { ...c, itemCount: (c.itemCount ?? 0) + 1 } : c,
          ),
        );
        showToast(`Added to "${col?.name ?? "collection"}"`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not add to collection.",
          "error",
        );
      } finally {
        setBusyTitleId(null);
      }
    },
    [collections, showToast],
  );

  const handleExport = async () => {
    try {
      const data = await apiRequest<Record<string, unknown>>("/v1/me/watch-history/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cinebridge-watch-history.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Exported your watch history as JSON");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Export failed.", "error");
    }
  };

  // Unauthenticated gate
  if (!authLoading && !account) {
    return (
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-8 text-center sm:p-12">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_50%_0%,rgba(245,184,65,0.14),transparent_65%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
            <Bookmark className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Your Personal Cinema Vault
          </h1>
          <p className="text-sm leading-relaxed text-slate-400">
            Track watchlists, calculate exact screen time spent and backlog remaining, pick what
            fits tonight&apos;s free time, import Letterboxd CSVs, and explore your personal taste
            charts.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Sign in to open your library
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const totalWatchedMinutes = stats?.totalWatchedMinutes ?? 0;
  const watchlistMinutes = stats?.watchlistMinutes ?? 0;
  const avgWatchlistRuntime =
    watchlistEntries.length > 0 ? Math.round(watchlistMinutes / watchlistEntries.length) : 0;

  return (
    <div className="space-y-6 pb-10">
      {/* ============================================================
          HERO HEADER + WATCH TIME & BACKLOG DASHBOARD
      ============================================================ */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_90%_at_85%_0%,rgba(245,184,65,0.14),transparent_60%),radial-gradient(ellipse_55%_80%_at_5%_100%,rgba(56,189,248,0.08),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative space-y-6">
          {/* Header Row */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <Film className="h-3 w-3" aria-hidden="true" />
                Personal Cinema Vault
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                My Library
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Every film &amp; series you&apos;ve logged, your screen-time ledger, and your
                evening watchlist.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Import History
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => setShowInsights((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  showInsights
                    ? "border-teal-400/40 bg-teal-500/15 text-teal-200"
                    : "border-white/15 bg-[#141926] text-slate-200 hover:border-white/30"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                Insights
                {showInsights ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Watch-Time & Key Metrics Bento */}
          {loading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="cb-shimmer h-28 rounded-2xl border border-white/10"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Total Time Spent Watching */}
              <div className="rounded-2xl border border-amber-400/25 bg-[#080b12] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Time Watched
                  </span>
                  {(stats?.totalRewatches ?? 0) > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
                      incl. {stats!.totalRewatches} rewatches
                    </span>
                  )}
                </div>
                <p className="mt-2 text-3xl font-extrabold tracking-tight text-white">
                  {formatDuration(totalWatchedMinutes)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {formatDaysEquivalent(totalWatchedMinutes)}
                </p>
              </div>

              {/* Watchlist Backlog Time to Spend */}
              <div className="rounded-2xl border border-sky-400/25 bg-[#080b12] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Hourglass className="h-3.5 w-3.5" aria-hidden="true" />
                    Watchlist Backlog
                  </span>
                  <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-200">
                    {statusCounts.WATCH_LATER} queued
                  </span>
                </div>
                <p className="mt-2 text-3xl font-extrabold tracking-tight text-white">
                  {formatDurationCompact(watchlistMinutes)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {watchlistEntries.length > 0
                    ? `~${formatDuration(avgWatchlistRuntime)} avg per title to spend`
                    : "Queue titles to calculate backlog time"}
                </p>
              </div>

              {/* Tracked & Favorites */}
              <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-rose-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Tracked &amp; Favorites
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {statusCounts.WATCHED} watched
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-3xl font-extrabold tracking-tight text-white">
                    {stats?.totalEntries ?? entries.length}
                  </span>
                  <span className="text-sm font-semibold text-rose-300">
                    ♥ {stats?.favoritesCount ?? 0} favs
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {statusCounts.WATCHING} currently watching · {statusCounts.REWATCH} rewatching
                </p>
              </div>

              {/* Average Rating & World Cinema */}
              <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Rating &amp; Reach
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {stats?.ratedCount ?? 0} rated
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-3xl font-extrabold tracking-tight text-amber-300">
                    {stats?.averageRating ? `${stats.averageRating.toFixed(1)}★` : "—"}
                  </span>
                  <span className="text-xs font-medium text-slate-400">/ 5.0</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {stats?.distinctCountries.length ?? 0}{" "}
                  {(stats?.distinctCountries.length ?? 0) === 1 ? "country" : "countries"} explored
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          FEATURE 1: "WHAT FITS TONIGHT?" TIME-BUDGET PICKER
      ============================================================ */}
      {!loading && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setShowTonightPicker((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 transition hover:text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Evening Time-Budget Picker
              {showTonightPicker ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          {showTonightPicker && (
            <TonightPicker
              watchlistEntries={watchlistEntries}
              busyTitleId={busyTitleId}
              onStartWatching={(entry) => handleUpdateEntry(entry, { status: "WATCHING" })}
            />
          )}
        </div>
      )}

      {/* ============================================================
          FEATURE 3: PERSONAL TASTE & RATING BREAKDOWN CHARTS
      ============================================================ */}
      {!loading && stats && showInsights && (
        <TasteInsights
          stats={stats}
          activeGenre={genreFilter}
          onSelectGenre={(slug) => setGenreFilter(slug)}
        />
      )}

      {/* ============================================================
          FEATURE 5: SMART LIBRARY FILTER BAR & STATUS TABS
      ============================================================ */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-4">
        {/* Status Tabs with Live Counts */}
        <div
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Filter library by status"
        >
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === ""}
            onClick={() => setStatusFilter("")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              statusFilter === ""
                ? "border-amber-400 bg-amber-400 text-slate-950"
                : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            All
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                statusFilter === "" ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-300"
              }`}
            >
              {entries.length}
            </span>
          </button>

          {WATCH_STATUS_ORDER.map((st) => {
            const active = statusFilter === st;
            const meta = STATUS_META[st];
            return (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(st)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? "border-amber-400 bg-amber-400 text-slate-950"
                    : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${active ? "bg-slate-950" : meta.dotClass}`}
                />
                {meta.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-300"
                  }`}
                >
                  {statusCounts[st]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + Smart Filter Controls */}
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_auto]">
          {/* Search */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchQuery) {
                  e.preventDefault();
                  setSearchQuery("");
                }
              }}
              placeholder="Search titles, genres, or your personal notes…"
              className="w-full rounded-xl border border-white/10 bg-[#080b12] py-2 pl-9 pr-10 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60"
            />
            {searchQuery && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Sort + View Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sort library"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs font-semibold text-slate-100 hover:border-white/25"
            >
              <option value="UPDATED_DESC">Sort: Recently Updated</option>
              <option value="RATING_DESC">Sort: Highest Rated</option>
              <option value="RUNTIME_ASC">Sort: Shortest Runtime</option>
              <option value="RUNTIME_DESC">Sort: Longest Runtime</option>
              <option value="YEAR_DESC">Sort: Newest Release</option>
              <option value="TITLE_ASC">Sort: Title A–Z</option>
            </select>

            <div
              className="inline-flex rounded-xl border border-white/10 bg-[#080b12] p-0.5"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                title="Poster Grid"
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "grid"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                title="Editorial List"
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "list"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Second Row: Smart Facet Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {/* Media Type */}
          <div className="inline-flex rounded-lg border border-white/10 bg-[#080b12] p-0.5 text-[11px] font-semibold">
            {(
              [
                { value: "ALL", label: "All Types" },
                { value: "MOVIE", label: "Movies" },
                { value: "SERIES", label: "Series" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTypeFilter(opt.value)}
                className={`rounded-md px-2.5 py-1 transition ${
                  typeFilter === opt.value
                    ? "bg-[#1a2133] text-amber-200"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* 1-Click "Streamable Tonight on My Apps" Toggle */}
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-emerald-400/35 bg-[#080b12]">
            <button
              type="button"
              aria-pressed={streamableTonightOnly}
              onClick={() => {
                if (selectedStreamingServices.length === 0) {
                  setActivateStreamableAfterSave(true);
                  setSubsModalOpen(true);
                } else {
                  setStreamableTonightOnly((v) => !v);
                }
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold transition ${
                streamableTonightOnly
                  ? "bg-gradient-to-r from-emerald-300 to-teal-400 text-slate-950"
                  : "bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20"
              }`}
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>
                {loadingAvail && streamableTonightOnly
                  ? "Checking Apps…"
                  : "Streamable Tonight"}
              </span>
              {selectedStreamingServices.length > 0 && (
                <span
                  className={`rounded-full px-1 text-[10px] font-extrabold ${
                    streamableTonightOnly
                      ? "bg-slate-950/20 text-slate-950"
                      : "bg-emerald-400/20 text-emerald-100"
                  }`}
                >
                  {selectedStreamingServices.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActivateStreamableAfterSave(false);
                setSubsModalOpen(true);
              }}
              className="border-l border-emerald-400/25 px-2 py-1.5 text-[10px] font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              My Apps
            </button>
          </div>

          {/* Favorites Toggle */}
          <button
            type="button"
            onClick={() => setFavoritesOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              favoritesOnly
                ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25"
            }`}
          >
            <Heart
              className={`h-3 w-3 ${favoritesOnly ? "fill-current" : ""}`}
              aria-hidden="true"
            />
            Favorites
          </button>

          {/* Rating Filter */}
          <select
            aria-label="Filter by rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
            className="rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-white/25"
          >
            <option value="ALL">Rating: Any</option>
            <option value="HIGH">Rating: 4★ &amp; up</option>
            <option value="UNRATED">Rating: Unrated</option>
          </select>

          {/* Max Runtime Filter */}
          <select
            aria-label="Filter by maximum runtime"
            value={maxRuntimeFilter ?? ""}
            onChange={(e) =>
              setMaxRuntimeFilter(e.target.value ? Number(e.target.value) : null)
            }
            className="rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-white/25"
          >
            <option value="">Runtime: Any</option>
            <option value="90">≤ 90 min</option>
            <option value="120">≤ 2 hours</option>
            <option value="150">≤ 2h 30m</option>
          </select>

          {/* Genre Filter */}
          {allGenres.length > 0 && (
            <select
              aria-label="Filter by genre"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-white/25"
            >
              <option value="">Genre: All</option>
              {allGenres.map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.name} ({g.count})
                </option>
              ))}
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}

          {/* Filtered Subtotal & Runtime */}
          <div className="ml-auto inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#080b12] px-3 py-1.5 text-[11px] font-medium text-slate-300">
            <span>
              <strong className="text-white">{filteredEntries.length}</strong>{" "}
              {filteredEntries.length === 1 ? "title" : "titles"}
            </span>
            <span className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-amber-200">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {formatDuration(filteredTotalMinutes)}
            </span>
          </div>
        </div>
      </section>

      {/* ============================================================
          LIBRARY GRID / LIST
      ============================================================ */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b]">
              <div className="cb-shimmer aspect-[2/3] w-full" />
              <div className="space-y-2 p-3">
                <div className="cb-shimmer h-4 w-3/4 rounded" />
                <div className="cb-shimmer h-3 w-1/2 rounded" />
                <div className="cb-shimmer h-7 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center">
          <Film className="mx-auto h-10 w-10 text-amber-300/70" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-white">Your vault is empty</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            Start by adding movies &amp; series from Discover, or bulk-import your watch history
            from Letterboxd CSV or text in seconds.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Explore Catalog
            </Link>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-5 py-2.5 text-sm font-semibold text-white transition hover:border-amber-400/50"
            >
              <Upload className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Import History
            </button>
          </div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
          <p className="text-sm font-semibold text-white">No titles match these filters</p>
          <p className="mt-1 text-xs text-slate-400">
            Try loosening your runtime cap, rating, or search query.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset All Filters
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {filteredEntries.map((entry) => (
            <LibraryCard
              key={entry.id}
              entry={entry}
              viewMode="grid"
              collections={collections}
              busy={busyTitleId === entry.titleId}
              watchBadges={availabilityByTitle[entry.titleId]}
              onUpdateEntry={handleUpdateEntry}
              onRate={handleRate}
              onDelete={handleDelete}
              onAddToCollection={handleAddToCollection}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => (
            <LibraryCard
              key={entry.id}
              entry={entry}
              viewMode="list"
              collections={collections}
              busy={busyTitleId === entry.titleId}
              watchBadges={availabilityByTitle[entry.titleId]}
              onUpdateEntry={handleUpdateEntry}
              onRate={handleRate}
              onDelete={handleDelete}
              onAddToCollection={handleAddToCollection}
            />
          ))}
        </div>
      )}

      {/* Bulk Importer Modal */}
      <ImportHistoryModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={loadAll}
      />

      {/* My Subscriptions Picker Modal */}
      <MySubscriptionsModal
        open={subsModalOpen}
        onClose={() => {
          setSubsModalOpen(false);
          setActivateStreamableAfterSave(false);
        }}
        onSaved={(services) => {
          if (services.length === 0) {
            setStreamableTonightOnly(false);
          } else if (activateStreamableAfterSave) {
            setStreamableTonightOnly(true);
          }
          setActivateStreamableAfterSave(false);
        }}
      />

      {/* Floating Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl ${
            toast.tone === "error"
              ? "border-rose-500/45 bg-[#1b0c12] text-rose-200"
              : "border-amber-400/40 bg-[#121622] text-amber-100"
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
