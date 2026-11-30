"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Film,
  FolderPlus,
  Globe,
  Heart,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Star,
  Ticket,
  Tv,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { MySubscriptionsModal } from "@/components/streaming/my-subscriptions-modal";
import { TitleAIFilmStudies } from "@/components/title/title-ai-film-studies";
import {
  TitleReviewsDiscussion,
  type PlatformAggregateDto,
} from "@/components/title/title-reviews-discussion";
import {
  AttributionBar,
  DegradedBanner,
  StarRatingPicker,
} from "@/components/ui";
import {
  apiRequest,
  formatMinorCurrency,
  formatShortDate,
  optimizePosterUrl,
} from "@/lib/api-client";
import type {
  AvailabilityResponseDto,
  TitleDetailDto,
  TrailersResponseDto,
} from "@/lib/types";

interface SeasonDto {
  id: string;
  seasonNumber: number;
  name: string;
  episodes: Array<{
    id: string;
    episodeNumber: number;
    name: string;
    overview: string | null;
    airDate: string | null;
    runtimeMinutes: number | null;
    isSpecial: boolean;
  }>;
}

interface SeriesProgressDto {
  seriesId: string;
  watchedEpisodes: number;
  totalEpisodes: number;
  percentComplete: number;
  completed: boolean;
  watchedEpisodeIds: string[];
}

interface TitlePersonalStateDto {
  titleId: string;
  watchEntry: {
    id: string;
    titleId: string;
    status: "WATCH_LATER" | "WATCHING" | "WATCHED" | "DROPPED" | "REWATCH";
    isFavorite: boolean;
    rewatchCount: number;
    watchedAt: string | null;
    notes: string | null;
    updatedAt: string;
  } | null;
  rating: { score: number } | null;
}

interface UserCollectionOption {
  id: string;
  name: string;
  itemCount?: number;
}

const WATCH_STATUS_OPTIONS = [
  { value: "WATCH_LATER", label: "Watchlist", icon: Bookmark },
  { value: "WATCHING", label: "Watching", icon: Play },
  { value: "WATCHED", label: "Watched", icon: CheckCircle2 },
  { value: "REWATCH", label: "Rewatch", icon: RotateCcw },
  { value: "DROPPED", label: "Dropped", icon: X },
] as const;

