"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Film,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tv,
  Wand2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { WeeklyDropsStrip } from "@/components/companion/weekly-drops-strip";
import { PaginationBar } from "@/components/discover/pagination-bar";
import { SpotlightHero } from "@/components/discover/spotlight-hero";
import {
  CatalogSkeletonGrid,
  EditorialTitleRow,
  PosterTitleCard,
} from "@/components/discover/title-cards";
import { MySubscriptionsModal } from "@/components/streaming/my-subscriptions-modal";
import { AttributionBar, DegradedBanner } from "@/components/ui";
import { apiRequest } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import {
  fetchBatchAvailability,
  type TitleWatchBadgesDto,
} from "@/lib/streaming-services";
import { t } from "@/lib/i18n";
import type {
  CatalogFacetsDto,
  CatalogSearchResultDto,
  CatalogSortOption,
  TitleSummaryDto,
} from "@/lib/types";

const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  de: "German",
  hi: "Hindi",
  zh: "Chinese",
  cn: "Cantonese",
  pt: "Portuguese",
  ru: "Russian",
  sv: "Swedish",
  da: "Danish",
  no: "Norwegian",
  pl: "Polish",
  tr: "Turkish",
  ka: "Georgian",
};

const DECADE_PRESETS = [
  { id: "2020s", label: "2020s", from: "2020", to: "" },
  { id: "2010s", label: "2010s", from: "2010", to: "2019" },
  { id: "2000s", label: "2000s", from: "2000", to: "2009" },
  { id: "1990s", label: "1990s", from: "1990", to: "1999" },
  { id: "classic", label: "Classic (<1990)", from: "", to: "1989" },
];

const RUNTIME_PRESETS = [
  { id: "any", label: "Any length", min: "", max: "" },
  { id: "short", label: "≤ 90m", min: "", max: "90" },
  { id: "standard", label: "≤ 120m", min: "", max: "120" },
  { id: "long", label: "≤ 150m", min: "", max: "150" },
  { id: "epic", label: "150m+", min: "150", max: "" },
];

const SORT_OPTIONS: Array<{ value: CatalogSortOption; label: string }> = [
  { value: "popularity", label: "Most Popular" },
  { value: "newest", label: "Newest Releases" },
  { value: "oldest", label: "Oldest & Classics" },
  { value: "title_asc", label: "Title (A → Z)" },
  { value: "title_desc", label: "Title (Z → A)" },
  { value: "runtime_asc", label: "Shortest Runtime" },
  { value: "runtime_desc", label: "Longest Runtime" },
];

interface CuratedPreset {
  id: string;
  label: string;
  apply: () => {
    type?: "" | "MOVIE" | "SERIES";
    genres?: string[];
    yearFrom?: string;
    yearTo?: string;
    runtimeMin?: string;
    runtimeMax?: string;
    language?: string;
    status?: string;
    sort?: CatalogSortOption;
  };
}

