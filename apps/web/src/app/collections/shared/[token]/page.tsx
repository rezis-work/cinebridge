"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Film,
  FolderHeart,
  Link2,
  Loader2,
  Star,
  Ticket,
  Trophy,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import {
  COLLECTION_TYPE_META,
  getThemeMeta,
  type CollectionDetailDto,
} from "@/components/collections/types";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";

export default function SharedCollectionPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { account } = useAuth();

  const [data, setData] = useState<CollectionDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [cloning, setCloning] = useState(false);

  useEffect(() => {
    void apiRequest<CollectionDetailDto>(`/v1/collections/shared/${params.token}`)
      .then((res) => setData(res))
      .catch(() => setError("This shared collection link is invalid or has been revoked."));
  }, [params.token]);

  const handleCopy = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleClone = async () => {
    if (!data || !account) return;
    setCloning(true);
    try {
      const copy = await apiRequest<{ id: string }>(`/v1/collections/${data.id}/duplicate`, {
        method: "POST",
      });
      router.push(`/collections/${copy.id}`);
    } catch {
      setCloning(false);
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-rose-500/35 bg-[#0d111b] p-10 text-center">
        <FolderHeart className="mx-auto h-10 w-10 text-rose-300/70" aria-hidden="true" />
        <h1 className="mt-3 text-xl font-extrabold text-white">Share Link Unavailable</h1>
        <p className="mt-2 text-sm text-slate-400">{error}</p>
        <Link
          href="/collections"
          className="mt-5 inline-block rounded-xl bg-amber-400 px-5 py-2 text-xs font-bold text-slate-950"
        >
          Explore Public Collections
        </Link>
      </div>
    );
  }

  if (!data) {
    return <div className="cb-shimmer h-72 rounded-3xl" />;
  }

  const theme = getThemeMeta(data.theme);
  const typeMeta = COLLECTION_TYPE_META[data.type] ?? COLLECTION_TYPE_META.MANUAL;

  return (
    <div className="space-y-6 pb-12">
      {/* Magazine-Style Editorial Header */}
      <header
        className={`relative overflow-hidden rounded-3xl border bg-[#0d111b] p-6 sm:p-8 ${theme.borderClass}`}
      >
        <div className={`pointer-events-none absolute inset-0 ${theme.glowBg}`} aria-hidden="true" />
        <div
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: `linear-gradient(90deg, ${theme.accentHex}, rgba(255,255,255,0.12))`,
          }}
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${theme.badgeClass}`}
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                Shared Shelf · {typeMeta.shortLabel}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                {data.items.length} {data.items.length === 1 ? "title" : "titles"}
              </span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {data.name}
            </h1>
            {data.description && (
              <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                {data.description}
              </p>
            )}

            {data.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {data.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-slate-300"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                  Link Copied!
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  Copy Share Link
                </>
              )}
            </button>

            {account ? (
              <button
                type="button"
                disabled={cloning}
                onClick={() => void handleClone()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
              >
                {cloning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Clone to My Collections
              </button>
            ) : (
              <Link
                href="/signup"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
              >
                Join CineBridge
              </Link>
            )}
          </div>
        </div>

        {data.challengeProgress && (
          <div className="relative mt-5 rounded-2xl border border-white/10 bg-[#080b12] p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-200">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                {data.challengeConfig?.label ||
                  data.challengeProgress.metric.replace(/_/g, " ")}
              </span>
              <span className="font-extrabold text-white">
                {data.challengeProgress.currentCount} / {data.challengeProgress.targetCount} (
                {data.challengeProgress.percentComplete}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                style={{
                  width: `${data.challengeProgress.percentComplete}%`,
                  backgroundColor: theme.accentHex,
                }}
                className="h-full rounded-full"
              />
            </div>
          </div>
        )}
      </header>

      {/* Poster Gallery */}
      {data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center text-sm text-slate-400">
          This collection has no items yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {data.items.map((item, idx) => {
            const poster = optimizePosterUrl(item.title?.posterUrl, "w342");
            const href =
              item.targetType === "CINEMA_VISIT" && item.cinemaVisitId
                ? `/diary/${item.cinemaVisitId}`
                : item.titleId
                  ? `/titles/${item.titleId}`
                  : "#";

            const medalClass =
              idx === 0
                ? "bg-amber-400 text-slate-950"
                : idx === 1
                  ? "bg-slate-200 text-slate-950"
                  : idx === 2
                    ? "bg-amber-700 text-amber-100"
                    : "bg-[#06070b]/85 text-slate-200 border border-white/15";

            return (
              <Link
                key={item.id}
                href={href}
                className="cb-card group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b] transition hover:border-amber-400/45"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#141926]">
                  {poster ? (
                    <img
                      src={poster}
                      alt={item.title?.canonicalTitle ?? "Title poster"}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-600">
                      {item.targetType === "CINEMA_VISIT" ? (
                        <Ticket className="h-8 w-8" aria-hidden="true" />
                      ) : (
                        <Film className="h-8 w-8" aria-hidden="true" />
                      )}
                    </div>
                  )}

                  <span
                    className={`absolute left-2.5 top-2.5 rounded-lg px-2 py-0.5 font-mono text-[11px] font-extrabold shadow ${medalClass}`}
                  >
                    #{idx + 1}
                  </span>

                  {item.ownerRating !== null && (
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-0.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                      {item.ownerRating}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-3">
                  <p className="line-clamp-1 text-sm font-bold text-white group-hover:text-amber-300">
                    {item.title?.canonicalTitle ?? "Cinema Entry"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {item.title?.releaseYear ?? "—"}
                    {item.title?.genres?.[0] ? ` · ${item.title.genres[0].name}` : ""}
                  </p>
                  {item.note && (
                    <p className="mt-2 line-clamp-2 text-[11px] italic text-slate-400">
                      &ldquo;{item.note}&rdquo;
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
