"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Clapperboard,
  Film,
  Heart,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  PenTool,
  Search,
  Sparkles,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { PaginationBar } from "@/components/discover/pagination-bar";
import { AvatarDisplay, resolveProfileTheme } from "@/components/profile/profile-theme";
import {
  formatSharedTitlesLine,
  TasteTwinsSpotlight,
} from "@/components/search/taste-twins-spotlight";
import type {
  ArchetypeCategorySlug,
  DiscoveryLens,
  MemberSearchItemDto,
  MembersDirectoryResponseDto,
} from "@/components/search/types";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";

type SortMode = "match" | "popular" | "active" | "newest";

const DEFAULT_ARCHETYPES: Array<{ slug: ArchetypeCategorySlug; label: string }> = [
  { slug: "sci-fi", label: "Sci-Fi Architects" },
  { slug: "thriller", label: "Neo-Noir & Thriller" },
  { slug: "drama", label: "Prestige Drama" },
  { slug: "horror", label: "After-Hours Horror" },
  { slug: "comedy", label: "Comedy Curators" },
  { slug: "animation", label: "Animation & Visuals" },
  { slug: "action", label: "Big-Screen Spectacle" },
  { slug: "documentary", label: "Documentary Archivists" },
  { slug: "eclectic", label: "Eclectic Explorers" },
];

