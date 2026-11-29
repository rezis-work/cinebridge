"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Loader2,
  MapPin,
  Newspaper,
  Sparkles,
  Star,
  Trophy,
  Tv,
  User,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AttributionBar } from "@/components/ui";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";

interface PersonCompletionEntryDto {
  status: string;
  isFavorite: boolean;
  rating: number | null;
}

interface PersonCompletionDto {
  signedIn: boolean;
  entriesByTitleId: Record<string, PersonCompletionEntryDto>;
  allCredits: {
    total: number;
    watched: number;
    watchlisted: number;
    unseen: number;
    pct: number;
  };
  directing: {
    total: number;
    watched: number;
    watchlisted: number;
    unseen: number;
    pct: number;
    isComplete: boolean;
  };
}

interface PersonCreditDto {
  creditId: string;
  department: string;
  roleName: string;
  characterName: string | null;
  billingOrder: number | null;
  title: {
    id: string;
    type: "MOVIE" | "SERIES";
    canonicalTitle: string;
    slug: string;
    releaseYear: number | null;
    posterUrl: string | null;
    backdropUrl: string | null;
    popularityScore: number;
    genres: Array<{ id: string; slug: string; name: string }>;
  };
}

interface PersonExternalCreditDto {
  provider: string;
  externalId: string;
  mediaType: "MOVIE" | "SERIES";
  title: string;
  releaseYear: number | null;
  characterName: string | null;
  roleName: string;
  department: string;
  posterUrl: string | null;
  popularityScore: number;
  localTitleId: string | null;
}