function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function personInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default function TitleDetailPage() {
  const params = useParams<{ id: string }>();
  const titleId = params.id;
  const { account, country, selectedStreamingServices } = useAuth();
  const [subsModalOpen, setSubsModalOpen] = useState(false);

  const [detail, setDetail] = useState<TitleDetailDto | null>(null);
  const [availability, setAvailability] = useState<AvailabilityResponseDto | null>(null);
  const [trailers, setTrailers] = useState<TrailersResponseDto | null>(null);
  const [selectedTrailerIdx, setSelectedTrailerIdx] = useState(0);
  const [seasons, setSeasons] = useState<SeasonDto[]>([]);
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number | null>(null);
  const [seriesProgress, setSeriesProgress] = useState<SeriesProgressDto | null>(null);

  // User's persisted personal state for THIS title
  const [watchStatus, setWatchStatus] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [hasMyReview, setHasMyReview] = useState(false);
  const [platformAggregate, setPlatformAggregate] = useState<PlatformAggregateDto | null>(null);

  // Collections quick-add
  const [collections, setCollections] = useState<UserCollectionOption[]>([]);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [addingToColId, setAddingToColId] = useState<string | null>(null);

  // UI state
  const [savingStatus, setSavingStatus] = useState(false);
  const [refreshingAvail, setRefreshingAvail] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const reviewComposerRef = useRef<HTMLTextAreaElement | null>(null);

  const notify = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  const loadTitleData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [det, avail, tr] = await Promise.all([
        apiRequest<TitleDetailDto>(`/v1/catalog/titles/${titleId}`),
        apiRequest<AvailabilityResponseDto>(
          `/v1/catalog/titles/${titleId}/availability?country=${country}`,
        ).catch(() => null),
        apiRequest<TrailersResponseDto>(`/v1/catalog/titles/${titleId}/trailers`).catch(() => null),
      ]);
      setDetail(det);
      if (avail) setAvailability(avail);
      if (tr) {
        setTrailers(tr);
        setSelectedTrailerIdx(0);
      }

      if (det.type === "SERIES") {
        const sRes = await apiRequest<{ seasons: SeasonDto[] }>(
          `/v1/series/${titleId}/seasons`,
        ).catch(() => ({ seasons: [] }));
        setSeasons(sRes.seasons);
        if (sRes.seasons.length > 0) {
          setSelectedSeasonNum((prev) => prev ?? sRes.seasons[0].seasonNumber);
        }
        if (account) {
          const prog = await apiRequest<SeriesProgressDto>(
            `/v1/series/${titleId}/progress`,
          ).catch(() => null);
          if (prog) setSeriesProgress(prog);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load title");
    } finally {
      setLoading(false);
    }
  }, [titleId, country, account]);

  // Pre-hydrate user's saved watch status, favorite, rating & collections for this title
  const loadPersonalState = useCallback(async () => {
    if (!account) {
      setWatchStatus(null);
      setIsFavorite(false);
      setRating(null);
      setCollections([]);
      return;
    }
    try {
      const [stateRes, colRes] = await Promise.all([
        apiRequest<TitlePersonalStateDto>(`/v1/me/watch-history/${titleId}`).catch(() => null),
        apiRequest<{ items: UserCollectionOption[] }>("/v1/collections?limit=30").catch(() => null),
      ]);
      if (stateRes) {
        setWatchStatus(stateRes.watchEntry?.status ?? null);
        setIsFavorite(Boolean(stateRes.watchEntry?.isFavorite));
        setRating(stateRes.rating?.score ?? null);
      }
      if (colRes?.items) {
        setCollections(colRes.items);
      }
    } catch {
      // Non-fatal
    }
  }, [account, titleId]);

  useEffect(() => {
    void loadTitleData();
  }, [loadTitleData]);

  useEffect(() => {
    void loadPersonalState();
  }, [loadPersonalState]);

  const handleSetWatchStatus = async (status: string) => {
    if (!account) return;
    setSavingStatus(true);
    try {
      // Clicking the already-selected status clears it (unless favorite is toggled, then keep clean toggle)
      if (watchStatus === status) {
        await apiRequest(`/v1/me/watch-history/${titleId}`, { method: "DELETE" });
        setWatchStatus(null);
        setIsFavorite(false);
        notify("ok", "Removed from your library");
      } else {
        await apiRequest(`/v1/me/watch-history/${titleId}`, {
          method: "PUT",
          body: JSON.stringify({
            status,
            isFavorite,
            ...(status === "WATCHED" || status === "REWATCH"
              ? { watchedAt: new Date().toISOString() }
              : {}),
          }),
        });
        setWatchStatus(status);
        const label = WATCH_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
        notify("ok", `Marked as ${label}`);
      }
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not update status");
    } finally {
      setSavingStatus(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (!account) return;
    setSavingStatus(true);
    const nextFav = !isFavorite;
    const nextStatus = watchStatus ?? "WATCHED";
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: nextStatus, isFavorite: nextFav }),
      });
      setIsFavorite(nextFav);
      setWatchStatus(nextStatus);
      notify("ok", nextFav ? "Added to Favorites ♥" : "Removed from Favorites");
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not update favorite");
    } finally {
      setSavingStatus(false);
    }
  };

  const handleRate = useCallback(
    async (score: number) => {
      if (!account) return;
      try {
        await apiRequest(`/v1/me/ratings/${titleId}`, {
          method: "PUT",
          body: JSON.stringify({ score }),
        });
        setRating(score);
        notify("ok", `Rated ${score} / 5★`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : "Could not save rating");
      }
    },
    [account, titleId, notify],
  );

  const handleClearRating = async () => {
    if (!account) return;
    try {
      await apiRequest(`/v1/me/ratings/${titleId}`, { method: "DELETE" });
      setRating(null);
      notify("ok", "Rating cleared");
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not clear rating");
    }
  };

  const handleAddToCollection = async (collectionId: string, colName: string) => {
    setAddingToColId(collectionId);
    try {
      await apiRequest(`/v1/collections/${collectionId}/items`, {
        method: "POST",
        body: JSON.stringify({ targetType: "TITLE", titleId }),
      });
      setCollectionsOpen(false);
      notify("ok", `Added to "${colName}"`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Already in collection or failed");
    } finally {
      setAddingToColId(null);
    }
  };

  const handleRefreshAvailability = async () => {
    setRefreshingAvail(true);
    try {
      const avail = await apiRequest<AvailabilityResponseDto>(
        `/v1/catalog/titles/${titleId}/availability?country=${country}&refresh=true`,
      );
      setAvailability(avail);
      notify("ok", `Refreshed ${country} availability`);
    } catch {
      notify("err", "Could not refresh availability right now");
    } finally {
      setRefreshingAvail(false);
    }
  };

  const handleToggleEpisode = async (episodeId: string, currentlyWatched: boolean) => {
    if (!account) return;
    const prog = await apiRequest<SeriesProgressDto>(
      `/v1/series/${titleId}/episodes/${episodeId}/check-in`,
      { method: currentlyWatched ? "DELETE" : "POST" },
    );
    setSeriesProgress(prog);
  };

  const jumpToReviews = () => {
    const el = document.getElementById("reviews-and-discussion");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => {
      reviewComposerRef.current?.focus();
    }, 350);
  };

  const directors = useMemo(
    () =>
      (detail?.credits ?? []).filter(
        (c) => c.roleName.toLowerCase() === "director" || c.department.toLowerCase() === "directing",
      ),
    [detail],
  );

  const castMembers = useMemo(
    () =>
      (detail?.credits ?? []).filter(
        (c) => c.department.toLowerCase() === "acting" || Boolean(c.characterName),
      ),
    [detail],
  );

  const crewMembers = useMemo(
    () =>
      (detail?.credits ?? []).filter(
        (c) => c.department.toLowerCase() !== "acting" && !c.characterName,
      ),
    [detail],
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-[420px] w-full rounded-3xl cb-shimmer" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-72 rounded-3xl cb-shimmer" />
          <div className="h-72 rounded-3xl cb-shimmer" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-rose-500/35 bg-rose-950/30 p-8 text-center">
        <p className="text-lg font-bold text-rose-100">{error ?? "Title not found"}</p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
      </div>
    );
  }

  const allDegraded = [
    ...(availability?.degradedSources ?? []),
    ...(trailers?.degradedSources ?? []),
  ];
  const allAttributions = [
    ...new Set([
      ...detail.attributions,
      ...(availability?.attributions ?? []),
      ...(trailers?.attributions ?? []),
    ]),
  ];
  const activeTrailer = trailers?.trailers[selectedTrailerIdx] ?? trailers?.trailers[0] ?? null;
  const activeSeason =
    seasons.find((s) => s.seasonNumber === selectedSeasonNum) ?? seasons[0] ?? null;
  const heroArt = detail.backdropUrl ?? detail.posterUrl;
  const formattedRuntime = formatRuntime(detail.runtimeMinutes);

  return (
    <div className="space-y-8 pb-12">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium shadow-2xl ${
            toast.kind === "ok"
              ? "border-emerald-400/40 bg-[#0d1c19] text-emerald-100"
              : "border-rose-400/40 bg-[#230e15] text-rose-100"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast.text}
        </div>
      )}

      {/* Breadcrumb */}
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
      </div>

      {/* FULL-BLEED CINEMATIC HERO */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0b0e17] shadow-2xl shadow-black/60">
        {/* Ambient Cinema Backdrop */}
        <div className="absolute inset-0">
          {heroArt ? (
            <img
              src={optimizePosterUrl(heroArt, "w780") ?? heroArt}
              alt=""
              aria-hidden="true"
              decoding="async"
              className="h-full w-full object-cover object-center opacity-35"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-amber-500/15 via-slate-900 to-[#06070b]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#06070b] via-[#06070b]/90 to-[#06070b]/60" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0e17] via-transparent to-[#06070b]/50" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_15%,rgba(245,184,65,0.16),transparent_48%)]" />
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-7 p-6 sm:p-8 lg:grid-cols-[260px_1fr] lg:p-10">
          {/* Floating 2:3 Poster */}
          <div className="mx-auto w-52 shrink-0 sm:w-60 lg:mx-0 lg:w-full">
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl shadow-black/80 ring-1 ring-amber-400/20">
              {detail.posterUrl ? (
                <img
                  src={optimizePosterUrl(detail.posterUrl, "w500") ?? detail.posterUrl}
                  alt={`${detail.canonicalTitle} poster`}
                  decoding="async"
                  className="aspect-[2/3] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[2/3] flex-col items-center justify-center gap-2 text-slate-600">
                  {detail.type === "SERIES" ? (
                    <Tv className="h-12 w-12" />
                  ) : (
                    <Film className="h-12 w-12" />
                  )}
                  <span className="text-xs">No Poster</span>
                </div>
              )}
            </div>

            {/* Saved Status Pill directly under poster when user has logged this title */}
            {account && (watchStatus || rating !== null || hasMyReview) && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-400/25 bg-[#15120b] px-3 py-2 text-[11px]">
                {watchStatus && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                    <Check className="h-3 w-3" />
                    {WATCH_STATUS_OPTIONS.find((o) => o.value === watchStatus)?.label ?? watchStatus}
                  </span>
                )}
                {rating !== null && (
                  <span className="inline-flex items-center gap-0.5 font-bold text-amber-300">
                    <Star className="h-3 w-3 fill-current" />
                    {rating}/5
                  </span>
                )}
                {hasMyReview && (
                  <span className="font-medium text-sky-300">· Reviewed</span>
                )}
              </div>
            )}
          </div>

          {/* Right Info + Personal Interactive Bar */}
          <div className="flex flex-col space-y-5">
            {/* Metadata Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${
                  detail.type === "SERIES"
                    ? "border-teal-400/40 bg-teal-500/15 text-teal-200"
                    : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                }`}
              >
                {detail.type === "SERIES" ? (
                  <Tv className="h-3.5 w-3.5" />
                ) : (
                  <Film className="h-3.5 w-3.5" />
                )}
                {detail.type === "SERIES" ? "TV Series" : "Feature Film"}
              </span>

              {detail.releaseYear && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-xs font-medium text-slate-200">
                  <Calendar className="h-3 w-3 text-slate-400" />
                  {detail.releaseYear}
                </span>
              )}

              {formattedRuntime && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-xs font-medium text-slate-200">
                  <Clock className="h-3 w-3 text-slate-400" />
                  {formattedRuntime}
                </span>
              )}

              {detail.originalLanguage && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-xs uppercase text-slate-300">
                  <Globe className="h-3 w-3 text-slate-400" />
                  {detail.originalLanguage}
                </span>
              )}

              {detail.networkName && (
                <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-xs text-slate-200">
                  {detail.networkName}
                </span>
              )}

              {detail.releases
                .filter((r) => r.certification)
                .slice(0, 2)
                .map((r) => (
                  <span
                    key={`${r.countryCode}-${r.releaseType}`}
                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                  >
                    {r.countryCode}: {r.certification}
                  </span>
                ))}

              {/* Community Aggregate Score Pill */}
              {platformAggregate && platformAggregate.ratingCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-200">
                  <Star className="h-3.5 w-3.5 fill-current text-amber-300" />
                  {platformAggregate.averageScore !== null
                    ? platformAggregate.averageScore.toFixed(1)
                    : "—"}
                  <span className="font-normal text-amber-200/80">
                    ({platformAggregate.ratingCount})
                  </span>
                </span>
              )}
            </div>

            {/* Title & Director */}
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.08]">
                {detail.canonicalTitle}
              </h1>
              {detail.originalTitle && detail.originalTitle !== detail.canonicalTitle && (
                <p className="mt-1 text-sm text-slate-400">
                  Original title: <span className="text-slate-300">{detail.originalTitle}</span>
                </p>
              )}
              {directors.length > 0 && (
                <p className="mt-1.5 text-xs text-slate-400">
                  Directed by{" "}
                  <span className="font-semibold text-amber-200">
                    {directors.slice(0, 3).map((d, idx) => (
                      <React.Fragment key={d.id}>
                        {idx > 0 ? ", " : ""}
                        <Link
                          href={`/people/${d.person.id}`}
                          className="underline decoration-amber-400/40 underline-offset-2 transition hover:text-amber-100 hover:decoration-amber-300"
                        >
                          {d.person.canonicalName}
                        </Link>
                      </React.Fragment>
                    ))}
                  </span>
                </p>
              )}
            </div>

            {/* Synopsis */}
            {detail.overview && (
              <p className="max-w-3xl text-sm leading-relaxed text-slate-200/90 sm:text-[15px]">
                {detail.overview}
              </p>
            )}

            {/* Clickable Genres */}
            {detail.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {detail.genres.map((g) => (
                  <Link
                    key={g.id}
                    href={`/?genres=${encodeURIComponent(g.slug)}`}
                    className="rounded-lg border border-white/10 bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:bg-amber-400/15 hover:text-amber-200"
                  >
                    {g.name}
                  </Link>
                ))}
              </div>
            )}

            {/* YOUR PERSONAL ACTION DOCK */}
            <div className="space-y-4 rounded-2xl border border-white/[0.09] bg-[#07090f]/90 p-4 sm:p-5">
              {account ? (
                <>
                  {/* Row 1: Watch Status Pills (Pre-selected to your saved value!) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Your Watch Status
                      </span>
                      {watchStatus && (
                        <span className="text-[11px] text-emerald-300">
                          Saved · click active pill to clear
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {WATCH_STATUS_OPTIONS.map(({ value, label, icon: Icon }) => {
                        const selected = watchStatus === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            disabled={savingStatus}
                            aria-pressed={selected}
                            onClick={() => void handleSetWatchStatus(value)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                              selected
                                ? "border-amber-300 bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-md shadow-amber-500/25"
                                : "border-white/10 bg-[#121726] text-slate-200 hover:border-amber-400/40 hover:text-white"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            {label}
                            {selected && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                          </button>
                        );
                      })}

                      {/* Favorite Toggle */}
                      <button
                        type="button"
                        disabled={savingStatus}
                        onClick={() => void handleToggleFavorite()}
                        aria-pressed={isFavorite}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                          isFavorite
                            ? "border-rose-400/60 bg-rose-500/20 text-rose-200 shadow-sm shadow-rose-500/20"
                            : "border-white/10 bg-[#121726] text-slate-200 hover:border-rose-400/45 hover:text-rose-200"
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${isFavorite ? "fill-current" : ""}`} />
                        {isFavorite ? "Favorited" : "Favorite"}
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Your Star Rating (Pre-selected to your saved score!) */}
                  <div className="space-y-2 border-t border-white/[0.06] pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Your Rating{" "}
                        {rating !== null && (
                          <strong className="ml-1 text-amber-300">({rating} / 5★)</strong>
                        )}
                      </span>
                      {rating !== null && (
                        <button
                          type="button"
                          onClick={() => void handleClearRating()}
                          className="text-[11px] text-slate-400 hover:text-rose-300"
                        >
                          Clear rating
                        </button>
                      )}
                    </div>
                    <StarRatingPicker value={rating} onChange={(s) => void handleRate(s)} />
                  </div>

                  {/* Row 3: Quick Actions (Review, Collection, Diary) */}
                  <div className="flex flex-wrap items-center gap-2.5 border-t border-white/[0.06] pt-3.5">
                    <button
                      type="button"
                      onClick={jumpToReviews}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                        hasMyReview
                          ? "border border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                          : "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-md shadow-amber-500/20 hover:brightness-105"
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      {hasMyReview ? "✓ Your Review · Edit" : "Write a Review / Comment"}
                    </button>

                    {/* Add to Collection Popover */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setCollectionsOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-slate-100 transition hover:border-amber-400/45 hover:text-amber-200"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        Add to Collection
                      </button>

                      {collectionsOpen && (
                        <div className="absolute left-0 top-full z-30 mt-2 w-60 rounded-2xl border border-white/15 bg-[#0e121c] p-2 shadow-2xl shadow-black/80">
                          {collections.length === 0 ? (
                            <div className="p-2 text-xs text-slate-400">
                              No collections yet.{" "}
                              <Link href="/collections" className="text-amber-300 underline">
                                Create one →
                              </Link>
                            </div>
                          ) : (
                            <div className="max-h-52 space-y-1 overflow-y-auto">
                              {collections.map((col) => (
                                <button
                                  key={col.id}
                                  type="button"
                                  disabled={addingToColId === col.id}
                                  onClick={() => void handleAddToCollection(col.id, col.name)}
                                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-amber-400/15 hover:text-amber-200"
                                >
                                  <span className="truncate font-medium">{col.name}</span>
                                  <span className="text-[10px] text-slate-500">
                                    {col.itemCount ?? 0}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <Link
                      href={`/diary/new?titleId=${detail.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-slate-100 transition hover:border-amber-400/45 hover:text-amber-200"
                    >
                      <Ticket className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      Log Cinema Visit
                    </Link>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-300">
                    Sign in to mark watched, rate, write a review, add to collections, or log a
                    cinema visit.
                  </p>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/login"
                      className="rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950"
                    >
                      Sign in
                    </Link>
                    <button
                      type="button"
                      onClick={jumpToReviews}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/45"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Read Reviews
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <DegradedBanner sources={allDegraded} />

      {/* WHERE TO WATCH + OFFICIAL TRAILERS */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Where to Watch */}
        <section
          aria-labelledby="where-to-watch-heading"
          className="rounded-3xl border border-white/[0.09] bg-[#0d1018] p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="where-to-watch-heading" className="text-lg font-bold text-white">
                Where to Watch ({country})
              </h2>
              {availability?.lastCheckedAt && (
                <p className="text-[11px] text-slate-400">
                  Live JustWatch / TMDB data · Checked {formatShortDate(availability.lastCheckedAt)}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSubsModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20"
              >
                <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                My Apps{selectedStreamingServices.length > 0 ? ` (${selectedStreamingServices.length})` : ""}
              </button>
              <button
                type="button"
                disabled={refreshingAvail}
                onClick={() => void handleRefreshAvailability()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${refreshingAvail ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>

          {availability && availability.offers.length > 0 ? (
            (() => {
              const selectedSet = new Set(selectedStreamingServices.map((s) => s.toLowerCase()));
              const enriched = availability.offers.map((o) => ({
                ...o,
                isMyApp:
                  (o.offerType === "SUBSCRIPTION" || o.offerType === "FREE") &&
                  (o.matchesUserSubscription ||
                    selectedSet.has(o.service.providerKey.toLowerCase()) ||
                    selectedSet.has(o.service.name.toLowerCase())),
              }));
              const streamOffers = enriched
                .filter((o) => o.offerType === "SUBSCRIPTION" || o.offerType === "FREE")
                .sort((a, b) => (a.isMyApp === b.isMyApp ? 0 : a.isMyApp ? -1 : 1));
              const rentOffers = enriched.filter((o) => o.offerType === "RENT");
              const buyOffers = enriched.filter((o) => o.offerType === "BUY");

              const groups = [
                { id: "stream", label: "Stream (Included / Free)", items: streamOffers },
                { id: "rent", label: "Rent", items: rentOffers },
                { id: "buy", label: "Buy", items: buyOffers },
              ].filter((g) => g.items.length > 0);

              return (
                <div className="mt-4 space-y-4">
                  {groups.map((group) => (
                    <div key={group.id}>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {group.label}
                      </p>
                      <ul className="space-y-2">
                        {group.items.map((offer) => (
                          <li
                            key={offer.id}
                            className={`flex items-center justify-between gap-3 rounded-2xl border p-3 transition ${
                              offer.isMyApp
                                ? "border-emerald-400/50 bg-emerald-500/[0.1]"
                                : "border-white/[0.08] bg-[#131826]"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              {offer.service.logoUrl ? (
                                <img
                                  src={offer.service.logoUrl}
                                  alt={offer.service.name}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-9 w-9 shrink-0 rounded-xl border border-white/10 object-cover"
                                />
                              ) : (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-xs font-bold text-slate-300">
                                  {offer.service.name.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-bold text-white">
                                    {offer.service.name}
                                  </span>
                                  {offer.isMyApp && (
                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200">
                                      <Check className="h-2.5 w-2.5" />
                                      Your App
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  {offer.quality ?? "HD"}
                                  {offer.priceMinor !== null
                                    ? ` · ${formatMinorCurrency(offer.priceMinor, offer.currencyCode)}`
                                    : offer.offerType === "SUBSCRIPTION"
                                      ? " · Subscription"
                                      : offer.offerType === "FREE"
                                        ? " · Free to Stream"
                                        : ` · ${offer.offerType}`}
                                </p>
                              </div>
                            </div>
                            <a
                              href={offer.deepLinkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                                offer.isMyApp
                                  ? "bg-emerald-400 text-slate-950 hover:bg-emerald-300"
                                  : "border border-white/15 bg-white/[0.05] text-slate-100 hover:border-amber-400/60 hover:bg-amber-400/15 hover:text-amber-200"
                              }`}
                            >
                              Watch
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })()
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center">
              <p className="text-sm text-slate-300">
                No licensed streaming offers currently listed for <strong>{country}</strong>.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Switch region in the top bar (e.g. US, GB, DE) or click Refresh to query TMDB Watch Providers.
              </p>
            </div>
          )}

          <MySubscriptionsModal
            open={subsModalOpen}
            onClose={() => setSubsModalOpen(false)}
          />
        </section>

        {/* Official Trailers */}
        <section
          aria-labelledby="trailers-heading"
          className="rounded-3xl border border-white/[0.09] bg-[#0d1018] p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Play className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 id="trailers-heading" className="text-lg font-bold text-white">
                Official Trailers
              </h2>
            </div>
            {trailers && trailers.trailers.length > 1 && (
              <div className="flex items-center gap-1">
                {trailers.trailers.slice(0, 4).map((tr, idx) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setSelectedTrailerIdx(idx)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                      idx === selectedTrailerIdx
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/[0.06] text-slate-300 hover:text-white"
                    }`}
                  >
                    #{idx + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeTrailer ? (
            <div className="mt-4 space-y-2.5">
              <div className="aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black shadow-lg">
                <iframe
                  key={activeTrailer.id}
                  src={activeTrailer.embedUrl}
                  title={activeTrailer.title}
                  className="h-full w-full"
                  allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="truncate font-medium text-slate-300">{activeTrailer.title}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {activeTrailer.channelName && (
                    <span className="rounded bg-white/[0.06] px-2 py-0.5 text-[11px]">
                      {activeTrailer.channelName}
                    </span>
                  )}
                  {activeTrailer.captionsAvailable && (
                    <span className="rounded bg-white/[0.06] px-2 py-0.5 text-[11px]">CC</span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex aspect-video items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center text-sm text-slate-400">
              No official embeddable trailers available right now.
            </div>
          )}
        </section>
      </div>

      {/* AI ENDING EXPLAINED & PERSONALIZED FILM STUDIES COMPANION */}
      <TitleAIFilmStudies
        titleId={detail.id}
        titleName={detail.canonicalTitle}
        isSignedIn={Boolean(account)}
      />

      {/* REVIEWS & COMMUNITY DISCUSSION HUB */}
      <TitleReviewsDiscussion
        titleId={detail.id}
        titleName={detail.canonicalTitle}
        currentUserId={account?.user.id ?? null}
        userRating={rating}
        onRate={handleRate}
        onAggregateLoaded={setPlatformAggregate}
        onMyReviewStateChange={setHasMyReview}
        onNotify={notify}
        composerRef={reviewComposerRef}
      />

      {/* TV SERIES SEASONS & EPISODE PROGRESS */}
      {detail.type === "SERIES" && seasons.length > 0 && (
        <section
          aria-labelledby="seasons-heading"
          className="space-y-4 rounded-3xl border border-white/[0.09] bg-[#0d1018] p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Tv className="h-5 w-5 text-teal-400" aria-hidden="true" />
              <h2 id="seasons-heading" className="text-lg font-bold text-white">
                Seasons &amp; Episode Tracker
              </h2>
            </div>
            {seriesProgress && (
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-teal-200">
                  {seriesProgress.watchedEpisodes} / {seriesProgress.totalEpisodes} watched (
                  {seriesProgress.percentComplete}%)
                </span>
                <div className="h-2 w-28 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-teal-400 to-emerald-400"
                    style={{ width: `${seriesProgress.percentComplete}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Season Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {seasons.map((s) => {
              const active = activeSeason?.seasonNumber === s.seasonNumber;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSeasonNum(s.seasonNumber)}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-teal-400 bg-teal-400/20 text-teal-200"
                      : "border-white/10 bg-[#131826] text-slate-300 hover:text-white"
                  }`}
                >
                  {s.name} ({s.episodes.length})
                </button>
              );
            })}
          </div>

          {activeSeason && (
            <ul className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121726]/80 px-4">
              {activeSeason.episodes.map((ep) => {
                const watched = seriesProgress?.watchedEpisodeIds.includes(ep.id) ?? false;
                return (
                  <li key={ep.id} className="flex items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        <span className="mr-2 font-mono text-xs text-amber-300">
                          E{String(ep.episodeNumber).padStart(2, "0")}
                        </span>
                        {ep.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {formatShortDate(ep.airDate)}
                        {ep.runtimeMinutes ? ` • ${ep.runtimeMinutes} min` : ""}
                      </p>
                    </div>
                    {account && (
                      <button
                        type="button"
                        onClick={() => void handleToggleEpisode(ep.id, watched)}
                        aria-pressed={watched}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          watched
                            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                            : "border-white/10 bg-[#0a0d15] text-slate-300 hover:border-amber-400/40 hover:text-amber-200"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {watched ? "Watched" : "Check in"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* CAST & CREW PORTRAIT CARDS */}
      {detail.credits.length > 0 && (
        <section
          aria-labelledby="credits-heading"
          className="space-y-4 rounded-3xl border border-white/[0.09] bg-[#0d1018] p-6"
        >
          <h2 id="credits-heading" className="text-lg font-bold text-white">
            Cast &amp; Key Crew
          </h2>

          {castMembers.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {castMembers.slice(0, 12).map((c) => (
                <Link
                  key={c.id}
                  href={`/people/${c.person.id}`}
                  className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131826] transition hover:-translate-y-0.5 hover:border-amber-400/50 hover:shadow-lg hover:shadow-amber-500/10"
                >
                  <div className="aspect-[4/5] w-full overflow-hidden bg-slate-900">
                    {c.person.profileImageUrl ? (
                      <img
                        src={optimizePosterUrl(c.person.profileImageUrl, "w185") ?? c.person.profileImageUrl}
                        alt={c.person.canonicalName}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-lg font-bold text-slate-500">
                        {personInitials(c.person.canonicalName)}
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-1 text-xs font-bold text-white transition group-hover:text-amber-300">
                      {c.person.canonicalName}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                      {c.characterName ? c.characterName : c.roleName}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {crewMembers.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {crewMembers.slice(0, 8).map((c) => (
                <Link
                  key={c.id}
                  href={`/people/${c.person.id}`}
                  className="rounded-xl border border-white/[0.08] bg-[#131826] px-3 py-2 text-xs transition hover:border-amber-400/50 hover:bg-amber-400/10"
                >
                  <span className="font-semibold text-white">{c.person.canonicalName}</span>
                  <span className="ml-1.5 text-amber-300/90">· {c.roleName}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* RELATED TITLES */}
      {detail.relatedTitles.length > 0 && (
        <section
          aria-labelledby="related-heading"
          className="space-y-4 rounded-3xl border border-white/[0.09] bg-[#0d1018] p-6"
        >
          <h2 id="related-heading" className="text-lg font-bold text-white">
            More Like This
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {detail.relatedTitles.slice(0, 5).map((rel) => (
              <Link
                key={rel.id}
                href={`/titles/${rel.id}`}
                className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131826] transition hover:-translate-y-0.5 hover:border-amber-400/45"
              >
                <div className="aspect-[2/3] w-full bg-slate-900">
                  {rel.posterUrl ? (
                    <img
                      src={optimizePosterUrl(rel.posterUrl, "w342") ?? rel.posterUrl}
                      alt={rel.canonicalTitle}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-600">
                      <Film className="h-8 w-8" />
                    </div>
                  )}
                </div>
                <div className="p-3">
                  <p className="line-clamp-1 text-xs font-bold text-white group-hover:text-amber-300">
                    {rel.canonicalTitle}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {rel.releaseYear ?? "—"} · {rel.type === "SERIES" ? "Series" : "Film"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <AttributionBar attributions={allAttributions} />
    </div>
  );
}
