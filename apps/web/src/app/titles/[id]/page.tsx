"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  Play,
  Ticket,
  Tv,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import {
  AttributionBar,
  Badge,
  DegradedBanner,
  StarRatingPicker,
} from "@/components/ui";
import {
  apiRequest,
  formatMinorCurrency,
  formatShortDate,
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

export default function TitleDetailPage() {
  const params = useParams<{ id: string }>();
  const titleId = params.id;
  const { account, country } = useAuth();

  const [detail, setDetail] = useState<TitleDetailDto | null>(null);
  const [availability, setAvailability] = useState<AvailabilityResponseDto | null>(null);
  const [trailers, setTrailers] = useState<TrailersResponseDto | null>(null);
  const [seasons, setSeasons] = useState<SeasonDto[]>([]);
  const [seriesProgress, setSeriesProgress] = useState<SeriesProgressDto | null>(null);

  const [watchStatus, setWatchStatus] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTitleData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [det, avail, tr] = await Promise.all([
        apiRequest<TitleDetailDto>(`/v1/catalog/titles/${titleId}`),
        apiRequest<AvailabilityResponseDto>(
          `/v1/catalog/titles/${titleId}/availability?country=${country}`,
        ),
        apiRequest<TrailersResponseDto>(`/v1/catalog/titles/${titleId}/trailers`),
      ]);
      setDetail(det);
      setAvailability(avail);
      setTrailers(tr);

      if (det.type === "SERIES") {
        const sRes = await apiRequest<{ seasons: SeasonDto[] }>(`/v1/series/${titleId}/seasons`);
        setSeasons(sRes.seasons);
        if (account) {
          const prog = await apiRequest<SeriesProgressDto>(`/v1/series/${titleId}/progress`);
          setSeriesProgress(prog);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load title");
    } finally {
      setLoading(false);
    }
  }, [titleId, country, account]);

  useEffect(() => {
    void loadTitleData();
  }, [loadTitleData]);

  const handleSetWatchStatus = async (status: string) => {
    if (!account) return;
    setFeedback(null);
    await apiRequest(`/v1/me/watch-history/${titleId}`, {
      method: "PUT",
      body: JSON.stringify({ status, isFavorite }),
    });
    setWatchStatus(status);
    setFeedback(`Saved as ${status.replace("_", " ").toLowerCase()}`);
  };

  const handleToggleFavorite = async () => {
    if (!account) return;
    const nextFav = !isFavorite;
    await apiRequest(`/v1/me/watch-history/${titleId}`, {
      method: "PUT",
      body: JSON.stringify({ status: watchStatus ?? "WATCHED", isFavorite: nextFav }),
    });
    setIsFavorite(nextFav);
    setWatchStatus((prev) => prev ?? "WATCHED");
    setFeedback(nextFav ? "Added to favorites" : "Removed from favorites");
  };

  const handleRate = async (score: number) => {
    if (!account) return;
    await apiRequest(`/v1/me/ratings/${titleId}`, {
      method: "PUT",
      body: JSON.stringify({ score }),
    });
    setRating(score);
    setFeedback(`Rated ${score}/5`);
  };

  const handleToggleEpisode = async (episodeId: string, currentlyWatched: boolean) => {
    if (!account) return;
    const prog = await apiRequest<SeriesProgressDto>(
      `/v1/series/${titleId}/episodes/${episodeId}/check-in`,
      { method: currentlyWatched ? "DELETE" : "POST" },
    );
    setSeriesProgress(prog);
  };

  if (loading) {
    return <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />;
  }

  if (error || !detail) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-rose-200">
        {error ?? "Title not found"}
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

  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111521]">
        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-[240px_1fr] sm:p-8">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            {detail.posterUrl ? (
              <img
                src={detail.posterUrl}
                alt={`${detail.canonicalTitle} poster`}
                className="aspect-[2/3] w-full object-cover"
              />
            ) : (
              <div className="flex aspect-[2/3] items-center justify-center text-slate-600">
                No Poster
              </div>
            )}
          </div>

          <div className="flex flex-col space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={detail.type === "SERIES" ? "emerald" : "gold"}>
                {detail.type === "SERIES" ? "TV Series" : "Movie"}
              </Badge>
              {detail.releaseYear && <Badge>{detail.releaseYear}</Badge>}
              {detail.runtimeMinutes && (
                <Badge>
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {detail.runtimeMinutes} min
                </Badge>
              )}
              {detail.releases
                .filter((r) => r.certification)
                .slice(0, 3)
                .map((r) => (
                  <Badge key={`${r.countryCode}-${r.releaseType}`} variant="slate">
                    {r.countryCode}: {r.certification}
                  </Badge>
                ))}
            </div>

            <h1 className="text-3xl font-bold text-white sm:text-4xl">{detail.canonicalTitle}</h1>
            {detail.overview && (
              <p className="max-w-3xl text-sm leading-relaxed text-slate-300">{detail.overview}</p>
            )}

            <div className="flex flex-wrap gap-1.5">
              {detail.genres.map((g) => (
                <span
                  key={g.id}
                  className="rounded-md border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                >
                  {g.name}
                </span>
              ))}
            </div>

            <div className="space-y-3 border-t border-slate-800 pt-4">
              {account ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {(["WATCH_LATER", "WATCHING", "WATCHED", "REWATCH"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleSetWatchStatus(st)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          watchStatus === st
                            ? "border-amber-400 bg-amber-500 text-slate-950"
                            : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
                        }`}
                      >
                        {st.replace("_", " ")}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite()}
                      aria-pressed={isFavorite}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        isFavorite
                          ? "border-rose-400 bg-rose-500/20 text-rose-200"
                          : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${isFavorite ? "fill-current" : ""}`} />
                      Favorite
                    </button>

                    <Link
                      href={`/diary/new?titleId=${detail.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                    >
                      <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                      Log Cinema Visit
                    </Link>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-400">Your rating</span>
                    <StarRatingPicker value={rating} onChange={(s) => void handleRate(s)} />
                  </div>

                  {feedback && (
                    <p role="status" className="text-xs font-medium text-emerald-400">
                      {feedback}
                    </p>
                  )}
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
                  <Link
                    href="/login"
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
                  >
                    Sign in to rate, track, or log a cinema visit
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <DegradedBanner sources={allDegraded} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Where to Watch */}
        <section
          aria-labelledby="where-to-watch-heading"
          className="rounded-2xl border border-slate-800 bg-[#111521] p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="where-to-watch-heading" className="text-lg font-semibold text-white">
              Where to Watch ({country})
            </h2>
            {availability?.lastCheckedAt && (
              <span className="text-xs text-slate-400">
                Checked {formatShortDate(availability.lastCheckedAt)}
              </span>
            )}
          </div>

          {availability && availability.offers.length > 0 ? (
            <ul className="mt-4 space-y-2.5">
              {availability.offers.map((offer) => (
                <li
                  key={offer.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                    offer.matchesUserSubscription
                      ? "border-emerald-500/50 bg-emerald-950/25"
                      : "border-slate-800 bg-slate-900/70"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{offer.service.name}</span>
                      <Badge variant={offer.offerType === "SUBSCRIPTION" ? "emerald" : "slate"}>
                        {offer.offerType}
                      </Badge>
                      {offer.matchesUserSubscription && (
                        <Badge variant="gold">Your Subscription</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {offer.quality ?? "Standard"}
                      {offer.priceMinor !== null
                        ? ` • ${formatMinorCurrency(offer.priceMinor, offer.currencyCode)}`
                        : " • Included"}
                    </p>
                  </div>
                  <a
                    href={offer.deepLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300"
                  >
                    Watch legally
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-slate-400">
              No licensed streaming offers currently listed for {country}.
            </p>
          )}
        </section>

        {/* Official Trailers */}
        <section
          aria-labelledby="trailers-heading"
          className="rounded-2xl border border-slate-800 bg-[#111521] p-6"
        >
          <div className="flex items-center gap-2">
            <Play className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 id="trailers-heading" className="text-lg font-semibold text-white">
              Official Trailers
            </h2>
          </div>

          {trailers && trailers.trailers.length > 0 ? (
            <div className="mt-4 space-y-4">
              {trailers.trailers.slice(0, 1).map((t) => (
                <div key={t.id} className="space-y-2">
                  <div className="aspect-video overflow-hidden rounded-xl border border-slate-800 bg-black">
                    <iframe
                      src={t.embedUrl}
                      title={t.title}
                      className="h-full w-full"
                      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>{t.title}</span>
                    {t.captionsAvailable && <Badge variant="slate">CC Available</Badge>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-400">
              No official embeddable trailers available right now.
            </p>
          )}
        </section>
      </div>

      {/* TV Series Seasons & Episode Progress */}
      {detail.type === "SERIES" && seasons.length > 0 && (
        <section
          aria-labelledby="seasons-heading"
          className="rounded-2xl border border-slate-800 bg-[#111521] p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Tv className="h-5 w-5 text-emerald-400" aria-hidden="true" />
              <h2 id="seasons-heading" className="text-lg font-semibold text-white">
                Seasons &amp; Episode Progress
              </h2>
            </div>
            {seriesProgress && (
              <Badge variant={seriesProgress.completed ? "emerald" : "gold"}>
                {seriesProgress.watchedEpisodes} / {seriesProgress.totalEpisodes} watched (
                {seriesProgress.percentComplete}%)
              </Badge>
            )}
          </div>

          <div className="mt-4 space-y-4">
            {seasons.map((season) => (
              <div key={season.id} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h3 className="text-sm font-semibold text-white">{season.name}</h3>
                <ul className="mt-3 divide-y divide-slate-800">
                  {season.episodes.map((ep) => {
                    const watched = seriesProgress?.watchedEpisodeIds.includes(ep.id) ?? false;
                    return (
                      <li key={ep.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div>
                          <p className="text-sm font-medium text-slate-100">
                            E{ep.episodeNumber}. {ep.name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {formatShortDate(ep.airDate)}
                            {ep.runtimeMinutes ? ` • ${ep.runtimeMinutes} min` : ""}
                          </p>
                        </div>
                        {account && (
                          <button
                            type="button"
                            onClick={() => void handleToggleEpisode(ep.id, watched)}
                            aria-pressed={watched}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              watched
                                ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                                : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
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
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cast & Crew */}
      {detail.credits.length > 0 && (
        <section
          aria-labelledby="credits-heading"
          className="rounded-2xl border border-slate-800 bg-[#111521] p-6"
        >
          <h2 id="credits-heading" className="text-lg font-semibold text-white">
            Cast &amp; Crew
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {detail.credits.slice(0, 12).map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-3"
              >
                <p className="text-sm font-semibold text-white">{c.person.canonicalName}</p>
                <p className="text-xs text-slate-400">
                  {c.characterName ? `as ${c.characterName}` : c.roleName}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <AttributionBar attributions={allAttributions} />
    </div>
  );
}