interface PersonDetailDto {
  id: string;
  canonicalName: string;
  knownForDepartment: string | null;
  biography: string | null;
  birthDate: string | null;
  deathDate: string | null;
  placeOfBirth: string | null;
  profileImageUrl: string | null;
  aliases: string[];
  imdbId: string | null;
  homepage: string | null;
  filmography: PersonCreditDto[];
  externalCredits: PersonExternalCreditDto[];
  attributions: string[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function computeAge(birthIso: string | null, deathIso: string | null): number | null {
  if (!birthIso) return null;
  const birth = new Date(birthIso);
  if (Number.isNaN(birth.getTime())) return null;
  const end = deathIso ? new Date(deathIso) : new Date();
  if (Number.isNaN(end.getTime())) return null;
  let age = end.getUTCFullYear() - birth.getUTCFullYear();
  const mDiff = end.getUTCMonth() - birth.getUTCMonth();
  if (mDiff < 0 || (mDiff === 0 && end.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function formatLongDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function PersonProfilePage() {
  const params = useParams<{ id: string }>();
  const personId = params?.id ?? "";
  const { account } = useAuth();

  const [person, setPerson] = useState<PersonDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filmography Completion Tracker state
  const [entriesByTitleId, setEntriesByTitleId] = useState<
    Record<string, PersonCompletionEntryDto>
  >({});
  const [trackerScope, setTrackerScope] = useState<"directing" | "all">("all");
  const [bulkAdding, setBulkAdding] = useState(false);
  const [savingTitleId, setSavingTitleId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [bioExpanded, setBioExpanded] = useState(false);
  const [deptFilter, setDeptFilter] = useState<"ALL" | "Acting" | "Directing" | "CREW">("ALL");
  const [watchFilter, setWatchFilter] = useState<"ALL" | "UNSEEN" | "SEEN" | "WATCHLIST">("ALL");
  const [mediaFilter, setMediaFilter] = useState<"ALL" | "MOVIE" | "SERIES">("ALL");
  const [sortBy, setSortBy] = useState<"newest" | "popularity" | "oldest">("newest");

  const [actorNews, setActorNews] = useState<
    Array<{
      id: string;
      title: string;
      summary: string;
      url: string;
      source: string;
      publishedAt: string;
    }>
  >([]);
  const [loadingNews, setLoadingNews] = useState(false);

  useEffect(() => {
    if (!person?.canonicalName) return;
    let active = true;
    setLoadingNews(true);
    apiRequest<{
      items: Array<{
        id: string;
        title: string;
        summary: string;
        url: string;
        source: string;
        publishedAt: string;
      }>;
    }>(`/v1/catalog/news/search?q=${encodeURIComponent(person.canonicalName)}&kind=actor&limit=6`)
      .then((res) => {
        if (active) setActorNews(res.items ?? []);
      })
      .catch(() => {
        if (active) setActorNews([]);
      })
      .finally(() => {
        if (active) setLoadingNews(false);
      });
    return () => {
      active = false;
    };
  }, [person?.canonicalName]);

  const loadPerson = useCallback(async () => {
    if (!personId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<PersonDetailDto>(`/v1/catalog/people/${personId}`);
      setPerson(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load person profile");
    } finally {
      setLoading(false);
    }
  }, [personId]);

  useEffect(() => {
    void loadPerson();
  }, [loadPerson]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Load user's filmography completion state for this actor/director
  useEffect(() => {
    if (!personId) return;
    let active = true;
    void apiRequest<PersonCompletionDto>(`/v1/catalog/people/${personId}/completion`)
      .then((res) => {
        if (!active) return;
        setEntriesByTitleId(res.entriesByTitleId ?? {});
        if (res.directing.total >= 2) {
          setTrackerScope("directing");
        } else {
          setTrackerScope("all");
        }
      })
      .catch(() => {
        if (active) setEntriesByTitleId({});
      });
    return () => {
      active = false;
    };
  }, [personId, account?.user.id]);

  // Compute live completion stats dynamically from person.filmography + entriesByTitleId (instant optimistic updates!)
  const completionStats = useMemo(() => {
    if (!person) {
      return {
        allIds: [] as string[],
        directingIds: [] as string[],
        hasDirectingScope: false,
        activeIds: [] as string[],
        total: 0,
        watched: 0,
        watchlisted: 0,
        unseenNotWatchlisted: 0,
        unseenTotal: 0,
        pct: 0,
        isDirectorCompletionist: false,
        isComplete: false,
      };
    }

    const allIds = [...new Set(person.filmography.map((c) => c.title.id))];
    const directingIds = [
      ...new Set(
        person.filmography
          .filter(
            (c) =>
              c.department.toLowerCase() === "directing" ||
              c.roleName.toLowerCase() === "director",
          )
          .map((c) => c.title.id),
      ),
    ];

    const hasDirectingScope = directingIds.length >= 2;
    const activeIds =
      hasDirectingScope && trackerScope === "directing" ? directingIds : allIds;

    let watched = 0;
    let watchlisted = 0;
    let unseenNotWatchlisted = 0;
    for (const tid of activeIds) {
      const st = entriesByTitleId[tid]?.status;
      if (st === "WATCHED" || st === "REWATCH") {
        watched += 1;
      } else if (st === "WATCH_LATER" || st === "WATCHING") {
        watchlisted += 1;
      } else {
        unseenNotWatchlisted += 1;
      }
    }

    let dirWatched = 0;
    for (const tid of directingIds) {
      const st = entriesByTitleId[tid]?.status;
      if (st === "WATCHED" || st === "REWATCH") dirWatched += 1;
    }

    const total = activeIds.length;
    const unseenTotal = Math.max(0, total - watched);
    const pct = total > 0 ? Math.round((watched / total) * 100) : 0;
    const isDirectorCompletionist =
      directingIds.length >= 2 && dirWatched === directingIds.length;
    const isComplete = total > 0 && watched === total;

    return {
      allIds,
      directingIds,
      hasDirectingScope,
      activeIds,
      total,
      watched,
      watchlisted,
      unseenNotWatchlisted,
      unseenTotal,
      pct,
      isDirectorCompletionist,
      isComplete,
    };
  }, [person, entriesByTitleId, trackerScope]);

  const handleBulkAddRemaining = async () => {
    if (!account || !personId || bulkAdding || completionStats.unseenNotWatchlisted === 0) return;
    setBulkAdding(true);
    try {
      const scope =
        completionStats.hasDirectingScope && trackerScope === "directing" ? "directing" : "all";
      const res = await apiRequest<{ addedCount: number; addedTitleIds: string[] }>(
        `/v1/catalog/people/${personId}/watchlist-remaining`,
        {
          method: "POST",
          body: JSON.stringify({ scope }),
        },
      );

      if (res.addedTitleIds.length > 0) {
        setEntriesByTitleId((prev) => {
          const next = { ...prev };
          for (const tid of res.addedTitleIds) {
            next[tid] = { status: "WATCH_LATER", isFavorite: false, rating: null };
          }
          return next;
        });
        showToast(
          `Added ${res.addedCount} unseen ${res.addedCount === 1 ? "title" : "titles"} to your Watchlist!`,
        );
      } else {
        showToast("All remaining unseen titles are already in your Watchlist!");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add remaining titles");
    } finally {
      setBulkAdding(false);
    }
  };

  const handleQuickStatus = async (
    e: React.MouseEvent,
    titleId: string,
    targetStatus: "WATCHED" | "WATCH_LATER",
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!account || savingTitleId === titleId) return;

    const current = entriesByTitleId[titleId];
    const isAlreadyTarget =
      targetStatus === "WATCHED"
        ? current?.status === "WATCHED" || current?.status === "REWATCH"
        : current?.status === "WATCH_LATER";

    setSavingTitleId(titleId);
    try {
      if (isAlreadyTarget) {
        await apiRequest(`/v1/me/watch-history/${titleId}`, { method: "DELETE" });
        setEntriesByTitleId((prev) => {
          const next = { ...prev };
          delete next[titleId];
          return next;
        });
        showToast(targetStatus === "WATCHED" ? "Marked as unseen" : "Removed from Watchlist");
      } else {
        await apiRequest(`/v1/me/watch-history/${titleId}`, {
          method: "PUT",
          body: JSON.stringify({ status: targetStatus }),
        });
        setEntriesByTitleId((prev) => ({
          ...prev,
          [titleId]: {
            status: targetStatus,
            isFavorite: prev[titleId]?.isFavorite ?? false,
            rating: prev[titleId]?.rating ?? null,
          },
        }));
        showToast(targetStatus === "WATCHED" ? "Marked as Seen ✓" : "Added to Watchlist");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update status");
    } finally {
      setSavingTitleId(null);
    }
  };

  const knownFor = useMemo(() => {
    if (!person) return [];
    const byTitle = new Map<string, PersonCreditDto>();
    for (const c of person.filmography) {
      const prev = byTitle.get(c.title.id);
      if (!prev || c.title.popularityScore > prev.title.popularityScore) {
        byTitle.set(c.title.id, c);
      }
    }
    return [...byTitle.values()]
      .sort((a, b) => b.title.popularityScore - a.title.popularityScore)
      .slice(0, 6);
  }, [person]);

  const filteredFilmography = useMemo(() => {
    if (!person) return [];
    let list = [...person.filmography];
    if (deptFilter === "Acting") {
      list = list.filter((c) => c.department.toLowerCase() === "acting");
    } else if (deptFilter === "Directing") {
      list = list.filter(
        (c) =>
          c.department.toLowerCase() === "directing" || c.roleName.toLowerCase() === "director",
      );
    } else if (deptFilter === "CREW") {
      list = list.filter(
        (c) =>
          c.department.toLowerCase() !== "acting" &&
          c.department.toLowerCase() !== "directing" &&
          c.roleName.toLowerCase() !== "director",
      );
    }
    if (mediaFilter !== "ALL") {
      list = list.filter((c) => c.title.type === mediaFilter);
    }
    if (watchFilter !== "ALL") {
      list = list.filter((c) => {
        const st = entriesByTitleId[c.title.id]?.status;
        const isSeen = st === "WATCHED" || st === "REWATCH";
        const isWl = st === "WATCH_LATER" || st === "WATCHING";
        if (watchFilter === "SEEN") return isSeen;
        if (watchFilter === "WATCHLIST") return isWl;
        return !isSeen;
      });
    }

    list.sort((a, b) => {
      if (sortBy === "popularity") return b.title.popularityScore - a.title.popularityScore;
      if (sortBy === "oldest") {
        return (a.title.releaseYear ?? 9999) - (b.title.releaseYear ?? 9999);
      }
      return (b.title.releaseYear ?? -1) - (a.title.releaseYear ?? -1);
    });
    return list;
  }, [person, deptFilter, watchFilter, entriesByTitleId, mediaFilter, sortBy]);

  const extraExternalCredits = useMemo(() => {
    if (!person) return [];
    const localIds = new Set(person.filmography.map((c) => c.title.id));
    return (person.externalCredits ?? []).filter(
      (ext) => !ext.localTitleId || !localIds.has(ext.localTitleId),
    );
  }, [person]);

  const stats = useMemo(() => {
    if (!person) {
      return { totalCredits: 0, movies: 0, series: 0, span: "—" };
    }
    const allYears: number[] = [];
    const titleTypes = new Map<string, "MOVIE" | "SERIES">();
    for (const c of person.filmography) {
      titleTypes.set(c.title.id, c.title.type);
      if (c.title.releaseYear) allYears.push(c.title.releaseYear);
    }
    for (const ext of person.externalCredits ?? []) {
      if (ext.releaseYear) allYears.push(ext.releaseYear);
    }
    const movies = [...titleTypes.values()].filter((t) => t === "MOVIE").length;
    const series = [...titleTypes.values()].filter((t) => t === "SERIES").length;
    const span =
      allYears.length > 0
        ? `${Math.min(...allYears)}–${Math.max(...allYears)}`
        : "—";
    return {
      totalCredits: Math.max(person.filmography.length, (person.externalCredits ?? []).length),
      movies,
      series,
      span,
    };
  }, [person]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-[380px] w-full rounded-3xl cb-shimmer" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="aspect-[2/3] rounded-2xl cb-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !person) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-rose-500/35 bg-rose-950/30 p-8 text-center">
        <p className="text-lg font-bold text-rose-100">{error ?? "Person not found"}</p>
        <Link
          href="/people"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Browse Actors &amp; Directors
        </Link>
      </div>
    );
  }

  const age = computeAge(person.birthDate, person.deathDate);
  const birthFormatted = formatLongDate(person.birthDate);
  const deathFormatted = formatLongDate(person.deathDate);
  const heroBackdrop = knownFor.find((k) => k.title.backdropUrl)?.title.backdropUrl ?? null;

  return (
    <div className="space-y-8 pb-12">
      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border border-amber-400/45 bg-[#121726] px-4 py-2.5 text-xs font-bold text-amber-100 shadow-2xl"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          {toast}
        </div>
      )}

      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/people"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Actors &amp; Directors
        </Link>
      </div>

      {/* CINEMATIC ACTOR PORTRAIT HERO */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0b0e17] shadow-2xl shadow-black/60">
        {/* Ambient Cinema Backdrop from Top Film */}
        <div className="absolute inset-0">
          {heroBackdrop ? (
            <img
              src={optimizePosterUrl(heroBackdrop, "w500") ?? heroBackdrop}
              alt=""
              aria-hidden="true"
              decoding="async"
              className="h-full w-full object-cover object-center opacity-20"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-amber-500/15 via-slate-900 to-[#06070b]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#06070b] via-[#06070b]/92 to-[#06070b]/70" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0e17] via-transparent to-[#06070b]/50" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_15%,rgba(245,184,65,0.16),transparent_48%)]" />
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-7 p-6 sm:p-8 lg:grid-cols-[240px_1fr] lg:p-10">
          {/* 3:4 Studio Portrait */}
          <div className="mx-auto w-48 shrink-0 sm:w-56 lg:mx-0 lg:w-full">
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl shadow-black/80 ring-1 ring-amber-400/25">
              {person.profileImageUrl ? (
                <img
                  src={optimizePosterUrl(person.profileImageUrl, "w342") ?? person.profileImageUrl}
                  alt={person.canonicalName}
                  decoding="async"
                  className="aspect-[3/4] w-full object-cover object-top"
                />
              ) : (
                <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-950 text-amber-200/80">
                  <span className="text-4xl font-black tracking-tight">
                    {getInitials(person.canonicalName)}
                  </span>
                  <span className="text-xs text-slate-400">
                    {person.knownForDepartment ?? "Filmmaker"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Identity, Bio & Stats */}
          <div className="flex flex-col space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {person.knownForDepartment && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-200">
                    <Clapperboard className="h-3.5 w-3.5" />
                    {person.knownForDepartment}
                  </span>
                )}
                {person.imdbId && (
                  <a
                    href={`https://www.imdb.com/name/${person.imdbId}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
                  >
                    IMDb
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {person.homepage && (
                  <a
                    href={person.homepage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
                  >
                    <Globe className="h-3 w-3" />
                    Official Site
                  </a>
                )}
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
                {person.canonicalName}
              </h1>

              {/* Birth / Lifespan / Birthplace */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                {birthFormatted && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-amber-300" />
                    Born {birthFormatted}
                    {age !== null && !deathFormatted && (
                      <span className="text-slate-400"> (Age {age})</span>
                    )}
                  </span>
                )}
                {deathFormatted && (
                  <span className="text-slate-400">
                    Died {deathFormatted}
                    {age !== null ? ` (Aged ${age})` : ""}
                  </span>
                )}
                {person.placeOfBirth && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-teal-300" />
                    {person.placeOfBirth}
                  </span>
                )}
              </div>
            </div>

            {/* Biography */}
            {person.biography ? (
              <div className="max-w-3xl space-y-2">
                <p
                  className={`whitespace-pre-line text-sm leading-relaxed text-slate-200/90 ${
                    bioExpanded ? "" : "line-clamp-4"
                  }`}
                >
                  {person.biography}
                </p>
                {person.biography.length > 320 && (
                  <button
                    type="button"
                    onClick={() => setBioExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200"
                  >
                    {bioExpanded ? (
                      <>
                        Show less <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Read full biography <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-sm italic text-slate-400">
                Biography details will appear automatically as provider metadata expands.
              </p>
            )}

            {/* Career Stats Row */}
            <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#07090f]/80 px-4 py-3">
                <p className="text-[11px] text-slate-400">CineBridge Credits</p>
                <p className="mt-0.5 text-xl font-extrabold text-white">
                  {person.filmography.length}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#07090f]/80 px-4 py-3">
                <p className="text-[11px] text-slate-400">Total Notable Credits</p>
                <p className="mt-0.5 text-xl font-extrabold text-amber-300">
                  {stats.totalCredits}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#07090f]/80 px-4 py-3">
                <p className="text-[11px] text-slate-400">Movies / Series</p>
                <p className="mt-0.5 text-xl font-extrabold text-white">
                  {stats.movies} <span className="text-sm font-normal text-slate-500">/</span>{" "}
                  {stats.series}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#07090f]/80 px-4 py-3">
                <p className="text-[11px] text-slate-400">Career Span</p>
                <p className="mt-0.5 text-xl font-extrabold text-teal-300">{stats.span}</p>
              </div>
            </div>

            {/* Also Known As */}
            {person.aliases.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="text-slate-500">Also known as:</span>
                {person.aliases.slice(0, 6).map((alias) => (
                  <span
                    key={alias}
                    className="rounded-md border border-white/[0.07] bg-white/[0.04] px-2 py-0.5 text-slate-300"
                  >
                    {alias}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FILMOGRAPHY COMPLETION TRACKER */}
      {completionStats.total > 0 && (
        <section
          aria-label="Filmography completion tracker"
          className={`relative overflow-hidden rounded-3xl border p-5 shadow-xl sm:p-6 ${
            completionStats.isComplete
              ? "border-amber-400/50 bg-gradient-to-br from-[#231b0b] via-[#131520] to-[#0a0d15]"
              : "border-white/[0.1] bg-gradient-to-br from-[#111828] via-[#0e121c] to-[#080b12]"
          }`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {completionStats.isDirectorCompletionist ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/25 px-3 py-1 text-xs font-extrabold text-amber-100">
                    <Trophy className="h-3.5 w-3.5 text-amber-300" />
                    Director Completionist Unlocked!
                  </span>
                ) : completionStats.isComplete ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-400/20 px-3 py-1 text-xs font-extrabold text-emerald-100">
                    <Trophy className="h-3.5 w-3.5 text-emerald-300" />
                    100% Filmography Complete!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/12 px-3 py-0.5 text-[11px] font-bold text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Filmography Completion Tracker
                  </span>
                )}

                {completionStats.hasDirectingScope && (
                  <div className="inline-flex rounded-full border border-white/10 bg-[#07090f] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTrackerScope("directing")}
                      className={`rounded-full px-2.5 py-0.5 font-bold transition ${
                        trackerScope === "directing"
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Directed ({completionStats.directingIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrackerScope("all")}
                      className={`rounded-full px-2.5 py-0.5 font-bold transition ${
                        trackerScope === "all"
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      All Credits ({completionStats.allIds.length})
                    </button>
                  </div>
                )}
              </div>

              <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                {account ? (
                  <>
                    You&apos;ve seen{" "}
                    <span className="text-amber-300">
                      {completionStats.watched} / {completionStats.total}
                    </span>{" "}
                    {person.canonicalName}{" "}
                    {completionStats.hasDirectingScope && trackerScope === "directing"
                      ? "directed films"
                      : "films & series"}{" "}
                    <span className="text-emerald-300">({completionStats.pct}%)</span>
                  </>
                ) : (
                  <>
                    Track your {person.canonicalName} completion ({completionStats.total} catalog{" "}
                    {completionStats.total === 1 ? "title" : "titles"})
                  </>
                )}
              </h2>

              {completionStats.isDirectorCompletionist && account ? (
                <p className="text-xs text-amber-200/90">
                  Your golden <strong>Director Completionist</strong> trophy is now live on your{" "}
                  <Link
                    href={`/u/${encodeURIComponent(account.profile.username)}`}
                    className="font-bold underline hover:text-white"
                  >
                    Cinema Passport Trophy Shelf
                  </Link>
                  !
                </p>
              ) : completionStats.hasDirectingScope ? (
                <p className="text-xs text-slate-400">
                  Watch 100% of {person.canonicalName}&apos;s catalog directed films to unlock the{" "}
                  <strong className="text-amber-200">Director Completionist</strong> badge on your
                  Cinema Passport.
                </p>
              ) : null}
            </div>

            {/* Right Action CTA */}
            <div className="flex flex-wrap items-center gap-2">
              {!account ? (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-md transition hover:brightness-105"
                >
                  Sign in to Track Progress
                </Link>
              ) : completionStats.unseenNotWatchlisted > 0 ? (
                <button
                  type="button"
                  disabled={bulkAdding}
                  onClick={() => void handleBulkAddRemaining()}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
                >
                  {bulkAdding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                  Add Remaining ({completionStats.unseenNotWatchlisted}) to Watchlist
                </button>
              ) : completionStats.isComplete && account ? (
                <Link
                  href={`/u/${encodeURIComponent(account.profile.username)}`}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300/50 bg-amber-400/20 px-4 py-2.5 text-xs font-extrabold text-amber-100 transition hover:bg-amber-400/30"
                >
                  <Trophy className="h-3.5 w-3.5 text-amber-300" />
                  View Cinema Passport
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-400/35 bg-emerald-400/12 px-3.5 py-2 text-xs font-bold text-emerald-200">
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  All {completionStats.unseenTotal} unseen titles in Watchlist
                </span>
              )}
            </div>
          </div>

          {/* Animated Completion Progress Bar */}
          {account && (
            <div className="mt-4 space-y-2">
              <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  style={{ width: `${completionStats.pct}%` }}
                  className={`h-full rounded-full transition-all duration-500 ${
                    completionStats.isComplete
                      ? "bg-gradient-to-r from-amber-300 via-yellow-300 to-orange-400"
                      : "bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300"
                  }`}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                    <Check className="h-3.5 w-3.5" />
                    {completionStats.watched} Seen
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-200">
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    {completionStats.watchlisted} Watchlist
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-400">
                    <Eye className="h-3.5 w-3.5" />
                    {completionStats.unseenTotal} Unseen
                  </span>
                </div>

                {completionStats.unseenTotal > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setWatchFilter((cur) => (cur === "UNSEEN" ? "ALL" : "UNSEEN"))
                    }
                    className="font-bold text-amber-300 transition hover:text-amber-200"
                  >
                    {watchFilter === "UNSEEN"
                      ? "Showing unseen only · Show all"
                      : `Highlight ${completionStats.unseenTotal} unseen below →`}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* KNOWN FOR POSTER SHOWCASE */}
      {knownFor.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-lg font-bold text-white">Known For in CineBridge</h2>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {knownFor.map((credit) => {
              const entry = entriesByTitleId[credit.title.id];
              const isSeen = entry?.status === "WATCHED" || entry?.status === "REWATCH";
              const isWl = entry?.status === "WATCH_LATER" || entry?.status === "WATCHING";
              return (
                <Link
                  key={credit.creditId}
                  href={`/titles/${credit.title.id}`}
                  className={`group overflow-hidden rounded-2xl border bg-[#0e121c] transition hover:-translate-y-1 hover:shadow-xl hover:shadow-amber-500/10 ${
                    isSeen
                      ? "border-emerald-400/40 hover:border-emerald-300"
                      : isWl
                        ? "border-amber-400/35 hover:border-amber-300"
                        : "border-white/[0.08] hover:border-amber-400/50"
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-900">
                    {credit.title.posterUrl ? (
                      <img
                        src={optimizePosterUrl(credit.title.posterUrl, "w342") ?? credit.title.posterUrl}
                        alt={credit.title.canonicalTitle}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        {credit.title.type === "SERIES" ? (
                          <Tv className="h-8 w-8" />
                        ) : (
                          <Film className="h-8 w-8" />
                        )}
                      </div>
                    )}
                    {credit.title.releaseYear && (
                      <span className="absolute left-2 top-2 rounded-full bg-[#06070b]/85 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                        {credit.title.releaseYear}
                      </span>
                    )}
                    {account && (
                      <span
                        className={`absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow ${
                          isSeen
                            ? "bg-emerald-500/90 text-slate-950"
                            : isWl
                              ? "bg-amber-400/90 text-slate-950"
                              : "border border-white/20 bg-black/75 text-slate-200"
                        }`}
                      >
                        {isSeen ? (
                          <>
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                            {entry?.rating ? `${entry.rating}★` : "Seen"}
                          </>
                        ) : isWl ? (
                          <>
                            <BookmarkCheck className="h-2.5 w-2.5" />
                            Saved
                          </>
                        ) : (
                          "Unseen"
                        )}
                      </span>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-1 text-xs font-bold text-white group-hover:text-amber-300">
                      {credit.title.canonicalTitle}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                      {credit.characterName ? `as ${credit.characterName}` : credit.roleName}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* INTERACTIVE FILMOGRAPHY EXPLORER */}
      <section className="space-y-4 rounded-3xl border border-white/[0.09] bg-[#0d1018] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-white">
              CineBridge Filmography ({filteredFilmography.length})
            </h2>
            <p className="text-xs text-slate-400">
              All catalog titles featuring {person.canonicalName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Watch Status Filter (when signed in) */}
            {account && (
              <div className="inline-flex rounded-xl border border-white/10 bg-[#07090f] p-0.5 text-xs">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "UNSEEN", label: "Unseen" },
                    { id: "SEEN", label: "Seen" },
                    { id: "WATCHLIST", label: "Watchlist" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setWatchFilter(tab.id)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      watchFilter === tab.id
                        ? "bg-emerald-400 font-semibold text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Department Filter */}
            <div className="inline-flex rounded-xl border border-white/10 bg-[#07090f] p-0.5 text-xs">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "Acting", label: "Acting" },
                  { id: "Directing", label: "Directing" },
                  { id: "CREW", label: "Crew" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDeptFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    deptFilter === tab.id
                      ? "bg-amber-400 text-slate-950 font-semibold"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Type Filter */}
            <select
              aria-label="Filter filmography by type"
              value={mediaFilter}
              onChange={(e) => setMediaFilter(e.target.value as "ALL" | "MOVIE" | "SERIES")}
              className="rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="ALL">Movies &amp; Series</option>
              <option value="MOVIE">Movies only</option>
              <option value="SERIES">Series only</option>
            </select>

            {/* Sort */}
            <select
              aria-label="Sort filmography"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "newest" | "popularity" | "oldest")}
              className="rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="newest">Newest First</option>
              <option value="popularity">Most Popular</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </div>

        {filteredFilmography.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            No credits matched these filters.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredFilmography.map((credit) => {
              const entry = entriesByTitleId[credit.title.id];
              const isSeen = entry?.status === "WATCHED" || entry?.status === "REWATCH";
              const isWl = entry?.status === "WATCH_LATER" || entry?.status === "WATCHING";
              const isBusy = savingTitleId === credit.title.id;

              return (
                <div
                  key={credit.creditId}
                  className={`group flex flex-wrap items-center gap-3 rounded-xl px-2.5 py-3.5 transition sm:flex-nowrap sm:gap-4 ${
                    isSeen
                      ? "bg-emerald-500/[0.04] hover:bg-emerald-500/[0.08]"
                      : "hover:bg-white/[0.03]"
                  }`}
                >
                  <Link
                    href={`/titles/${credit.title.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4"
                  >
                    <span className="w-11 shrink-0 font-mono text-xs font-bold text-amber-300">
                      {credit.title.releaseYear ?? "TBA"}
                    </span>

                    <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-slate-900">
                      {credit.title.posterUrl ? (
                        <img
                          src={optimizePosterUrl(credit.title.posterUrl, "w185") ?? credit.title.posterUrl}
                          alt={credit.title.canonicalTitle}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Film className="h-4 w-4" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-bold text-white transition group-hover:text-amber-300">
                          {credit.title.canonicalTitle}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            credit.title.type === "SERIES"
                              ? "bg-teal-400/15 text-teal-200"
                              : "bg-amber-400/15 text-amber-200"
                          }`}
                        >
                          {credit.title.type === "SERIES" ? "Series" : "Film"}
                        </span>
                        {account && !isSeen && !isWl && (
                          <span className="rounded-full border border-dashed border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            Unseen
                          </span>
                        )}
                        {entry?.rating && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
                            {entry.rating}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {credit.characterName ? (
                          <>
                            as <span className="text-slate-200">{credit.characterName}</span>
                          </>
                        ) : (
                          <span className="text-slate-200">{credit.roleName}</span>
                        )}
                        <span className="text-slate-600"> · </span>
                        <span>{credit.department}</span>
                      </p>
                    </div>
                  </Link>

                  {/* Inline 1-Click Seen / Watchlist Controls */}
                  {account ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => void handleQuickStatus(e, credit.title.id, "WATCHED")}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                          isSeen
                            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                            : "border-white/12 bg-white/[0.04] text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200"
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        {isSeen ? "Seen" : "Mark Seen"}
                      </button>

                      {!isSeen && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => void handleQuickStatus(e, credit.title.id, "WATCH_LATER")}
                          title={isWl ? "Remove from Watchlist" : "Add to Watchlist"}
                          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                            isWl
                              ? "border-amber-400/50 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30"
                              : "border-white/12 bg-white/[0.04] text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
                          }`}
                        >
                          {isWl ? (
                            <BookmarkCheck className="h-3 w-3" />
                          ) : (
                            <Bookmark className="h-3 w-3" />
                          )}
                          <span className="hidden sm:inline">{isWl ? "Saved" : "Watchlist"}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <Link href={`/titles/${credit.title.id}`}>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-300" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* EXTENDED CREDITS FROM TMDB */}
      {extraExternalCredits.length > 0 && (
        <section className="space-y-4 rounded-3xl border border-white/[0.09] bg-[#0d1018] p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-bold text-white">
              More Notable Credits ({extraExternalCredits.length})
            </h2>
            <p className="text-xs text-slate-400">
              Additional career highlights fetched live from TMDB.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {extraExternalCredits.slice(0, 18).map((ext) => {
              const cardContent = (
                <>
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-900">
                    {ext.posterUrl ? (
                      <img
                        src={optimizePosterUrl(ext.posterUrl, "w342") ?? ext.posterUrl}
                        alt={ext.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <User className="h-7 w-7" />
                      </div>
                    )}
                    {ext.releaseYear && (
                      <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-slate-200">
                        {ext.releaseYear}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-1 text-xs font-semibold text-white group-hover:text-amber-300">
                      {ext.title}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                      {ext.characterName ? `as ${ext.characterName}` : ext.roleName}
                    </p>
                  </div>
                </>
              );

              if (ext.localTitleId) {
                return (
                  <Link
                    key={`${ext.mediaType}-${ext.externalId}-${ext.roleName}`}
                    href={`/titles/${ext.localTitleId}`}
                    className="group overflow-hidden rounded-2xl border border-amber-400/25 bg-[#131826] transition hover:-translate-y-0.5 hover:border-amber-400/60"
                  >
                    {cardContent}
                  </Link>
                );
              }

              return (
                <Link
                  key={`${ext.mediaType}-${ext.externalId}-${ext.roleName}`}
                  href={`/?q=${encodeURIComponent(ext.title)}`}
                  className="group overflow-hidden rounded-2xl border border-white/[0.07] bg-[#131826]/80 transition hover:border-white/25"
                >
                  {cardContent}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Latest News & Press About This Actor / Filmmaker */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-rose-300" />
            <h2 className="text-base font-extrabold text-white">
              Latest News &amp; Press — {person.canonicalName}
            </h2>
          </div>
          <Link
            href="/news"
            className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
          >
            Open Full News Hub
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loadingNews ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 rounded-2xl cb-shimmer" />
            ))}
          </div>
        ) : actorNews.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            No breaking headlines found for {person.canonicalName} right now.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {actorNews.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#131826] p-4 transition hover:border-rose-400/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-rose-200">{item.source}</span>
                    <span className="text-slate-500">
                      {new Date(item.publishedAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>
                  <h3 className="mt-1.5 line-clamp-3 text-xs font-bold leading-snug text-white group-hover:text-amber-200">
                    {item.title}
                  </h3>
                </div>
                <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                  Read article
                  <ExternalLink className="h-3 w-3" />
                </span>
              </a>
            ))}
          </div>
        )}
      </section>

      <AttributionBar attributions={person.attributions} />
    </div>
  );
}
