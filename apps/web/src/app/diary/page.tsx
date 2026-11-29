"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Ticket,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { DiaryPassport } from "@/components/diary/diary-passport";
import { TicketStub } from "@/components/diary/ticket-stub";
import {
  FORMAT_META,
  formatTicketDateParts,
  getCityLabel,
  getVenueLabel,
  SCREENING_FORMAT_ORDER,
  type DiaryStatsDto,
  type PrivateVisitDto,
} from "@/components/diary/types";
import { apiRequest, formatMinorCurrency, optimizePosterUrl } from "@/lib/api-client";

type SortMode = "DATE_DESC" | "RATING_DESC" | "PRICE_DESC" | "PRICE_ASC";
type ViewMode = "wall" | "timeline";
type RatingFilter = "ALL" | "HIGH" | "FIVE";

export default function DiaryPage() {
  const { account, loading: authLoading } = useAuth();
  const [visits, setVisits] = useState<PrivateVisitDto[]>([]);
  const [stats, setStats] = useState<DiaryStatsDto | null>(null);
  const [loading, setLoading] = useState(true);

  // UI toggles
  const [showPassport, setShowPassport] = useState(true);
  const [hideSpending, setHideSpending] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("wall");
  const [toast, setToast] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [formatFilter, setFormatFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [venueFilter, setVenueFilter] = useState("");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("ALL");
  const [photosOnly, setPhotosOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("DATE_DESC");

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const fetchAllVisits = useCallback(async (): Promise<PrivateVisitDto[]> => {
    const collected: PrivateVisitDto[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page++) {
      const qs: string = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
      const res: { items: PrivateVisitDto[]; nextCursor: string | null } = await apiRequest(
        `/v1/cinema-visits${qs}`,
      );
      collected.push(...res.items);
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }
    return collected;
  }, []);

  const load = useCallback(async () => {
    if (!account) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [allVisits, statsRes] = await Promise.all([
        fetchAllVisits(),
        apiRequest<DiaryStatsDto>("/v1/cinema-visits/stats"),
      ]);
      setVisits(allVisits);
      setStats(statsRes);
    } finally {
      setLoading(false);
    }
  }, [account, fetchAllVisits]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const handleExport = async () => {
    try {
      const data = await apiRequest<Record<string, unknown>>("/v1/cinema-visits/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cinebridge-cinema-diary.json";
      a.click();
      URL.revokeObjectURL(url);
      setToast("Exported your Cinema Diary as JSON");
    } catch {
      setToast("Could not export diary right now");
    }
  };

  // Dynamic facet lists
  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const v of visits) {
      const y = new Date(v.visitedAt).getFullYear();
      if (Number.isFinite(y)) set.add(y);
    }
    return [...set].sort((a, b) => b - a);
  }, [visits]);

  const availableVenues = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of visits) {
      const name = getVenueLabel(v);
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [visits]);

  // "On This Day" or Favorite Theatrical Memories Strip
  const memorySpotlight = useMemo(() => {
    if (visits.length === 0) return { mode: "none" as const, items: [] as PrivateVisitDto[] };
    const now = new Date();
    const m = now.getMonth();
    const d = now.getDate();
    const y = now.getFullYear();

    const onThisDay = visits.filter((v) => {
      const vd = new Date(v.visitedAt);
      return vd.getMonth() === m && vd.getDate() === d && vd.getFullYear() < y;
    });
    if (onThisDay.length > 0) {
      return { mode: "on-this-day" as const, items: onThisDay.slice(0, 4) };
    }

    const favorites = visits
      .filter((v) => (v.personalRating ?? 0) >= 4.5)
      .sort((a, b) => (b.personalRating ?? 0) - (a.personalRating ?? 0))
      .slice(0, 4);
    if (favorites.length > 0) {
      return { mode: "favorites" as const, items: favorites };
    }

    return { mode: "none" as const, items: [] as PrivateVisitDto[] };
  }, [visits]);

  // Filtered & Sorted Visits
  const filteredVisits = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const list = visits.filter((v) => {
      if (formatFilter && v.format !== formatFilter) return false;
      if (yearFilter && String(new Date(v.visitedAt).getFullYear()) !== yearFilter) return false;
      if (venueFilter && getVenueLabel(v) !== venueFilter) return false;
      if (ratingFilter === "HIGH" && (v.personalRating === null || v.personalRating < 4)) {
        return false;
      }
      if (ratingFilter === "FIVE" && v.personalRating !== 5) return false;
      if (photosOnly && (v.media?.length ?? 0) === 0) return false;
      if (q) {
        const hay = [
          v.title?.canonicalTitle ?? "",
          getVenueLabel(v),
          getCityLabel(v) ?? "",
          v.occasion ?? "",
          v.story ?? "",
          v.privateNotes ?? "",
          v.seat ?? "",
          v.auditorium ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortMode) {
        case "RATING_DESC":
          return (b.personalRating ?? -1) - (a.personalRating ?? -1);
        case "PRICE_DESC":
          return (b.ticketPriceMinor ?? -1) - (a.ticketPriceMinor ?? -1);
        case "PRICE_ASC":
          return (a.ticketPriceMinor ?? Number.MAX_SAFE_INTEGER) -
            (b.ticketPriceMinor ?? Number.MAX_SAFE_INTEGER);
        case "DATE_DESC":
        default:
          return new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime();
      }
    });
    return sorted;
  }, [
    visits,
    deferredSearchQuery,
    formatFilter,
    yearFilter,
    venueFilter,
    ratingFilter,
    photosOnly,
    sortMode,
  ]);

  // Grouped by Month & Year for Timeline view
  const groupedTimeline = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: PrivateVisitDto[] }> = [];
    const lookup = new Map<string, { key: string; label: string; items: PrivateVisitDto[] }>();
    for (const v of filteredVisits) {
      const d = new Date(v.visitedAt);
      const key = Number.isNaN(d.getTime())
        ? "undated"
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = formatTicketDateParts(v.visitedAt).monthYear;
      let grp = lookup.get(key);
      if (!grp) {
        grp = { key, label, items: [] };
        lookup.set(key, grp);
        groups.push(grp);
      }
      grp.items.push(v);
    }
    return groups;
  }, [filteredVisits]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      formatFilter ||
      yearFilter ||
      venueFilter ||
      ratingFilter !== "ALL" ||
      photosOnly,
  );

  const resetFilters = () => {
    setSearchQuery("");
    setFormatFilter("");
    setYearFilter("");
    setVenueFilter("");
    setRatingFilter("ALL");
    setPhotosOnly(false);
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
            <Ticket className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Personal Cinema Visit Diary
          </h1>
          <p className="text-sm leading-relaxed text-slate-400">
            Print collectible ticket stubs for every theatrical screening, keep seat &amp; ticket
            photos private with automatic EXIF removal, track your cinema passport, and share
            sanitized PNG ticket cards.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/signup"
              className="rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Start Your Diary
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-white/15 bg-[#141926] px-6 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-white/30"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* ============================================================
          HERO HEADER
      ============================================================ */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_90%_at_85%_0%,rgba(245,184,65,0.15),transparent_60%),radial-gradient(ellipse_55%_80%_at_5%_100%,rgba(167,139,250,0.08),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <Ticket className="h-3 w-3" aria-hidden="true" />
                Private Ticket Archive
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                Cinema Visit Diary
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Collectible ticket stubs, venue passport, private spending ledger &amp; screening
                memories.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/diary/new"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log Cinema Visit
              </Link>
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => setHideSpending((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-400/45"
                title="Toggle ticket spending visibility"
              >
                {hideSpending ? (
                  <Eye className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{hideSpending ? "Show Spend" : "Hide Spend"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPassport((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  showPassport
                    ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                    : "border-white/15 bg-[#141926] text-slate-300"
                }`}
              >
                Passport
                {showPassport ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Cinema Passport & Spending Insights */}
          {!loading && showPassport && (
            <DiaryPassport
              visits={visits}
              stats={stats}
              hideSpending={hideSpending}
              onToggleHideSpending={() => setHideSpending((v) => !v)}
              activeVenueFilter={venueFilter}
              onSelectVenueFilter={(v) => setVenueFilter(v)}
              activeFormatFilter={formatFilter}
              onSelectFormatFilter={(f) => setFormatFilter(f)}
            />
          )}
        </div>
      </section>

      {/* ============================================================
          FEATURE 5: "ON THIS DAY" / FAVORITE MEMORIES SPOTLIGHT
      ============================================================ */}
      {!loading && memorySpotlight.items.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-sm font-bold text-white">
                {memorySpotlight.mode === "on-this-day"
                  ? "On This Day in Your Cinema History"
                  : "Standout Theatrical Memories (4.5★+)"}
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">
              {memorySpotlight.items.length}{" "}
              {memorySpotlight.items.length === 1 ? "memory" : "memories"}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {memorySpotlight.items.map((v) => {
              const poster = optimizePosterUrl(v.title?.posterUrl, "w185");
              const dp = formatTicketDateParts(v.visitedAt);
              return (
                <Link
                  key={v.id}
                  href={`/diary/${v.id}`}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#080b12] p-2.5 transition hover:border-amber-400/50"
                >
                  <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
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
                      {dp.monthDay} {dp.year} · {getVenueLabel(v)}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-bold ${
                          (FORMAT_META[v.format] ?? FORMAT_META.TWO_D).pillClass
                        }`}
                      >
                        {(FORMAT_META[v.format] ?? FORMAT_META.TWO_D).shortLabel}
                      </span>
                      {v.personalRating !== null && (
                        <span className="inline-flex items-center gap-0.5 font-bold text-amber-300">
                          <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                          {v.personalRating}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* ============================================================
          SMART DIARY SEARCH, FILTERS & VIEW SWITCHER
      ============================================================ */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-4">
        {/* Format Pills Row */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFormatFilter("")}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              formatFilter === ""
                ? "border-amber-400 bg-amber-400 text-slate-950"
                : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            All Formats ({visits.length})
          </button>
          {SCREENING_FORMAT_ORDER.map((fmt) => {
            const count = visits.filter((v) => v.format === fmt).length;
            if (count === 0 && formatFilter !== fmt) return null;
            const active = formatFilter === fmt;
            return (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(active ? "" : fmt)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "border-amber-400 bg-amber-400 text-slate-950"
                    : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {FORMAT_META[fmt].shortLabel} ({count})
              </button>
            );
          })}
        </div>

        {/* Search + Sort + View Mode */}
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_auto]">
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
              placeholder="Search film, venue, city, seat, occasion, or memory story…"
              className="w-full rounded-xl border border-white/10 bg-[#080b12] py-2 pl-9 pr-10 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60"
            />
            {searchQuery && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setSearchQuery("")}
                aria-label="Clear diary search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sort cinema visits"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs font-semibold text-slate-100"
            >
              <option value="DATE_DESC">Sort: Newest Screening</option>
              <option value="RATING_DESC">Sort: Highest Rated</option>
              <option value="PRICE_DESC">Sort: Most Expensive</option>
              <option value="PRICE_ASC">Sort: Cheapest Ticket</option>
            </select>

            <div
              className="inline-flex rounded-xl border border-white/10 bg-[#080b12] p-0.5"
              role="group"
              aria-label="Diary view mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("wall")}
                aria-pressed={viewMode === "wall"}
                title="Ticket Stub Wall"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "wall"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Stubs
              </button>
              <button
                type="button"
                onClick={() => setViewMode("timeline")}
                aria-pressed={viewMode === "timeline"}
                title="Monthly Timeline"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "timeline"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Timeline
              </button>
            </div>
          </div>
        </div>

        {/* Facet Selectors Row */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {availableYears.length > 0 && (
            <select
              aria-label="Filter by year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
            >
              <option value="">Year: All</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          )}

          {availableVenues.length > 0 && (
            <select
              aria-label="Filter by venue"
              value={venueFilter}
              onChange={(e) => setVenueFilter(e.target.value)}
              className="max-w-[200px] rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
            >
              <option value="">Venue: All</option>
              {availableVenues.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.count})
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
            className="rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
          >
            <option value="ALL">Rating: Any</option>
            <option value="HIGH">Rating: 4★ &amp; up</option>
            <option value="FIVE">Rating: 5★ Masterpieces</option>
          </select>

          <button
            type="button"
            onClick={() => setPhotosOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              photosOnly
                ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25"
            }`}
          >
            <Camera className="h-3 w-3" aria-hidden="true" />
            Has Photos
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}

          <span className="ml-auto rounded-lg border border-white/10 bg-[#080b12] px-3 py-1.5 text-[11px] font-medium text-slate-300">
            <strong className="text-white">{filteredVisits.length}</strong>{" "}
            {filteredVisits.length === 1 ? "ticket stub" : "ticket stubs"}
          </span>
        </div>
      </section>

      {/* ============================================================
          TICKET STUB WALL OR MONTHLY TIMELINE
      ============================================================ */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="cb-shimmer h-44 rounded-2xl border border-white/10" />
          ))}
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center">
          <Ticket className="mx-auto h-10 w-10 text-amber-300/75" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-white">Print your first cinema ticket stub</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            Log a screening in 30 seconds — pick your seat on our mini auditorium map, paste a
            booking SMS for auto-fill, and keep ticket photos private forever.
          </p>
          <div className="mt-5">
            <Link
              href="/diary/new"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log Your First Cinema Visit
            </Link>
          </div>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
          <p className="text-sm font-semibold text-white">No ticket stubs match your filters</p>
          <p className="mt-1 text-xs text-slate-400">
            Try clearing a format, venue, or search filter.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Filters
          </button>
        </div>
      ) : viewMode === "wall" ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredVisits.map((v) => (
            <TicketStub
              key={v.id}
              href={`/diary/${v.id}`}
              variant="card"
              hideSpending={hideSpending}
              data={{
                id: v.id,
                title: v.title?.canonicalTitle ?? "Canonical Film",
                releaseYear: v.title?.releaseYear ?? null,
                posterUrl: v.title?.posterUrl ?? null,
                venue: getVenueLabel(v),
                city: getCityLabel(v),
                visitedAt: v.visitedAt,
                format: v.format,
                auditorium: v.auditorium,
                seat: v.seat,
                ticketPriceMinor: v.ticketPriceMinor,
                currencyCode: v.currencyCode,
                personalRating: v.personalRating,
                occasion: v.occasion,
                story: v.story,
                visibility: v.visibility,
                photoCount: v.media?.length ?? 0,
              }}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {groupedTimeline.map((group) => {
            const monthSpend = new Map<string, number>();
            for (const item of group.items) {
              if (item.ticketPriceMinor !== null && item.currencyCode) {
                monthSpend.set(
                  item.currencyCode,
                  (monthSpend.get(item.currencyCode) ?? 0) + item.ticketPriceMinor,
                );
              }
            }
            const spendLabel = [...monthSpend.entries()]
              .map(([cur, minor]) => formatMinorCurrency(minor, cur))
              .join(" · ");

            return (
              <div key={group.key} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <h2 className="text-base font-extrabold tracking-tight text-white">
                      {group.label}
                    </h2>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                      {group.items.length} {group.items.length === 1 ? "visit" : "visits"}
                    </span>
                  </div>
                  {spendLabel && (
                    <span className="text-xs font-semibold text-emerald-300">
                      {hideSpending ? "••••" : spendLabel}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  {group.items.map((v) => (
                    <TicketStub
                      key={v.id}
                      href={`/diary/${v.id}`}
                      variant="card"
                      hideSpending={hideSpending}
                      data={{
                        id: v.id,
                        title: v.title?.canonicalTitle ?? "Canonical Film",
                        releaseYear: v.title?.releaseYear ?? null,
                        posterUrl: v.title?.posterUrl ?? null,
                        venue: getVenueLabel(v),
                        city: getCityLabel(v),
                        visitedAt: v.visitedAt,
                        format: v.format,
                        auditorium: v.auditorium,
                        seat: v.seat,
                        ticketPriceMinor: v.ticketPriceMinor,
                        currencyCode: v.currencyCode,
                        personalRating: v.personalRating,
                        occasion: v.occasion,
                        story: v.story,
                        visibility: v.visibility,
                        photoCount: v.media?.length ?? 0,
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#121622] px-4 py-2.5 text-xs font-semibold text-amber-100 shadow-2xl"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
