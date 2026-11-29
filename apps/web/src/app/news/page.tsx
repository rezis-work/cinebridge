"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  Calendar,
  Check,
  Clapperboard,
  Clock,
  ExternalLink,
  Film,
  Flame,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trophy,
  User,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { isAbortError, useDebouncedSearchQuery } from "@/lib/search-utils";

type NewsCategory =
  | "ALL"
  | "UPCOMING_MOVIES"
  | "ACTORS_CASTING"
  | "TRAILERS_FIRST_LOOK"
  | "INDUSTRY_AWARDS";

interface NewsArticleDto {
  id: string;
  title: string;
  summary: string;
  url: string;
  imageUrl: string | null;
  source: string;
  category: Exclude<NewsCategory, "ALL">;
  publishedAt: string;
  tags: string[];
}

interface UpcomingMovieDto {
  tmdbId: number;
  localTitleId: string | null;
  title: string;
  overview: string;
  releaseDate: string | null;
  daysUntilRelease: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  popularity: number;
  voteAverage: number | null;
}

interface TrendingActorDto {
  tmdbId: number;
  localPersonId: string | null;
  name: string;
  department: string;
  profileImageUrl: string | null;
  popularity: number;
  knownFor: Array<{
    tmdbId: number;
    title: string;
    mediaType: "MOVIE" | "SERIES";
    releaseYear: number | null;
    posterUrl: string | null;
  }>;
}

interface NewsHubResponse {
  featured: NewsArticleDto | null;
  articles: NewsArticleDto[];
  totalArticles: number;
  upcomingMovies: UpcomingMovieDto[];
  trendingActors: TrendingActorDto[];
  sources: string[];
  updatedAt: string;
}

const CATEGORY_TABS: Array<{
  id: NewsCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "ALL", label: "All Buzz", icon: Flame },
  { id: "UPCOMING_MOVIES", label: "Upcoming Movies", icon: Calendar },
  { id: "ACTORS_CASTING", label: "Actors & Casting", icon: User },
  { id: "TRAILERS_FIRST_LOOK", label: "Trailers & First Looks", icon: Video },
  { id: "INDUSTRY_AWARDS", label: "Awards & Box Office", icon: Trophy },
];

const QUICK_TOPICS: Array<{ label: string; kind: "actor" | "movie" | "all" }> = [
  { label: "Christopher Nolan", kind: "actor" },
  { label: "Zendaya", kind: "actor" },
  { label: "Timothée Chalamet", kind: "actor" },
  { label: "Denis Villeneuve", kind: "actor" },
  { label: "Pedro Pascal", kind: "actor" },
  { label: "Cillian Murphy", kind: "actor" },
  { label: "Dune: Messiah", kind: "movie" },
  { label: "The Odyssey", kind: "movie" },
  { label: "Oscars", kind: "all" },
];

