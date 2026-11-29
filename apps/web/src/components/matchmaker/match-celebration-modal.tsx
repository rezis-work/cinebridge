"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  Film,
  Loader2,
  Play,
  Sparkles,
  Star,
  Tv,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AvatarDisplay } from "@/components/profile/profile-theme";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { formatRuntime, type MatchmakerMatchDto } from "./types";

interface TrailerDto {
  id: string;
  title: string;
  embedUrl: string;
  channelName: string | null;
  isOfficial: boolean;
}

interface AvailabilityOfferDto {
  id: string;
  offerType: string;
  deepLinkUrl: string;
  service?: {
    name?: string;
    slug?: string;
  };
  provider?: string;
  quality?: string | null;
}

interface MatchCelebrationModalProps {
  match: MatchmakerMatchDto | null;
  onClose: () => void;
}

function formatOfferLabel(offerType: string): string {
  switch (offerType) {
    case "SUBSCRIPTION":
      return "Stream";
    case "FREE":
    case "ADS":
      return "Free";
    case "RENT":
      return "Rent";
    case "BUY":
      return "Buy";
    default:
      return offerType;
  }
}

export function MatchCelebrationModal({ match, onClose }: MatchCelebrationModalProps) {
  const { account, country } = useAuth();
  const [trailers, setTrailers] = useState<TrailerDto[]>([]);
  const [offers, setOffers] = useState<AvailabilityOfferDto[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [playingTrailer, setPlayingTrailer] = useState(false);
  const [savedWatchlist, setSavedWatchlist] = useState(false);
  const [savingWatchlist, setSavingWatchlist] = useState(false);

  const titleId = match?.titleId ?? null;

  useEffect(() => {
    if (!titleId) return;
    let active = true;
    setLoadingExtras(true);
    setPlayingTrailer(false);
    setSavedWatchlist(false);
    setTrailers([]);
    setOffers([]);

    const reg = country && country.length === 2 ? country : "US";

    void Promise.all([
      apiRequest<{ trailers?: TrailerDto[] }>(`/v1/catalog/titles/${titleId}/trailers`).catch(
        () => ({ trailers: [] }),
      ),
      apiRequest<{ offers?: AvailabilityOfferDto[] }>(
        `/v1/catalog/titles/${titleId}/availability?country=${encodeURIComponent(reg)}`,
      ).catch(() => ({ offers: [] })),
    ])
      .then(([trailerRes, availRes]) => {
        if (!active) return;
        setTrailers(trailerRes.trailers ?? []);
        setOffers(availRes.offers ?? []);
      })
      .finally(() => {
        if (active) setLoadingExtras(false);
      });

    return () => {
      active = false;
    };
  }, [titleId, country]);

  useEffect(() => {
    if (!match) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [match, onClose]);

  if (!match) return null;

  const { title, isSuperMatch, likedBy } = match;
  const poster = optimizePosterUrl(title.posterUrl, "w500");
  const backdrop = optimizePosterUrl(title.backdropUrl, "w780");
  const runtimeStr = formatRuntime(title.runtimeMinutes);
  const primaryTrailer = trailers.find((t) => t.isOfficial) ?? trailers[0] ?? null;

  // Deduplicate streaming offers by service name + offerType
  const uniqueOffers: AvailabilityOfferDto[] = [];
  const seenOfferKeys = new Set<string>();
  for (const o of offers) {
    const label = o.service?.name ?? o.provider ?? "Streaming";
    const key = `${label.toLowerCase()}:${o.offerType}`;
    if (seenOfferKeys.has(key)) continue;
    seenOfferKeys.add(key);
    uniqueOffers.push(o);
    if (uniqueOffers.length >= 6) break;
  }

  const handleSaveWatchlist = async () => {
    if (!account || savingWatchlist || savedWatchlist) return;
    setSavingWatchlist(true);
    try {
      await apiRequest(`/v1/me/watch-history/${title.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setSavedWatchlist(true);
    } finally {
      setSavingWatchlist(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="It's a Movie Night Match"
    >
      {/* Dimmed Backdrop */}
      <button
        type="button"
        aria-label="Close match screen"
        onClick={onClose}
        className="fixed inset-0 bg-black/85 backdrop-blur-md"
      />

      {/* Match Card */}
      <div
        className={`relative z-10 max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl border bg-[#0c101a] shadow-2xl ${
          isSuperMatch
            ? "border-amber-400/60 shadow-amber-500/25"
            : "border-emerald-400/50 shadow-emerald-500/20"
        }`}
      >
        {/* Celebratory Hero Banner */}
        <div className="relative overflow-hidden px-5 pb-5 pt-6 text-center sm:px-7">
          {backdrop && (
            <img
              src={backdrop}
              alt=""
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 blur-[2px]"
            />
          )}
          <div
            className={`pointer-events-none absolute inset-0 ${
              isSuperMatch
                ? "bg-gradient-to-b from-amber-500/30 via-[#0c101a]/80 to-[#0c101a]"
                : "bg-gradient-to-b from-emerald-500/25 via-[#0c101a]/80 to-[#0c101a]"
            }`}
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/50 text-slate-300 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="relative">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-black uppercase tracking-widest ${
                isSuperMatch
                  ? "border-amber-300/60 bg-amber-400/25 text-amber-100"
                  : "border-emerald-300/60 bg-emerald-400/25 text-emerald-100"
              }`}
            >
              {isSuperMatch ? (
                <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
              )}
              {isSuperMatch ? "Golden Super Match!" : "It's a Match!"}
            </span>

            {/* Overlapping Avatars */}
            <div className="mt-3 flex items-center justify-center -space-x-2">
              {likedBy.slice(0, 4).map((p) => (
                <div
                  key={p.participantId}
                  title={p.displayName}
                  className="rounded-full ring-2 ring-[#0c101a]"
                >
                  <AvatarDisplay
                    avatarAssetKey={p.avatarKey}
                    displayName={p.displayName}
                    username={p.username ?? p.displayName}
                    size="sm"
                    className="!rounded-full"
                  />
                </div>
              ))}
            </div>

            <p className="mt-2 text-xs font-semibold text-slate-300">
              {likedBy.map((p) => p.displayName).join(" & ")} both want to watch this tonight!
            </p>
          </div>
        </div>

        {/* Matched Movie Details */}
        <div className="space-y-4 px-5 pb-6 sm:px-7">
          {playingTrailer && primaryTrailer ? (
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-black">
              <div className="relative aspect-video w-full">
                <iframe
                  src={primaryTrailer.embedUrl}
                  title={primaryTrailer.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
              <div className="flex items-center justify-between bg-[#080b12] px-3 py-2">
                <span className="truncate text-xs font-semibold text-slate-200">
                  {primaryTrailer.title}
                </span>
                <button
                  type="button"
                  onClick={() => setPlayingTrailer(false)}
                  className="shrink-0 text-xs font-bold text-amber-300 hover:underline"
                >
                  Hide Trailer
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-4 rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]">
                {poster ? (
                  <img
                    src={poster}
                    alt={title.canonicalTitle}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-500">
                    <Film className="h-6 w-6" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold leading-tight text-white sm:text-xl">
                  {title.canonicalTitle}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-bold">
                    {title.type === "SERIES" ? (
                      <Tv className="h-3 w-3 text-amber-300" />
                    ) : (
                      <Film className="h-3 w-3 text-amber-300" />
                    )}
                    {title.type === "SERIES" ? "Series" : "Movie"}
                  </span>
                  {title.releaseYear && <span>{title.releaseYear}</span>}
                  {runtimeStr && (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-200">
                      <Clock className="h-3 w-3" />
                      {runtimeStr}
                    </span>
                  )}
                </div>

                {title.genres.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {title.genres.map((g) => (
                      <span
                        key={g}
                        className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                )}

                {title.overview && (
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-400">
                    {title.overview}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Trailer & Where to Watch Strip */}
          <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#080b12] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Trailer &amp; Where to Watch ({country || "US"})
              </p>
              {primaryTrailer && !playingTrailer && (
                <button
                  type="button"
                  onClick={() => setPlayingTrailer(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-200 ring-1 ring-rose-400/40 transition hover:bg-rose-500/30"
                >
                  <Play className="h-3.5 w-3.5 fill-rose-200" />
                  Play Official Trailer
                </button>
              )}
            </div>

            {loadingExtras ? (
              <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                Checking streaming apps &amp; trailers…
              </div>
            ) : uniqueOffers.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {uniqueOffers.map((offer) => (
                  <a
                    key={offer.id}
                    href={offer.deepLinkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-100 transition hover:border-emerald-300/60 hover:bg-emerald-500/20"
                  >
                    <span>{offer.service?.name ?? offer.provider ?? "Watch"}</span>
                    <span className="rounded bg-black/40 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-200">
                      {formatOfferLabel(offer.offerType)}
                    </span>
                    <ExternalLink className="h-3 w-3 opacity-75" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Open the title page for full availability details or switch regions in the top bar.
              </p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              href={`/titles/${title.id}`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-3 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105"
            >
              Open Title Page
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>

            {account && (
              <button
                type="button"
                disabled={savingWatchlist || savedWatchlist}
                onClick={() => void handleSaveWatchlist()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-xs font-bold text-white transition hover:bg-white/[0.12] disabled:opacity-75"
              >
                {savedWatchlist ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                    In Watchlist
                  </>
                ) : (
                  <>
                    <Bookmark className="h-3.5 w-3.5 text-amber-300" />
                    Save
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-[#141926] px-4 py-3 text-xs font-bold text-slate-200 transition hover:border-white/30 hover:text-white"
            >
              Keep Swiping
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