const LOCAL_REGIONS = [
  { code: "GE", label: "Georgia (GE)" },
  { code: "US", label: "United States (US)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "DE", label: "Germany (DE)" },
] as const;

function getMatchStyle(pct: number): string {
  if (pct >= 80) {
    return "border-emerald-400/45 bg-emerald-400/15 text-emerald-200";
  }
  if (pct >= 60) {
    return "border-amber-400/45 bg-amber-400/15 text-amber-200";
  }
  return "border-violet-400/45 bg-violet-400/15 text-violet-200";
}

function MembersDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { account, country } = useAuth();

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [lens, setLens] = useState<DiscoveryLens>(() => {
    const raw = searchParams.get("lens") as DiscoveryLens | null;
    if (raw === "twins" || raw === "reviewers" || raw === "diary" || raw === "local") return raw;
    return "all";
  });
  const [archetype, setArchetype] = useState<ArchetypeCategorySlug | "">(() => {
    const raw = searchParams.get("archetype") as ArchetypeCategorySlug | null;
    return DEFAULT_ARCHETYPES.some((a) => a.slug === raw) ? (raw as ArchetypeCategorySlug) : "";
  });
  const [localCountry, setLocalCountry] = useState<string>(
    () => searchParams.get("country")?.toUpperCase() || "",
  );
  const [localCity, setLocalCity] = useState<string>(() => searchParams.get("city") ?? "");
  const [sort, setSort] = useState<SortMode>(() => {
    const raw = searchParams.get("sort") as SortMode | null;
    if (raw === "match" || raw === "popular" || raw === "active" || raw === "newest") return raw;
    return "match";
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(18);

  const [data, setData] = useState<MembersDirectoryResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [followOverrides, setFollowOverrides] = useState<Record<string, boolean>>({});
  const [followerDelta, setFollowerDelta] = useState<Record<string, number>>({});
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const {
    debouncedQuery,
    isPending: isSearchPending,
    flushNow,
  } = useDebouncedSearchQuery(query, {
    delayMs: 300,
    minLength: 1,
  });

  const { debouncedQuery: debouncedCity } = useDebouncedSearchQuery(localCity, {
    delayMs: 350,
    minLength: 2,
  });

  const effectiveCountry = localCountry || (country && country.length === 2 ? country : "US");
  const effectiveSort: SortMode = !account && sort === "match" ? "popular" : sort;

  const requestPath = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (archetype) params.set("archetype", archetype);
    if (lens !== "all") params.set("lens", lens);
    if (lens === "local") {
      if (effectiveCountry) params.set("country", effectiveCountry);
      if (debouncedCity) params.set("city", debouncedCity);
    } else if (effectiveCountry) {
      // Pass viewer's selected region so Same Country badge still lights up accurately everywhere!
      params.set("country", effectiveCountry);
    }
    params.set("sort", effectiveSort);
    params.set("page", String(page));
    params.set("limit", String(pageSize));
    return `/v1/search/members?${params.toString()}`;
  }, [
    debouncedQuery,
    archetype,
    lens,
    effectiveCountry,
    debouncedCity,
    effectiveSort,
    page,
    pageSize,
  ]);

  useEffect(() => {
    const cached = getCachedSearch<MembersDirectoryResponseDto>(requestPath);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    void cachedSearchRequest<MembersDirectoryResponseDto>(requestPath, controller.signal, 25_000)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
        }
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [requestPath]);

  const handleToggleFollow = useCallback(
    async (member: MemberSearchItemDto) => {
      if (!account) {
        router.push("/login");
        return;
      }
      if (member.isSelf || followBusyId === member.userId) return;

      const currentFollowing = followOverrides[member.userId] ?? member.viewerIsFollowing;
      const nextFollowing = !currentFollowing;
      const deltaStep = nextFollowing ? 1 : -1;

      setFollowOverrides((prev) => ({ ...prev, [member.userId]: nextFollowing }));
      setFollowerDelta((prev) => ({
        ...prev,
        [member.userId]: (prev[member.userId] ?? 0) + deltaStep,
      }));
      setFollowBusyId(member.userId);

      try {
        await apiRequest(`/v1/social/follow/${member.userId}`, {
          method: nextFollowing ? "POST" : "DELETE",
        });
      } catch {
        setFollowOverrides((prev) => ({ ...prev, [member.userId]: currentFollowing }));
        setFollowerDelta((prev) => ({
          ...prev,
          [member.userId]: (prev[member.userId] ?? 0) - deltaStep,
        }));
      } finally {
        setFollowBusyId(null);
      }
    },
    [account, followBusyId, followOverrides, router],
  );

  const archetypes = data?.availableArchetypes ?? DEFAULT_ARCHETYPES;
  const showTwinsSpotlight = !debouncedQuery && !archetype && lens === "all" && page === 1;

  return (
    <div className="space-y-6 pb-12">
      {/* Directory Switcher: CineBridge Members ↔ Actors & Directors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="People directories"
          className="inline-flex items-center rounded-2xl border border-white/10 bg-[#0b0f19] p-1"
        >
          <span
            role="tab"
            aria-selected="true"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            CineBridge Members
          </span>
          <Link
            href="/people"
            role="tab"
            aria-selected="false"
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:text-white"
          >
            <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
            Actors &amp; Directors
          </Link>
        </div>

        <p className="hidden text-xs text-slate-400 sm:block">
          Tip: Press{" "}
          <kbd className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
            ⌘K
          </kbd>{" "}
          and type <span className="font-mono text-emerald-300">@username</span> from anywhere
        </p>
      </div>

      {/* Flagship "Your Taste Twins" Spotlight (Upstash Taste Vectors + Shared Favorites) */}
      {showTwinsSpotlight && (
        <TasteTwinsSpotlight
          variant="spotlight"
          limit={3}
          onSelectTwinsLens={() => {
            setLens("twins");
            setPage(1);
            resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />
      )}

      {/* Hero Search & Find Cinephiles Discovery Lenses */}
      <section
        ref={resultsRef}
        className="rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#141929] via-[#0e121c] to-[#080a10] p-5 shadow-xl sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Find Cinephiles
            </span>
            {data && (
              <span className="text-xs text-slate-400">
                {data.totalCount.toLocaleString()}{" "}
                {data.totalCount === 1 ? "member" : "members"} matched
              </span>
            )}
          </div>
          {(lens !== "all" || archetype || query || localCity) && (
            <button
              type="button"
              onClick={() => {
                setLens("all");
                setArchetype("");
                setQuery("");
                flushNow("");
                setLocalCity("");
                setLocalCountry("");
                setPage(1);
              }}
              className="text-xs font-semibold text-amber-300 transition hover:text-amber-200"
            >
              Reset all filters
            </button>
          )}
        </div>

        <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Discover CineBridge Members
        </h1>

        {/* Discovery Lens Selector Pills */}
        <div
          role="tablist"
          aria-label="Find cinephiles lenses"
          className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1"
        >
          {(
            [
              {
                id: "all" as DiscoveryLens,
                label: "All Cinephiles",
                icon: Users,
                activeStyle: "border-amber-400/50 bg-amber-400/20 text-amber-200",
              },
              {
                id: "twins" as DiscoveryLens,
                label: "Taste Twins",
                icon: Sparkles,
                activeStyle: "border-emerald-400/50 bg-emerald-400/20 text-emerald-200",
              },
              {
                id: "reviewers" as DiscoveryLens,
                label: "Top Reviewers",
                icon: PenTool,
                activeStyle: "border-violet-400/50 bg-violet-400/20 text-violet-200",
              },
              {
                id: "diary" as DiscoveryLens,
                label: "Active Diary Loggers",
                icon: Ticket,
                activeStyle: "border-rose-400/50 bg-rose-400/20 text-rose-200",
              },
              {
                id: "local" as DiscoveryLens,
                label: "Same City / Country",
                icon: MapPin,
                activeStyle: "border-sky-400/50 bg-sky-400/20 text-sky-200",
              },
            ] as const
          ).map(({ id, label, icon: Icon, activeStyle }) => {
            const active = lens === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setLens(id);
                  setPage(1);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
                  active
                    ? activeStyle
                    : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Local City / Country Controls (shown when "Same City / Country" lens is active) */}
        {lens === "local" && (
          <div className="mt-3 flex flex-col gap-2.5 rounded-2xl border border-sky-400/25 bg-sky-500/[0.06] p-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Region Filter:</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {LOCAL_REGIONS.map((reg) => {
                const active = effectiveCountry === reg.code;
                return (
                  <button
                    key={reg.code}
                    type="button"
                    onClick={() => {
                      setLocalCountry(reg.code);
                      setPage(1);
                    }}
                    className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? "border-sky-400/60 bg-sky-400/20 text-sky-100"
                        : "border-white/10 bg-[#090d16] text-slate-300 hover:text-white"
                    }`}
                  >
                    {reg.label}
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <input
                type="search"
                autoComplete="off"
                spellCheck={false}
                value={localCity}
                onChange={(e) => {
                  setLocalCity(e.target.value);
                  setPage(1);
                }}
                placeholder="Optional city (e.g. Tbilisi, London)..."
                className="w-full rounded-xl border border-white/15 bg-[#090d16] py-1.5 pl-3 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-sky-400/60"
              />
              {localCity && (
                <button
                  type="button"
                  aria-label="Clear city filter"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setLocalCity("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Search + Sort Row */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              flushNow();
            }}
            role="search"
            aria-label="Search CineBridge members"
            className="relative flex-1"
          >
            {loading && data ? (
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
            <input
              ref={searchInputRef}
              type="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (query) {
                    e.preventDefault();
                    setQuery("");
                    flushNow("");
                    setPage(1);
                  } else {
                    searchInputRef.current?.blur();
                  }
                }
              }}
              placeholder="Search @username, name, city, bio, or archetype (e.g. @rezi, sci-fi, noir)..."
              className={`w-full rounded-2xl border border-white/10 bg-[#07090f] py-3 pl-11 text-sm text-white placeholder:text-slate-500 transition focus:border-amber-400/60 ${
                isSearchPending && query.trim().length >= 1 ? "pr-12 sm:pr-28" : "pr-12"
              }`}
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {isSearchPending && query.trim().length >= 1 && (
                <button
                  type="submit"
                  className="hidden rounded-lg border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25 sm:inline-block"
                >
                  Search ↵
                </button>
              )}
              {query && (
                <button
                  type="button"
                  aria-label="Clear member search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    flushNow("");
                    setPage(1);
                    requestAnimationFrame(() => searchInputRef.current?.focus());
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>

          {/* Sort Segmented Control (only when on "all" lens — specialized lenses have their own smart ranking!) */}
          {lens === "all" && (
            <div className="no-scrollbar inline-flex shrink-0 items-center overflow-x-auto rounded-2xl border border-white/10 bg-[#07090f] p-1">
              {(
                [
                  ...(account ? [{ id: "match" as SortMode, label: "Best Match" }] : []),
                  { id: "popular" as SortMode, label: "Most Followed" },
                  { id: "active" as SortMode, label: "Most Active" },
                  { id: "newest" as SortMode, label: "Newest" },
                ] as Array<{ id: SortMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSort(opt.id);
                    setPage(1);
                  }}
                  className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    effectiveSort === opt.id
                      ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Archetype Filter Pills */}
        <div className="no-scrollbar mt-3.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => {
              setArchetype("");
              setPage(1);
            }}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              archetype === ""
                ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            All Archetypes
          </button>
          {archetypes.map((arch) => {
            const active = archetype === arch.slug;
            return (
              <button
                key={arch.slug}
                type="button"
                onClick={() => {
                  setArchetype(active ? "" : arch.slug);
                  setPage(1);
                }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                    : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {arch.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Member Cards Grid */}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="cb-shimmer h-72 rounded-3xl border border-white/[0.07]"
            />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.items.map((member) => {
              const theme = resolveProfileTheme(member.accentTheme);
              const isFollowing = followOverrides[member.userId] ?? member.viewerIsFollowing;
              const followersCount = Math.max(
                0,
                member.followersCount + (followerDelta[member.userId] ?? 0),
              );
              const isBusy = followBusyId === member.userId;
              const sharedLine = formatSharedTitlesLine(member.sharedFavorites);

              return (
                <article
                  key={member.userId}
                  className="cb-card group flex flex-col overflow-hidden rounded-3xl border border-white/[0.09] bg-[#0d111b] shadow-lg transition hover:border-amber-400/35 hover:shadow-xl hover:shadow-black/50"
                >
                  {/* Accent Header Ribbon */}
                  <div className={`relative h-14 bg-gradient-to-r ${theme.barGradient}`}>
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d111b] via-[#0d111b]/35 to-transparent" />
                    <div className="absolute right-3.5 top-3 flex items-center gap-1.5">
                      {member.tasteMatchPct !== null && (
                        <span
                          title={
                            member.matchVerdict
                              ? `${member.tasteMatchPct}% · ${member.matchVerdict}`
                              : `${member.tasteMatchPct}% Taste Match`
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold backdrop-blur-sm ${getMatchStyle(member.tasteMatchPct)}`}
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {member.tasteMatchPct}% Match
                        </span>
                      )}
                      {member.isSelf && (
                        <span className="rounded-full border border-white/20 bg-black/50 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 backdrop-blur-sm">
                          You
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="-mt-7 flex flex-1 flex-col px-5 pb-5">
                    <div className="flex items-end justify-between gap-3">
                      <Link
                        href={`/u/${encodeURIComponent(member.username)}`}
                        className="flex min-w-0 items-end gap-3"
                      >
                        <AvatarDisplay
                          avatarAssetKey={member.avatarAssetKey}
                          displayName={member.displayName}
                          username={member.username}
                          size="md"
                          className="shrink-0 ring-4 ring-[#0d111b]"
                        />
                        <div className="min-w-0 pb-0.5">
                          <div className="flex items-center gap-1.5">
                            <h2 className="truncate text-base font-extrabold text-white transition group-hover:text-amber-300">
                              {member.displayName}
                            </h2>
                            {member.isPrivate && (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-slate-500"
                                aria-label="Private account"
                              />
                            )}
                          </div>
                          <p className="truncate text-xs text-slate-400">@{member.username}</p>
                        </div>
                      </Link>
                    </div>

                    {/* Archetype, Location & Lens Highlight Chips */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${theme.accentBorder} ${theme.accentBg} ${theme.accentText}`}
                      >
                        {member.archetype}
                      </span>

                      {(member.publicCity || member.countryCode) && (
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            member.isSameCity || member.isSameCountry
                              ? "border-sky-400/40 bg-sky-400/15 text-sky-200"
                              : "border-white/10 bg-white/[0.04] text-slate-300"
                          }`}
                        >
                          <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                          {member.publicCity
                            ? `${member.publicCity}${member.countryCode ? `, ${member.countryCode}` : ""}`
                            : member.countryCode}
                          {member.isSameCity
                            ? " · Same City"
                            : member.isSameCountry && lens === "local"
                              ? " · Same Country"
                              : ""}
                        </span>
                      )}

                      {lens === "reviewers" && member.reviewHelpfulVotes > 0 && (
                        <span className="rounded-full border border-violet-400/35 bg-violet-400/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                          {member.reviewHelpfulVotes} helpful votes
                        </span>
                      )}

                      {lens === "diary" && member.publicDiaryVisitsCount > 0 && (
                        <span className="rounded-full border border-rose-400/35 bg-rose-400/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                          {member.publicDiaryVisitsCount} theater{" "}
                          {member.publicDiaryVisitsCount === 1 ? "visit" : "visits"}
                        </span>
                      )}
                    </div>

                    {/* Shared Loved Films Callout (e.g. "You both love Interstellar, Dune & Loki") */}
                    {sharedLine ? (
                      <div className="mt-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.07] px-3 py-2">
                        <p className="text-[11px] font-semibold leading-snug text-emerald-100">
                          <Heart
                            className="mr-1 inline h-3 w-3 text-rose-400"
                            aria-hidden="true"
                          />
                          {sharedLine}
                        </p>
                        {member.matchVerdict && (
                          <p className="mt-0.5 text-[10px] font-medium text-emerald-300/80">
                            {member.matchVerdict}
                            {member.sharedTitlesCount > member.sharedFavorites.length
                              ? ` · ${member.sharedTitlesCount} titles in common`
                              : ""}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-2.5 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-slate-300">
                        {member.bio?.trim() || member.archetypeSubline}
                      </p>
                    )}

                    {/* Mini Pinned Favorites Poster Trio */}
                    {member.pinnedPosters.length > 0 && (
                      <div className="mt-3 flex items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          {member.pinnedPosters.map((url, idx) => {
                            const src = optimizePosterUrl(url, "w185") ?? url;
                            return (
                              <div
                                key={`${member.userId}-p-${idx}`}
                                className="h-11 w-7.5 overflow-hidden rounded-md border border-white/10 bg-[#141926]"
                              >
                                <img
                                  src={src}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            );
                          })}
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          All-Time Picks
                        </span>
                      </div>
                    )}

                    {/* 4-Column Stats Strip */}
                    <div className="mt-auto pt-4">
                      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/[0.06] bg-[#080b12] px-2.5 py-2 text-center">
                        <div>
                          <p className="text-xs font-extrabold text-white">
                            {member.isPrivate && !member.isSelf ? "—" : member.watchedCount}
                          </p>
                          <p className="inline-flex items-center justify-center gap-0.5 text-[10px] text-slate-500">
                            <Film className="h-2.5 w-2.5" aria-hidden="true" />
                            Seen
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-white">
                            {member.isPrivate && !member.isSelf ? "—" : member.publicDiaryVisitsCount}
                          </p>
                          <p className="inline-flex items-center justify-center gap-0.5 text-[10px] text-slate-500">
                            <Ticket className="h-2.5 w-2.5" aria-hidden="true" />
                            Diary
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-white">
                            {member.isPrivate && !member.isSelf ? "—" : member.reviewsCount}
                          </p>
                          <p className="inline-flex items-center justify-center gap-0.5 text-[10px] text-slate-500">
                            <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                            Reviews
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-white">{followersCount}</p>
                          <p className="inline-flex items-center justify-center gap-0.5 text-[10px] text-slate-500">
                            <Users className="h-2.5 w-2.5" aria-hidden="true" />
                            Fans
                          </p>
                        </div>
                      </div>

                      {/* Action Footer */}
                      <div className="mt-3 flex items-center gap-2">
                        {!member.isSelf ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleFollow(member)}
                            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.98] ${
                              isFollowing
                                ? "border border-white/15 bg-white/[0.06] text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                                : "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm shadow-amber-500/20 hover:brightness-105"
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : isFollowing ? (
                              <>
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                Following
                              </>
                            ) : (
                              <>
                                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                Follow
                              </>
                            )}
                          </button>
                        ) : (
                          <Link
                            href="/profile"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/12 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20"
                          >
                            Edit Your Profile
                          </Link>
                        )}

                        {!member.isSelf && !member.isPrivate && (
                          <Link
                            href={`/companion?blend=${encodeURIComponent(member.username)}`}
                            title={`Blend taste with @${member.username}`}
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/45 hover:bg-amber-400/10 hover:text-amber-200"
                          >
                            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Blend</span>
                          </Link>
                        )}

                        <Link
                          href={`/u/${encodeURIComponent(member.username)}`}
                          className="inline-flex items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/[0.08] hover:text-white"
                        >
                          Profile
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {data.totalPages > 1 && (
            <PaginationBar
              page={data.page}
              totalPages={data.totalPages}
              totalCount={data.totalCount}
              pageSize={data.pageSize}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          )}
        </>
      ) : (
        <div className="rounded-3xl border border-white/10 bg-[#0d111b] px-6 py-16 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-slate-400">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-white">No CineBridge members matched</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            {lens === "local"
              ? `No members matched ${localCity ? `${localCity}, ` : ""}${effectiveCountry} yet — try switching regions or browsing all cinephiles.`
              : "Try switching discovery lenses, clearing your archetype filter, or searching a different @username."}
          </p>
          {(query || archetype || lens !== "all" || localCity) && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                flushNow("");
                setArchetype("");
                setLens("all");
                setLocalCity("");
                setPage(1);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Show All Cinephiles
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function MembersDirectoryPage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 gap-4 py-8 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="cb-shimmer h-72 rounded-3xl border border-white/[0.07]" />
          ))}
        </div>
      }
    >
      <MembersDirectoryContent />
    </Suspense>
  );
}