function categoryMeta(cat: Exclude<NewsCategory, "ALL">) {
  switch (cat) {
    case "UPCOMING_MOVIES":
      return { label: "Upcoming Movie", cls: "border-amber-400/35 bg-amber-400/15 text-amber-200" };
    case "ACTORS_CASTING":
      return { label: "Actors & Casting", cls: "border-rose-400/35 bg-rose-400/15 text-rose-200" };
    case "TRAILERS_FIRST_LOOK":
      return { label: "Trailer & First Look", cls: "border-sky-400/35 bg-sky-400/15 text-sky-200" };
    case "INDUSTRY_AWARDS":
      return { label: "Awards & Industry", cls: "border-violet-400/35 bg-violet-400/15 text-violet-200" };
  }
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatReleaseBadge(releaseDate: string | null, daysUntil: number | null): string {
  if (daysUntil !== null) {
    if (daysUntil <= 0) return "Now Playing";
    if (daysUntil === 1) return "Tomorrow";
    if (daysUntil <= 30) return `In ${daysUntil} days`;
  }
  if (!releaseDate) return "Coming Soon";
  const d = new Date(releaseDate);
  if (Number.isNaN(d.getTime())) return releaseDate;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function CinemaNewsHubPage() {
  const { account, country } = useAuth();
  const [category, setCategory] = useState<NewsCategory>("ALL");
  const [hub, setHub] = useState<NewsHubResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Targeted Actor / Movie News Spotlight Search
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchInput, setSearchInput] = useState("");
  const [searchKind, setSearchKind] = useState<"all" | "actor" | "movie">("all");
  const {
    debouncedQuery,
    isPending: isSearchPending,
    flushNow: flushNewsSearch,
  } = useDebouncedSearchQuery(searchInput, { delayMs: 350, minLength: 2 });
  const [spotlightQuery, setSpotlightQuery] = useState<string | null>(null);
  const [spotlightKind, setSpotlightKind] = useState<"all" | "actor" | "movie">("all");
  const [spotlightArticles, setSpotlightArticles] = useState<NewsArticleDto[]>([]);
  const [spotlightLoading, setSpotlightLoading] = useState(false);

  // Quick watchlist feedback
  const [savedWatchlistIds, setSavedWatchlistIds] = useState<Set<string>>(() => new Set());
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadHub = useCallback(
    async (cat: NewsCategory, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const reg = country && country.length === 2 ? country : "US";
        const data = await apiRequest<NewsHubResponse>(
          `/v1/catalog/news?category=${encodeURIComponent(cat)}&region=${encodeURIComponent(reg)}&limit=30`,
        );
        setHub(data);
      } catch {
        setHub(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [country],
  );

  useEffect(() => {
    void loadHub(category);
  }, [category, loadHub]);

  // Run targeted actor/movie search whenever debouncedQuery changes (and reset cleanly when cleared)
  useEffect(() => {
    if (!debouncedQuery || debouncedQuery.length < 2) {
      setSpotlightQuery(null);
      setSpotlightArticles([]);
      setSpotlightLoading(false);
      return;
    }
    const controller = new AbortController();
    setSpotlightQuery(debouncedQuery);
    setSpotlightKind(searchKind);
    setSpotlightLoading(true);
    apiRequest<{ items: NewsArticleDto[] }>(
      `/v1/catalog/news/search?q=${encodeURIComponent(debouncedQuery)}&kind=${searchKind}&limit=12`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setSpotlightArticles(res.items ?? []);
        }
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          setSpotlightArticles([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSpotlightLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [debouncedQuery, searchKind]);

  const triggerSpotlight = (query: string, kind: "actor" | "movie" | "all") => {
    setSearchKind(kind);
    setSearchInput(query);
    flushNewsSearch(query);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const clearSpotlight = (keepFocus = true) => {
    setSearchInput("");
    flushNewsSearch("");
    setSpotlightQuery(null);
    setSpotlightArticles([]);
    setSpotlightLoading(false);
    if (keepFocus) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  };

  const handleQuickWatchlist = async (titleId: string) => {
    if (!account || savingId) return;
    setSavingId(titleId);
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setSavedWatchlistIds((prev) => new Set([...prev, titleId]));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-8 pb-14">
      {/* ============================================================
          HEADER + LIVE ACTOR / UPCOMING MOVIE NEWS SEARCH
      ============================================================ */}
      <section className="rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#141929] via-[#0e121c] to-[#080a10] p-6 shadow-2xl sm:p-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-200">
                <Newspaper className="h-3.5 w-3.5" />
                Live Cinema &amp; Actors News Hub
              </span>
              {hub?.sources && hub.sources.length > 0 && (
                <span className="text-xs text-slate-400">
                  Aggregated from {hub.sources.slice(0, 4).join(" · ")} &amp; TMDB
                </span>
              )}
            </div>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Upcoming Movies, Casting &amp; Actor Buzz
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
              Breaking film headlines, theatrical release countdowns, trending stars, and instant live press search for any actor, director, or upcoming movie.
            </p>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadHub(category, true)}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-amber-300" : ""}`} />
            Refresh Feed
          </button>
        </div>

        {/* Live Search Bar */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              flushNewsSearch();
            }}
            role="search"
            aria-label="Search live cinema and actor news"
            className="relative flex-1"
          >
            {spotlightLoading ? (
              <Loader2
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-400"
                aria-hidden="true"
              />
            ) : (
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
            )}
            <input
              ref={searchInputRef}
              type="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (searchInput) {
                    e.preventDefault();
                    clearSpotlight(true);
                  } else {
                    searchInputRef.current?.blur();
                  }
                }
              }}
              placeholder="Search live news about any actor, director, or upcoming movie (e.g. Zendaya, Dune, Nolan)..."
              className={`w-full rounded-2xl border border-white/12 bg-[#090d16] py-3 pl-10 text-sm text-white placeholder-slate-500 outline-none transition focus:border-amber-400/60 ${
                isSearchPending && searchInput.trim().length >= 2 ? "pr-12 sm:pr-28" : "pr-12"
              }`}
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {isSearchPending && searchInput.trim().length >= 2 && (
                <button
                  type="submit"
                  className="hidden rounded-lg border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25 sm:inline-block"
                >
                  Search ↵
                </button>
              )}
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear news search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => clearSpotlight(true)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>

          <div className="flex gap-1.5 rounded-2xl border border-white/10 bg-[#090d16] p-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "actor", label: "Actors" },
                { id: "movie", label: "Movies" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSearchKind(opt.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  searchKind === opt.id
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Topic Chips */}
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold text-slate-500">Hot searches:</span>
          {QUICK_TOPICS.map((topic) => (
            <button
              key={topic.label}
              type="button"
              onClick={() => triggerSpotlight(topic.label, topic.kind)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                spotlightQuery?.toLowerCase() === topic.label.toLowerCase()
                  ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
              }`}
            >
              {topic.kind === "actor" ? "★ " : topic.kind === "movie" ? "🎬 " : ""}
              {topic.label}
            </button>
          ))}
        </div>
      </section>

      {/* ============================================================
          TARGETED ACTOR / MOVIE SPOTLIGHT SEARCH RESULTS
      ============================================================ */}
      {spotlightQuery && (
        <section className="rounded-3xl border border-amber-400/35 bg-[#0e1320] p-6 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-300" />
                <h2 className="text-lg font-extrabold text-white">
                  Live Press Spotlight: &ldquo;{spotlightQuery}&rdquo;
                </h2>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                  {spotlightKind}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Real-time news headlines pulled across entertainment press for {spotlightQuery}.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {spotlightKind === "actor" && (
                <Link
                  href={`/people?q=${encodeURIComponent(spotlightQuery)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-400/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:brightness-110"
                >
                  <User className="h-3.5 w-3.5" />
                  Open in Actors Directory
                </Link>
              )}
              <button
                type="button"
                onClick={() => clearSpotlight(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          {spotlightLoading ? (
            <div className="mt-5 flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
              Fetching live headlines for {spotlightQuery}...
            </div>
          ) : spotlightArticles.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No recent headlines found for &ldquo;{spotlightQuery}&rdquo;. Try another actor or movie name.
            </p>
          ) : (
            <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {spotlightArticles.map((art) => {
                const badge = categoryMeta(art.category);
                return (
                  <a
                    key={art.id}
                    href={art.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#13192a] p-4 transition hover:border-amber-400/45"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className={`rounded-full border px-2 py-0.5 font-bold ${badge.cls}`}>
                          {art.source}
                        </span>
                        <span className="text-slate-500">{formatRelativeTime(art.publishedAt)}</span>
                      </div>
                      <h3 className="mt-2.5 line-clamp-3 text-sm font-bold leading-snug text-white group-hover:text-amber-200">
                        {art.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">{art.summary}</p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                      Read article
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </a>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          FEATURED BREAKING STORY HERO
      ============================================================ */}
      {loading ? (
        <div className="h-80 w-full rounded-3xl cb-shimmer" />
      ) : hub?.featured ? (
        <section className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0d1018] shadow-2xl">
          <div className="grid lg:grid-cols-12">
            <div className="relative min-h-[240px] bg-gradient-to-br from-[#1d1832] via-[#13192c] to-[#1a130b] lg:col-span-7">
              {hub.featured.imageUrl ? (
                <img
                  src={hub.featured.imageUrl}
                  alt={hub.featured.title}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Clapperboard className="h-16 w-16 text-amber-400/30" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0d1018] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#0d1018]" />
              <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/85 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                <Flame className="h-3.5 w-3.5" />
                Top Story
              </span>
            </div>

            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${categoryMeta(hub.featured.category).cls}`}
                  >
                    {categoryMeta(hub.featured.category).label}
                  </span>
                  <span className="font-semibold text-slate-300">{hub.featured.source}</span>
                  <span className="text-slate-500">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formatRelativeTime(hub.featured.publishedAt)}
                  </span>
                </div>

                <h2 className="mt-4 text-2xl font-extrabold leading-tight text-white">
                  {hub.featured.title}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  {hub.featured.summary}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap gap-2.5">
                <a
                  href={hub.featured.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-105"
                >
                  Read Full Story
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <Link
                  href="/companion"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-white"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  Discuss with AI
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* ============================================================
          TRENDING ACTORS & FILMMAKERS THIS WEEK (with 1-Click Actor News)
      ============================================================ */}
      {hub && hub.trendingActors.length > 0 && (
        <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-rose-300" />
                <h2 className="text-lg font-extrabold text-white">
                  Trending Actors &amp; Filmmakers This Week
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Tap any star to load live breaking headlines about them or open their full filmography.
              </p>
            </div>
            <Link
              href="/people"
              className="inline-flex items-center gap-1 text-xs font-bold text-rose-300 hover:text-rose-200"
            >
              Browse All Actors &amp; Directors
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7">
            {hub.trendingActors.slice(0, 14).map((actor) => (
              <div
                key={actor.tmdbId}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131826] transition hover:border-rose-400/40"
              >
                <div>
                  <div className="relative aspect-[3/4] w-full bg-[#181e30]">
                    {actor.profileImageUrl ? (
                      <img
                        src={optimizePosterUrl(actor.profileImageUrl, "w342") ?? actor.profileImageUrl}
                        alt={actor.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <User className="h-8 w-8 text-slate-600" />
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-200">
                      {actor.department}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-extrabold text-white">{actor.name}</p>
                    {actor.knownFor[0] && (
                      <p className="mt-0.5 truncate text-[10px] text-slate-400">
                        {actor.knownFor[0].title}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex gap-1 border-t border-white/[0.06] p-2">
                  <button
                    type="button"
                    onClick={() => triggerSpotlight(actor.name, "actor")}
                    className="flex-1 rounded-lg bg-rose-500/15 py-1.5 text-[10px] font-bold text-rose-200 transition hover:bg-rose-500/25"
                  >
                    News
                  </button>
                  <Link
                    href={
                      actor.localPersonId
                        ? `/people/${actor.localPersonId}`
                        : `/people?q=${encodeURIComponent(actor.name)}`
                    }
                    className="flex-1 rounded-lg border border-white/10 py-1.5 text-center text-[10px] font-semibold text-slate-300 transition hover:border-white/25 hover:text-white"
                  >
                    Profile
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ============================================================
          UPCOMING MOVIES RELEASE RADAR
      ============================================================ */}
      {hub && hub.upcomingMovies.length > 0 && (
        <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-amber-300" />
                <h2 className="text-lg font-extrabold text-white">Upcoming Movies Radar</h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Upcoming theatrical releases via TMDB — check release countdowns, add to Watchlist, or pull instant buzz.
              </p>
            </div>
            <Link
              href="/calendar"
              className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
            >
              TV &amp; Release Calendar
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {hub.upcomingMovies.slice(0, 12).map((movie) => {
              const saved = movie.localTitleId ? savedWatchlistIds.has(movie.localTitleId) : false;
              return (
                <div
                  key={movie.tmdbId}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131826] transition hover:border-amber-400/40"
                >
                  <div>
                    <div className="relative aspect-[2/3] w-full bg-[#171d2e]">
                      {movie.posterUrl ? (
                        <img
                          src={optimizePosterUrl(movie.posterUrl, "w342") ?? movie.posterUrl}
                          alt={movie.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film className="h-8 w-8 text-slate-600" />
                        </div>
                      )}
                      <span className="absolute left-2.5 top-2.5 rounded-lg border border-amber-400/40 bg-black/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                        {formatReleaseBadge(movie.releaseDate, movie.daysUntilRelease)}
                      </span>
                      {movie.voteAverage && (
                        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-lg bg-black/80 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                          {movie.voteAverage.toFixed(1)}
                        </span>
                      )}
                    </div>

                    <div className="p-3">
                      {movie.localTitleId ? (
                        <Link
                          href={`/titles/${movie.localTitleId}`}
                          className="line-clamp-1 text-xs font-extrabold text-white hover:text-amber-300"
                        >
                          {movie.title}
                        </Link>
                      ) : (
                        <p className="line-clamp-1 text-xs font-extrabold text-white">
                          {movie.title}
                        </p>
                      )}
                      {movie.genres.length > 0 && (
                        <p className="mt-0.5 truncate text-[10px] text-slate-400">
                          {movie.genres.slice(0, 2).join(" · ")}
                        </p>
                      )}
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                        {movie.overview}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-1.5 border-t border-white/[0.06] p-2.5">
                    <button
                      type="button"
                      onClick={() => triggerSpotlight(movie.title, "movie")}
                      className="flex-1 rounded-lg border border-white/10 bg-white/[0.03] py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400/40 hover:text-amber-200"
                    >
                      Buzz
                    </button>
                    {movie.localTitleId && account ? (
                      <button
                        type="button"
                        disabled={savingId === movie.localTitleId || saved}
                        onClick={() => void handleQuickWatchlist(movie.localTitleId!)}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition ${
                          saved
                            ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                        }`}
                      >
                        {saved ? <Check className="h-3 w-3" /> : <Bookmark className="h-3 w-3" />}
                        {saved ? "Saved" : "Watchlist"}
                      </button>
                    ) : movie.localTitleId ? (
                      <Link
                        href={`/titles/${movie.localTitleId}`}
                        className="flex-1 rounded-lg bg-amber-400/15 py-1.5 text-center text-[11px] font-bold text-amber-200 hover:bg-amber-400/25"
                      >
                        Details
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ============================================================
          LATEST CINEMA JOURNALISM FEED (FILTERABLE BY CATEGORY)
      ============================================================ */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-extrabold text-white">Latest Cinema &amp; Actor Headlines</h2>
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0d1018] p-1">
            {CATEGORY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-72 rounded-3xl cb-shimmer" />
            ))}
          </div>
        ) : !hub || hub.articles.length === 0 ? (
          <div className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-10 text-center text-sm text-slate-400">
            No articles found for this filter right now. Try switching to All Buzz or searching above.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {hub.articles.map((article) => {
              const badge = categoryMeta(article.category);
              return (
                <a
                  key={article.id}
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0d1018] transition hover:border-amber-400/40"
                >
                  <div>
                    <div className="relative h-44 w-full overflow-hidden bg-gradient-to-br from-[#181e30] via-[#121625] to-[#1a130b]">
                      {article.imageUrl ? (
                        <img
                          src={article.imageUrl}
                          alt={article.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
                          <Newspaper className="h-8 w-8 text-amber-400/30" />
                          <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                            {article.source}
                          </span>
                        </div>
                      )}
                      <span
                        className={`absolute left-3 top-3 rounded-full border px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-sm ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">{article.source}</span>
                        <span>{formatRelativeTime(article.publishedAt)}</span>
                      </div>
                      <h3 className="mt-2 line-clamp-3 text-base font-extrabold leading-snug text-white group-hover:text-amber-200">
                        {article.title}
                      </h3>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-400">
                        {article.summary}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.06] px-5 py-3 text-xs font-bold text-amber-300">
                    <span>Read Story</span>
                    <ExternalLink className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