const CURATED_PRESETS: CuratedPreset[] = [
  {
    id: "2020s-hits",
    label: "2020s Hits",
    apply: () => ({ yearFrom: "2020", yearTo: "", sort: "popularity" }),
  },
  {
    id: "90s-classics",
    label: "90s Classics",
    apply: () => ({ type: "MOVIE", yearFrom: "1990", yearTo: "1999", sort: "popularity" }),
  },
  {
    id: "quick-watch",
    label: "Under 100 min",
    apply: () => ({ type: "MOVIE", runtimeMax: "100", sort: "popularity" }),
  },
  {
    id: "scifi-thrillers",
    label: "Sci-Fi & Thriller",
    apply: () => ({ genres: ["science-fiction"], sort: "popularity" }),
  },
  {
    id: "japanese-cinema",
    label: "Japanese Cinema",
    apply: () => ({ language: "ja", sort: "popularity" }),
  },
  {
    id: "ongoing-series",
    label: "Running Series",
    apply: () => ({ type: "SERIES", status: "Running", sort: "popularity" }),
  },
];

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function DiscoverPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { account, locale, country, selectedStreamingServices } = useAuth();

  // Initialize filter state from URL query params
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [typeFilter, setTypeFilter] = useState<"" | "MOVIE" | "SERIES">(() => {
    const val = searchParams.get("type");
    return val === "MOVIE" || val === "SERIES" ? val : "";
  });
  const [selectedGenres, setSelectedGenres] = useState<string[]>(() => {
    const raw = searchParams.get("genres") ?? searchParams.get("genre") ?? "";
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  });
  const [yearFrom, setYearFrom] = useState(() => searchParams.get("yearFrom") ?? "");
  const [yearTo, setYearTo] = useState(() => searchParams.get("yearTo") ?? "");
  const [runtimeMin, setRuntimeMin] = useState(() => searchParams.get("runtimeMin") ?? "");
  const [runtimeMax, setRuntimeMax] = useState(() => searchParams.get("runtimeMax") ?? "");
  const [languageFilter, setLanguageFilter] = useState(() => searchParams.get("language") ?? "");
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") ?? "");
  const [sortBy, setSortBy] = useState<CatalogSortOption>(() => {
    const val = searchParams.get("sort") as CatalogSortOption | null;
    return SORT_OPTIONS.some((o) => o.value === val) ? (val as CatalogSortOption) : "popularity";
  });
  const [page, setPage] = useState(() => {
    const n = Number.parseInt(searchParams.get("page") ?? "1", 10);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  });
  const [pageSize, setPageSize] = useState(() => {
    const n = Number.parseInt(searchParams.get("limit") ?? "24", 10);
    return [20, 24, 36, 48].includes(n) ? n : 24;
  });
  const [viewMode, setViewMode] = useState<"grid" | "list">(() =>
    searchParams.get("view") === "list" ? "list" : "grid",
  );
  const [includeExternal, setIncludeExternal] = useState(false);
  const [streamableTonightOnly, setStreamableTonightOnly] = useState(false);
  const [subsModalOpen, setSubsModalOpen] = useState(false);
  const [activateStreamableAfterSave, setActivateStreamableAfterSave] = useState(false);

  // UI toggles
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showAllGenres, setShowAllGenres] = useState(false);

  // Data state
  const [results, setResults] = useState<CatalogSearchResultDto | null>(null);
  const [availabilityByTitle, setAvailabilityByTitle] = useState<
    Record<string, TitleWatchBadgesDto>
  >({});
  const [facets, setFacets] = useState<CatalogFacetsDto | null>(null);
  const [spotlightTitles, setSpotlightTitles] = useState<TitleSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Watchlist quick-action state
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const [savingWatchlistId, setSavingWatchlistId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsAnchorRef = useRef<HTMLElement>(null);
  const spotlightWrapperRef = useRef<HTMLDivElement>(null);
  const lastSpotlightHeightRef = useRef<number>(0);
  const lastSyncedQsRef = useRef<string | null>(searchParams.toString());

  // Debounce free-text & numeric typed inputs (400ms) so typing never fires per-keystroke requests.
  // Clearing back to "" or pressing Enter runs immediately; discrete filter clicks run at 0ms.
  const {
    debouncedQuery,
    isPending: isSearchPending,
    flushNow: flushSearchQuery,
  } = useDebouncedSearchQuery(query, { delayMs: 400, minLength: 2 });
  const { debouncedQuery: debouncedYearFrom } = useDebouncedSearchQuery(yearFrom, {
    delayMs: 400,
    minLength: 4,
  });
  const { debouncedQuery: debouncedYearTo } = useDebouncedSearchQuery(yearTo, {
    delayMs: 400,
    minLength: 4,
  });
  const { debouncedQuery: debouncedRuntimeMin } = useDebouncedSearchQuery(runtimeMin, {
    delayMs: 400,
    minLength: 1,
  });
  const { debouncedQuery: debouncedRuntimeMax } = useDebouncedSearchQuery(runtimeMax, {
    delayMs: 400,
    minLength: 1,
  });

  const handleClearSearch = useCallback(
    (keepFocus = true) => {
      setQuery("");
      flushSearchQuery("");
      setIncludeExternal(false);
      setPage(1);
      if (keepFocus) {
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }
    },
    [flushSearchQuery],
  );

  // Keyboard shortcuts: "/" focuses search, "Escape" clears search first, then blurs when empty
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "/" && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === searchInputRef.current) {
        if (searchInputRef.current?.value) {
          e.preventDefault();
          handleClearSearch(true);
        } else {
          searchInputRef.current?.blur();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleClearSearch]);

  // Load facets + spotlight trending titles once
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [facetsData, trendingData] = await Promise.all([
          apiRequest<CatalogFacetsDto>("/v1/catalog/facets").catch(() => null),
          apiRequest<{ items: TitleSummaryDto[] }>("/v1/catalog/titles/trending?limit=12").catch(
            () => null,
          ),
        ]);
        if (!active) return;
        if (facetsData) setFacets(facetsData);
        if (trendingData?.items) {
          // Prefer titles that have rich backdrop artwork for the cinema spotlight
          const withBackdrop = trendingData.items.filter((item) => Boolean(item.backdropUrl));
          setSpotlightTitles(withBackdrop.length >= 3 ? withBackdrop : trendingData.items);
        }
      } catch {
        // Non-blocking decorative metadata
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Sync user's watchlist IDs when signed in
  useEffect(() => {
    if (!account) {
      setWatchlistIds(new Set());
      return;
    }
    let active = true;
    void (async () => {
      try {
        const data = await apiRequest<{
          items?: Array<{ titleId: string; status: string }>;
        }>("/v1/me/watch-history?status=WATCH_LATER&limit=100");
        if (active && data?.items) {
          setWatchlistIds(new Set(data.items.map((entry) => entry.titleId)));
        }
      } catch {
        // Ignore if library empty or unauthorized
      }
    })();
    return () => {
      active = false;
    };
  }, [account]);

  // Sync URL query params cleanly only when debounced query or discrete filters settle (zero per-keystroke router churn)
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (typeFilter) params.set("type", typeFilter);
    if (selectedGenres.length > 0) params.set("genres", selectedGenres.join(","));
    if (debouncedYearFrom) params.set("yearFrom", debouncedYearFrom);
    if (debouncedYearTo) params.set("yearTo", debouncedYearTo);
    if (debouncedRuntimeMin) params.set("runtimeMin", debouncedRuntimeMin);
    if (debouncedRuntimeMax) params.set("runtimeMax", debouncedRuntimeMax);
    if (languageFilter.trim()) params.set("language", languageFilter.trim());
    if (statusFilter.trim()) params.set("status", statusFilter.trim());
    if (sortBy !== "popularity") params.set("sort", sortBy);
    if (page > 1) params.set("page", String(page));
    if (pageSize !== 24) params.set("limit", String(pageSize));
    if (viewMode === "list") params.set("view", "list");

    const qs = params.toString();
    if (lastSyncedQsRef.current === qs) return;
    lastSyncedQsRef.current = qs;
    router.replace(qs ? `/?${qs}` : "/", { scroll: false });
  }, [
    debouncedQuery,
    typeFilter,
    selectedGenres,
    debouncedYearFrom,
    debouncedYearTo,
    debouncedRuntimeMin,
    debouncedRuntimeMax,
    languageFilter,
    statusFilter,
    sortBy,
    page,
    pageSize,
    viewMode,
    router,
  ]);

  const selectedServicesKey = useMemo(
    () => selectedStreamingServices.join(","),
    [selectedStreamingServices],
  );

  // Build stable API path from debounced text/numeric inputs + instant discrete filters
  const catalogRequestPath = useMemo(() => {
    const params = new URLSearchParams();
    if (streamableTonightOnly && selectedServicesKey) {
      params.set("country", country && country.length === 2 ? country : "US");
      params.set("services", selectedServicesKey);
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (typeFilter) params.set("type", typeFilter);
      if (selectedGenres.length > 0) params.set("genres", selectedGenres.join(","));
      params.set("page", String(page));
      params.set("limit", String(pageSize));
      return `/v1/catalog/streamable?${params.toString()}`;
    }

    if (debouncedQuery) params.set("q", debouncedQuery);
    if (typeFilter) params.set("type", typeFilter);
    if (selectedGenres.length > 0) params.set("genres", selectedGenres.join(","));
    if (debouncedYearFrom) params.set("yearFrom", debouncedYearFrom);
    if (debouncedYearTo) params.set("yearTo", debouncedYearTo);
    if (debouncedRuntimeMin) params.set("runtimeMin", debouncedRuntimeMin);
    if (debouncedRuntimeMax) params.set("runtimeMax", debouncedRuntimeMax);
    if (languageFilter.trim()) params.set("language", languageFilter.trim());
    if (statusFilter.trim()) params.set("status", statusFilter.trim());
    params.set("sort", sortBy);
    params.set("page", String(page));
    params.set("limit", String(pageSize));
    if (includeExternal && debouncedQuery.length >= 2) {
      params.set("includeExternal", "true");
    }
    return `/v1/catalog/titles?${params.toString()}`;
  }, [
    streamableTonightOnly,
    selectedServicesKey,
    country,
    debouncedQuery,
    typeFilter,
    selectedGenres,
    debouncedYearFrom,
    debouncedYearTo,
    debouncedRuntimeMin,
    debouncedRuntimeMax,
    languageFilter,
    statusFilter,
    sortBy,
    page,
    pageSize,
    includeExternal,
  ]);

  // Fetch paginated catalog with 60s client cache + real AbortController cancellation
  useEffect(() => {
    type CatalogWithAvail = CatalogSearchResultDto & {
      availabilityByTitleId?: Record<string, TitleWatchBadgesDto>;
    };
    const cached = getCachedSearch<CatalogWithAvail>(catalogRequestPath);
    if (cached) {
      setResults(cached);
      if (cached.availabilityByTitleId) {
        setAvailabilityByTitle((prev) => ({ ...prev, ...cached.availabilityByTitleId }));
      }
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void cachedSearchRequest<CatalogWithAvail>(catalogRequestPath, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResults(data);
          if (data.availabilityByTitleId) {
            setAvailabilityByTitle((prev) => ({ ...prev, ...data.availabilityByTitleId }));
          }
        }
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load catalog");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [catalogRequestPath]);

  // Batch-load live Where-to-Watch streaming badges for the current page's cards
  const visibleTitleIdsKey = useMemo(
    () => (results?.items ?? []).map((t) => t.id).join(","),
    [results?.items],
  );

  useEffect(() => {
    if (!visibleTitleIdsKey) return;
    const ids = visibleTitleIdsKey.split(",").filter(Boolean);
    const controller = new AbortController();

    void fetchBatchAvailability({
      titleIds: ids,
      country,
      services: selectedStreamingServices,
      enrichMissing: true,
      signal: controller.signal,
    })
      .then((byTitle) => {
        if (!controller.signal.aborted) {
          setAvailabilityByTitle((prev) => ({ ...prev, ...byTitle }));
        }
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [visibleTitleIdsKey, country, selectedStreamingServices]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const handleToggleWatchlist = useCallback(
    async (titleId: string) => {
      if (!account) return;
      const alreadySaved = watchlistIds.has(titleId);
      setSavingWatchlistId(titleId);
      try {
        if (alreadySaved) {
          await apiRequest(`/v1/me/watch-history/${titleId}`, { method: "DELETE" });
          setWatchlistIds((prev) => {
            const next = new Set(prev);
            next.delete(titleId);
            return next;
          });
          showToast("Removed from Watchlist");
        } else {
          await apiRequest(`/v1/me/watch-history/${titleId}`, {
            method: "PUT",
            body: JSON.stringify({ status: "WATCH_LATER" }),
          });
          setWatchlistIds((prev) => {
            const next = new Set(prev);
            next.add(titleId);
            return next;
          });
          showToast("Saved to your Watchlist");
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not update Watchlist");
      } finally {
        setSavingWatchlistId(null);
      }
    },
    [account, watchlistIds, showToast],
  );

  const toggleGenre = useCallback((slug: string) => {
    setSelectedGenres((prev) =>
      prev.includes(slug) ? prev.filter((g) => g !== slug) : [...prev, slug],
    );
    setPage(1);
  }, []);

  const resetAllFilters = useCallback(() => {
    setQuery("");
    flushSearchQuery("");
    setTypeFilter("");
    setSelectedGenres([]);
    setYearFrom("");
    setYearTo("");
    setRuntimeMin("");
    setRuntimeMax("");
    setLanguageFilter("");
    setStatusFilter("");
    setSortBy("popularity");
    setIncludeExternal(false);
    setStreamableTonightOnly(false);
    setPage(1);
  }, [flushSearchQuery]);

  const applyPreset = useCallback(
    (preset: CuratedPreset) => {
      const cfg = preset.apply();
      setQuery("");
      flushSearchQuery("");
      setIncludeExternal(false);
      setTypeFilter(cfg.type ?? "");
      setSelectedGenres(cfg.genres ?? []);
      setYearFrom(cfg.yearFrom ?? "");
      setYearTo(cfg.yearTo ?? "");
      setRuntimeMin(cfg.runtimeMin ?? "");
      setRuntimeMax(cfg.runtimeMax ?? "");
      setLanguageFilter(cfg.language ?? "");
      setStatusFilter(cfg.status ?? "");
      setSortBy(cfg.sort ?? "popularity");
      setPage(1);
    },
    [flushSearchQuery],
  );

  const handlePageChange = useCallback((nextPage: number) => {
    setPage(nextPage);
    resultsAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (typeFilter) count += 1;
    count += selectedGenres.length;
    if (yearFrom || yearTo) count += 1;
    if (runtimeMin || runtimeMax) count += 1;
    if (languageFilter) count += 1;
    if (statusFilter) count += 1;
    if (sortBy !== "popularity") count += 1;
    if (streamableTonightOnly) count += 1;
    return count;
  }, [
    typeFilter,
    selectedGenres,
    yearFrom,
    yearTo,
    runtimeMin,
    runtimeMax,
    languageFilter,
    statusFilter,
    sortBy,
    streamableTonightOnly,
  ]);

  const hasAnySearchOrFilter = Boolean(debouncedQuery) || activeFilterCount > 0;
  const showSpotlight = !hasAnySearchOrFilter && page === 1;
  const prevShowSpotlightRef = useRef(showSpotlight);

  // Keep the search bar anchored in place when Spotlight Hero mounts/unmounts during search & clear
  useIsomorphicLayoutEffect(() => {
    const prev = prevShowSpotlightRef.current;
    prevShowSpotlightRef.current = showSpotlight;

    if (prev === showSpotlight) {
      if (showSpotlight && spotlightWrapperRef.current) {
        lastSpotlightHeightRef.current = spotlightWrapperRef.current.offsetHeight + 28;
      }
      return;
    }

    if (prev && !showSpotlight) {
      const delta = lastSpotlightHeightRef.current;
      if (delta > 0 && window.scrollY > 0) {
        window.scrollTo({
          top: Math.max(0, window.scrollY - delta),
          behavior: "instant" as ScrollBehavior,
        });
      }
    } else if (!prev && showSpotlight) {
      const el = spotlightWrapperRef.current;
      const delta = el ? el.offsetHeight + 28 : lastSpotlightHeightRef.current;
      if (delta > 0) {
        lastSpotlightHeightRef.current = delta;
        if (document.activeElement === searchInputRef.current) {
          window.scrollTo({
            top: window.scrollY + delta,
            behavior: "instant" as ScrollBehavior,
          });
        }
      }
    }
  }, [showSpotlight]);

  // Keep spotlight height measurement fresh while visible (e.g., after WeeklyDropsStrip finishes loading)
  useEffect(() => {
    if (!showSpotlight || !spotlightWrapperRef.current || typeof ResizeObserver === "undefined") {
      return;
    }
    const el = spotlightWrapperRef.current;
    const ro = new ResizeObserver(() => {
      lastSpotlightHeightRef.current = el.offsetHeight + 28;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showSpotlight]);

  const totalCount = results?.totalCount ?? results?.items.length ?? 0;
  const totalPages = results?.totalPages ?? Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = results?.page ?? page;

  const visibleGenres = useMemo(() => {
    const all = facets?.genres ?? [];
    return showAllGenres ? all : all.slice(0, 14);
  }, [facets, showAllGenres]);

  const genreNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of facets?.genres ?? []) {
      map.set(g.slug, g.name);
    }
    return map;
  }, [facets]);

  return (
    <div className="space-y-7 pb-10">
      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#121726] px-4 py-2.5 text-sm font-medium text-amber-100 shadow-2xl shadow-black/70"
        >
          <Sparkles className="h-4 w-4 text-amber-400" />
          {toast}
        </div>
      )}

      {/* Cinema Spotlight Hero + Weekly Drops (shown on default Discover landing) */}
      {showSpotlight && (
        <div ref={spotlightWrapperRef} className="space-y-7">
          <SpotlightHero
            titles={spotlightTitles}
            watchlistIds={watchlistIds}
            savingWatchlistId={savingWatchlistId}
            onToggleWatchlist={(id) => void handleToggleWatchlist(id)}
            onSelectGenre={(slug) => toggleGenre(slug)}
            isAuthenticated={Boolean(account)}
            exploreLabel={t(locale, "discover.exploreTitle")}
            watchlistLabel={t(locale, "discover.watchlist")}
            inWatchlistLabel={t(locale, "discover.inWatchlist")}
          />

          {/* Upgrade 5B: Weekly Personal New Drops Strip (signed-in landing) */}
          {account && (
            <WeeklyDropsStrip
              enabled={Boolean(account)}
              watchlistIds={watchlistIds}
              onAddToWatchlist={async (titleId) => {
                if (!watchlistIds.has(titleId)) {
                  await handleToggleWatchlist(titleId);
                }
              }}
              compact
            />
          )}
        </div>
      )}

      {/* Command Search + Filter Studio */}
      <section
        aria-label="Catalog search and filters"
        className="rounded-3xl border border-white/[0.09] bg-gradient-to-b from-[#111625] to-[#0b0e17] p-4 shadow-xl shadow-black/40 sm:p-6"
      >
        {/* Top Row: Search Input + Type Segmented Control */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              flushSearchQuery();
            }}
            role="search"
            aria-label="Search movies and TV series"
            className="relative flex-1"
          >
            {loading && results ? (
              <Loader2
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-400"
                aria-hidden="true"
              />
            ) : (
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400/80"
                aria-hidden="true"
              />
            )}
            <label htmlFor="catalog-search-input" className="sr-only">
              Search films and series
            </label>
            <input
              ref={searchInputRef}
              id="catalog-search-input"
              type="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                setPage(1);
                if (next.trim().length === 0) {
                  setIncludeExternal(false);
                }
              }}
              placeholder={t(locale, "discover.searchPlaceholder")}
              className={`w-full rounded-2xl border border-white/10 bg-[#07090f] py-3.5 pl-11 text-sm text-white shadow-inner placeholder:text-slate-500 transition focus:border-amber-400/60 ${
                isSearchPending && query.trim().length >= 2 ? "pr-12 sm:pr-28" : "pr-12"
              }`}
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {isSearchPending && query.trim().length >= 2 && (
                <button
                  type="submit"
                  className="hidden rounded-lg border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25 sm:inline-block"
                >
                  Search ↵
                </button>
              )}
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleClearSearch(true)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <kbd className="mr-1 hidden rounded-md border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] text-slate-400 sm:inline-block">
                  /
                </kbd>
              )}
            </div>
          </form>

          {/* Media Type Segmented Control */}
          <div
            role="tablist"
            aria-label="Filter by media type"
            className="inline-flex shrink-0 items-center rounded-2xl border border-white/10 bg-[#07090f] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={typeFilter === ""}
              onClick={() => {
                setTypeFilter("");
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                typeFilter === ""
                  ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, "discover.allTypes")}
              {facets && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    typeFilter === "" ? "bg-black/20 text-slate-950" : "bg-white/[0.07] text-slate-400"
                  }`}
                >
                  {facets.totalTitles}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={typeFilter === "MOVIE"}
              onClick={() => {
                setTypeFilter("MOVIE");
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                typeFilter === "MOVIE"
                  ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, "discover.movies")}
              {facets && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    typeFilter === "MOVIE" ? "bg-black/20 text-slate-950" : "bg-white/[0.07] text-slate-400"
                  }`}
                >
                  {facets.moviesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={typeFilter === "SERIES"}
              onClick={() => {
                setTypeFilter("SERIES");
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                typeFilter === "SERIES"
                  ? "bg-gradient-to-r from-teal-300 to-emerald-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Tv className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, "discover.series")}
              {facets && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    typeFilter === "SERIES" ? "bg-black/20 text-slate-950" : "bg-white/[0.07] text-slate-400"
                  }`}
                >
                  {facets.seriesCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Live External Search Hint (when user types a query) */}
        {query.trim().length >= 2 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] px-3.5 py-2 text-xs">
            <span className="text-slate-300">
              Searching typo-tolerant local catalog. Want to also query TMDB &amp; TVmaze live?
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-amber-200">
              <input
                type="checkbox"
                checked={includeExternal}
                onChange={(e) => {
                  setIncludeExternal(e.target.checked);
                  setPage(1);
                }}
                className="h-3.5 w-3.5 rounded border-amber-400/50 bg-slate-950 accent-amber-400"
              />
              Include live TMDB/TVmaze search
            </label>
          </div>
        )}

        {/* Quick Mood / Curated Presets Row */}
        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Wand2 className="h-3 w-3 text-amber-400" />
            Quick Picks:
          </span>
          {CURATED_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300 transition hover:border-amber-400/50 hover:bg-amber-400/15 hover:text-amber-200"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Dynamic Multi-Genre Pill Strip */}
        {visibleGenres.length > 0 && (
          <div className="mt-4 border-t border-white/[0.06] pt-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleGenres.map((genre) => {
                const isSelected = selectedGenres.includes(genre.slug);
                return (
                  <button
                    key={genre.slug}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleGenre(genre.slug)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      isSelected
                        ? "border-amber-400 bg-amber-400/20 text-amber-200 shadow-sm shadow-amber-500/20"
                        : "border-white/[0.08] bg-[#141926]/80 text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <span>{genre.name}</span>
                    <span
                      className={`text-[10px] ${
                        isSelected ? "text-amber-300/90" : "text-slate-500"
                      }`}
                    >
                      {genre.count}
                    </span>
                  </button>
                );
              })}

              {(facets?.genres.length ?? 0) > 14 && (
                <button
                  type="button"
                  onClick={() => setShowAllGenres((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-white/15 px-3 py-1 text-xs font-medium text-slate-400 transition hover:border-amber-400/50 hover:text-amber-200"
                >
                  {showAllGenres ? (
                    <>
                      Show fewer <ChevronUp className="h-3 w-3" />
                    </>
                  ) : (
                    <>
                      +{(facets?.genres.length ?? 0) - 14} more genres{" "}
                      <ChevronDown className="h-3 w-3" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Toolbar: Streamable Tonight + Advanced Filters Toggle, Sort, View Mode, Clear */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* 1-Click "Streamable Tonight on My Apps" Filter */}
            <div className="inline-flex items-center overflow-hidden rounded-xl border border-emerald-400/30 bg-[#080b12]">
              <button
                type="button"
                aria-pressed={streamableTonightOnly}
                onClick={() => {
                  if (selectedStreamingServices.length === 0) {
                    setActivateStreamableAfterSave(true);
                    setSubsModalOpen(true);
                  } else {
                    setStreamableTonightOnly((prev) => !prev);
                    setPage(1);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition ${
                  streamableTonightOnly
                    ? "bg-gradient-to-r from-emerald-300 to-teal-400 text-slate-950"
                    : "bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                }`}
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Streamable Tonight</span>
                {selectedStreamingServices.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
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
                title="Pick My Subscriptions"
                className="border-l border-emerald-400/25 px-2.5 py-2 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                My Apps
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              aria-expanded={showAdvancedFilters}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                showAdvancedFilters || activeFilterCount > 0
                  ? "border-amber-400/45 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-[#141926] text-slate-200 hover:border-white/25"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, "discover.filters")} &amp; Decades
              {activeFilterCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950">
                  {activeFilterCount}
                </span>
              )}
              {showAdvancedFilters ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {hasAnySearchOrFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-400/50 hover:text-rose-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t(locale, "discover.clearAll")}
              </button>
            )}
          </div>

          {/* Right Controls: Sort + View Mode */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141926] px-3 py-1.5 text-xs text-slate-400">
              <ArrowDownUp className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span className="hidden sm:inline">Sort:</span>
              <select
                aria-label="Sort catalog"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as CatalogSortOption);
                  setPage(1);
                }}
                className="bg-transparent font-semibold text-slate-100 focus:outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#0e121c] text-slate-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div
              role="group"
              aria-label="Catalog view mode"
              className="inline-flex items-center rounded-xl border border-white/10 bg-[#07090f] p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === "grid"}
                aria-label="Poster grid view"
                onClick={() => setViewMode("grid")}
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "grid"
                    ? "bg-amber-400/20 text-amber-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                aria-label="Editorial list view"
                onClick={() => setViewMode("list")}
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "list"
                    ? "bg-amber-400/20 text-amber-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Advanced Filters Panel */}
        {showAdvancedFilters && (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-2xl border border-white/[0.08] bg-[#07090f]/90 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Decade + Custom Year Range */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Release Era &amp; Year
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DECADE_PRESETS.map((dec) => {
                  const active = yearFrom === dec.from && yearTo === dec.to;
                  return (
                    <button
                      key={dec.id}
                      type="button"
                      onClick={() => {
                        if (active) {
                          setYearFrom("");
                          setYearTo("");
                        } else {
                          setYearFrom(dec.from);
                          setYearTo(dec.to);
                        }
                        setPage(1);
                      }}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-amber-400 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25"
                      }`}
                    >
                      {dec.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label="Released from year"
                  type="number"
                  min={1888}
                  max={2100}
                  value={yearFrom}
                  onChange={(e) => {
                    setYearFrom(e.target.value);
                    setPage(1);
                  }}
                  placeholder={facets?.yearRange.min ? `From (${facets.yearRange.min})` : "From"}
                  className="rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <input
                  aria-label="Released up to year"
                  type="number"
                  min={1888}
                  max={2100}
                  value={yearTo}
                  onChange={(e) => {
                    setYearTo(e.target.value);
                    setPage(1);
                  }}
                  placeholder={facets?.yearRange.max ? `To (${facets.yearRange.max})` : "To"}
                  className="rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Runtime Presets & Custom Range */}
            <div className="space-y-2.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Clock className="h-3 w-3 text-amber-400" />
                Runtime (minutes)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {RUNTIME_PRESETS.map((rt) => {
                  const active = runtimeMin === rt.min && runtimeMax === rt.max;
                  return (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() => {
                        setRuntimeMin(rt.min);
                        setRuntimeMax(rt.max);
                        setPage(1);
                      }}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-amber-400 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25"
                      }`}
                    >
                      {rt.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label="Minimum runtime in minutes"
                  type="number"
                  min={1}
                  max={600}
                  value={runtimeMin}
                  onChange={(e) => {
                    setRuntimeMin(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Min min"
                  className="rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <input
                  aria-label="Maximum runtime in minutes"
                  type="number"
                  min={1}
                  max={600}
                  value={runtimeMax}
                  onChange={(e) => {
                    setRuntimeMax(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Max min"
                  className="rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Original Language */}
            <div className="space-y-2.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Globe className="h-3 w-3 text-amber-400" />
                Original Language
              </p>
              <select
                aria-label="Filter by original language"
                value={languageFilter}
                onChange={(e) => {
                  setLanguageFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs text-slate-100"
              >
                <option value="">All Languages</option>
                {(facets?.languages ?? []).map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {LANGUAGE_LABELS[lang.code] ?? lang.code.toUpperCase()} ({lang.count})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500">
                Explore world cinema across {facets?.languages.length ?? 0} catalog languages.
              </p>
            </div>

            {/* Release / Series Status */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Release / Airing Status
              </p>
              <select
                aria-label="Filter by release or series status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs text-slate-100"
              >
                <option value="">Any Status</option>
                <option value="Released">Released (Films)</option>
                <option value="Running">Currently Running (Series)</option>
                <option value="Ended">Completed / Ended (Series)</option>
              </select>
              <p className="text-[11px] text-slate-500">
                Filter ongoing shows vs completed series or released films.
              </p>
            </div>
          </div>
        )}

        {/* Active Filter Chips */}
        {hasAnySearchOrFilter && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500">Active:</span>
            {query.trim() && (
              <ActiveChip
                label={`Search: "${query.trim()}"`}
                onRemove={() => {
                  setQuery("");
                  setPage(1);
                }}
              />
            )}
            {typeFilter && (
              <ActiveChip
                label={typeFilter === "MOVIE" ? "Movies" : "TV Series"}
                onRemove={() => {
                  setTypeFilter("");
                  setPage(1);
                }}
              />
            )}
            {selectedGenres.map((slug) => (
              <ActiveChip
                key={slug}
                label={`Genre: ${genreNameBySlug.get(slug) ?? slug}`}
                onRemove={() => toggleGenre(slug)}
              />
            ))}
            {(yearFrom || yearTo) && (
              <ActiveChip
                label={`Years: ${yearFrom || "…"}–${yearTo || "present"}`}
                onRemove={() => {
                  setYearFrom("");
                  setYearTo("");
                  setPage(1);
                }}
              />
            )}
            {(runtimeMin || runtimeMax) && (
              <ActiveChip
                label={`Runtime: ${runtimeMin ? `${runtimeMin}m` : "0"}–${runtimeMax ? `${runtimeMax}m` : "∞"}`}
                onRemove={() => {
                  setRuntimeMin("");
                  setRuntimeMax("");
                  setPage(1);
                }}
              />
            )}
            {languageFilter && (
              <ActiveChip
                label={`Language: ${LANGUAGE_LABELS[languageFilter] ?? languageFilter.toUpperCase()}`}
                onRemove={() => {
                  setLanguageFilter("");
                  setPage(1);
                }}
              />
            )}
            {statusFilter && (
              <ActiveChip
                label={`Status: ${statusFilter}`}
                onRemove={() => {
                  setStatusFilter("");
                  setPage(1);
                }}
              />
            )}
            {sortBy !== "popularity" && (
              <ActiveChip
                label={`Sort: ${SORT_OPTIONS.find((o) => o.value === sortBy)?.label ?? sortBy}`}
                onRemove={() => {
                  setSortBy("popularity");
                  setPage(1);
                }}
              />
            )}
          </div>
        )}
      </section>

      {results && <DegradedBanner sources={results.degradedSources} />}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Results Header + Grid/List + Pagination */}
      <section
        ref={resultsAnchorRef}
        aria-labelledby="catalog-results-heading"
        className="scroll-mt-24 space-y-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="catalog-results-heading" className="text-xl font-bold tracking-tight text-white">
              {debouncedQuery
                ? `Results for "${debouncedQuery}"`
                : typeFilter === "MOVIE"
                  ? "Discover Movies"
                  : typeFilter === "SERIES"
                    ? "Discover TV Series"
                    : "Explore Full Catalog"}
            </h2>
            {results && (
              <p className="mt-0.5 text-xs text-slate-400">
                <strong className="font-semibold text-amber-300">
                  {totalCount.toLocaleString()}
                </strong>{" "}
                matching {totalCount === 1 ? "title" : "titles"}
                {totalPages > 1 ? ` · Page ${currentPage} of ${totalPages}` : ""}
                {loading ? " · Updating…" : ""}
              </p>
            )}
          </div>

          {totalPages > 1 && results && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={currentPage <= 1 || loading}
                onClick={() => handlePageChange(currentPage - 1)}
                className="rounded-xl border border-white/10 bg-[#141926] px-3 py-1.5 font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-35"
              >
                ← Prev
              </button>
              <span className="font-medium text-slate-400">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages || loading}
                onClick={() => handlePageChange(currentPage + 1)}
                className="rounded-xl border border-white/10 bg-[#141926] px-3 py-1.5 font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-35"
              >
                Next →
              </button>
            </div>
          )}
        </div>

        {loading && !results ? (
          <CatalogSkeletonGrid viewMode={viewMode} count={Math.min(pageSize, 15)} />
        ) : results && results.items.length === 0 ? (
          <div className="rounded-3xl border border-white/[0.08] bg-[#0e121c] px-6 py-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/10 text-amber-300">
              <Film className="h-6 w-6" />
            </div>
            <p className="mt-4 text-lg font-semibold text-white">No titles matched your filters</p>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
              Try removing a genre or year filter, broadening your search, or enabling live
              TMDB/TVmaze search above.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset all filters
            </button>
          </div>
        ) : viewMode === "list" ? (
          <div className={`space-y-4 transition-opacity duration-150 ${loading ? "opacity-60" : ""}`}>
            {results?.items.map((title) => (
              <EditorialTitleRow
                key={title.id}
                title={title}
                inWatchlist={watchlistIds.has(title.id)}
                isSaving={savingWatchlistId === title.id}
                isAuthenticated={Boolean(account)}
                watchBadges={availabilityByTitle[title.id]}
                onToggleWatchlist={(id) => void handleToggleWatchlist(id)}
                onSelectGenre={(slug) => toggleGenre(slug)}
              />
            ))}
          </div>
        ) : (
          <div
            className={`grid grid-cols-2 gap-4 transition-opacity duration-150 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 ${loading ? "opacity-60" : ""}`}
          >
            {results?.items.map((title) => (
              <PosterTitleCard
                key={title.id}
                title={title}
                inWatchlist={watchlistIds.has(title.id)}
                isSaving={savingWatchlistId === title.id}
                isAuthenticated={Boolean(account)}
                watchBadges={availabilityByTitle[title.id]}
                onToggleWatchlist={(id) => void handleToggleWatchlist(id)}
                onSelectGenre={(slug) => toggleGenre(slug)}
              />
            ))}
          </div>
        )}

        {/* Full Pagination Bar */}
        {!loading && results && results.items.length > 0 && (
          <PaginationBar
            page={currentPage}
            totalPages={totalPages}
            totalCount={totalCount}
            pageSize={pageSize}
            loading={loading}
            onPageChange={handlePageChange}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        )}
      </section>

      {results && <AttributionBar attributions={results.attributions} />}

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
            setPage(1);
          }
          setActivateStreamableAfterSave(false);
        }}
      />
    </div>
  );
}

function ActiveChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-xs font-medium text-amber-100">
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove filter ${label}`}
        className="rounded-full p-0.5 text-amber-200 transition hover:bg-amber-400/30 hover:text-white"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-[360px] w-full rounded-3xl cb-shimmer" />
          <CatalogSkeletonGrid viewMode="grid" count={10} />
        </div>
      }
    >
      <DiscoverPageContent />
    </Suspense>
  );
}
