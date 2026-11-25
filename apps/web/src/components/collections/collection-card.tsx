"use client";

import React from "react";
import Link from "next/link";
import {
  Archive,
  Copy,
  Film,
  FolderHeart,
  Globe,
  Link2,
  Lock,
  Pin,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import {
  COLLECTION_TYPE_META,
  describeSmartFilter,
  getThemeMeta,
  type CollectionSummaryDto,
} from "./types";

interface CollectionCardProps {
  collection: CollectionSummaryDto;
  isOwner: boolean;
  busy?: boolean;
  onTogglePin?: (col: CollectionSummaryDto) => void;
  onDuplicate?: (col: CollectionSummaryDto) => void;
  onToggleArchive?: (col: CollectionSummaryDto) => void;
}

export function CollectionCard({
  collection,
  isOwner,
  busy = false,
  onTogglePin,
  onDuplicate,
  onToggleArchive,
}: CollectionCardProps) {
  const theme = getThemeMeta(collection.theme);
  const typeMeta = COLLECTION_TYPE_META[collection.type] ?? COLLECTION_TYPE_META.MANUAL;
  const posters = (collection.previewPosters ?? [])
    .map((u) => optimizePosterUrl(u, "w342"))
    .filter((u): u is string => Boolean(u))
    .slice(0, 4);

  const challengeTarget = collection.challengeConfig?.targetCount ?? 0;
  const challengePct =
    collection.type === "CHALLENGE" && challengeTarget > 0
      ? Math.min(100, Math.round(((collection.itemCount ?? 0) / challengeTarget) * 100))
      : null;

  return (
    <article
      className={`cb-card group relative flex flex-col overflow-hidden rounded-2xl border bg-[#0d111b] transition hover:-translate-y-0.5 hover:border-amber-400/50 ${theme.borderClass}`}
    >
      {/* Top Accent Stripe */}
      <div
        className="h-1 w-full"
        style={{ background: `linear-gradient(90deg, ${theme.accentHex}, rgba(255,255,255,0.12))` }}
      />

      {/* 4-Poster Mosaic Cover */}
      <Link
        href={`/collections/${collection.id}`}
        className="relative block h-40 w-full overflow-hidden bg-[#080b12]"
      >
        {posters.length >= 4 ? (
          <div className="grid h-full w-full grid-cols-4 gap-0.5">
            {posters.map((src, idx) => (
              <img
                key={`${collection.id}-p-${idx}`}
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
            ))}
          </div>
        ) : posters.length > 0 ? (
          <div
            className={`grid h-full w-full gap-0.5 ${
              posters.length === 1
                ? "grid-cols-1"
                : posters.length === 2
                  ? "grid-cols-2"
                  : "grid-cols-3"
            }`}
          >
            {posters.map((src, idx) => (
              <img
                key={`${collection.id}-p-${idx}`}
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
            ))}
          </div>
        ) : (
          <div className={`relative flex h-full w-full items-center justify-center ${theme.glowBg}`}>
            <div className="flex flex-col items-center gap-1.5 text-slate-500">
              {collection.type === "CHALLENGE" ? (
                <Trophy className="h-8 w-8 text-amber-300/60" aria-hidden="true" />
              ) : collection.type === "SMART" ? (
                <Sparkles className="h-8 w-8 text-teal-300/60" aria-hidden="true" />
              ) : (
                <Film className="h-8 w-8 opacity-55" aria-hidden="true" />
              )}
              <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                {typeMeta.shortLabel}
              </span>
            </div>
          </div>
        )}

        {/* Scrim for crisp badge contrast */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d111b] via-[#0d111b]/25 to-transparent"
          aria-hidden="true"
        />

        {/* Top-left Type + Pin badges */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold bg-[#06070b]/85 ${theme.badgeClass}`}
          >
            {typeMeta.shortLabel}
          </span>
          {collection.isPinned && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/45 bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
              <Pin className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              Pinned
            </span>
          )}
          {collection.isArchived && (
            <span className="rounded-full border border-white/20 bg-[#06070b]/85 px-2 py-0.5 text-[10px] font-bold text-slate-300">
              Archived
            </span>
          )}
        </div>

        {/* Top-right Visibility badge */}
        <div className="absolute right-2.5 top-2.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#06070b]/85 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
            {collection.visibility === "PRIVATE" ? (
              <Lock className="h-2.5 w-2.5 text-slate-400" aria-hidden="true" />
            ) : collection.visibility === "PUBLIC" ? (
              <Globe className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
            ) : collection.visibility === "UNLISTED" ? (
              <Link2 className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
            ) : (
              <Users className="h-2.5 w-2.5 text-sky-300" aria-hidden="true" />
            )}
            {collection.visibility}
          </span>
        </div>

        {/* Bottom-right Item count */}
        <div className="absolute bottom-2.5 right-2.5">
          <span className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#06070b]/90 px-2 py-0.5 text-[11px] font-bold text-white">
            <FolderHeart className="h-3 w-3 text-amber-300" aria-hidden="true" />
            {collection.itemCount ?? 0}
          </span>
        </div>
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col p-4">
        <Link
          href={`/collections/${collection.id}`}
          className="line-clamp-1 text-base font-extrabold text-white transition group-hover:text-amber-300"
        >
          {collection.name}
        </Link>

        {collection.description ? (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
            {collection.description}
          </p>
        ) : collection.type === "SMART" ? (
          <p className="mt-1 line-clamp-1 text-xs text-teal-300/90">
            {describeSmartFilter(collection.smartFilter)}
          </p>
        ) : null}

        {/* Challenge Mini-Bar */}
        {challengePct !== null && (
          <div className="mt-3 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-200">
                <Trophy className="h-3 w-3" aria-hidden="true" />
                {collection.challengeConfig?.label ||
                  collection.challengeConfig?.metric.replace(/_/g, " ")}
              </span>
              <span className="font-bold text-white">
                {collection.itemCount ?? 0}/{challengeTarget}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                style={{ width: `${challengePct}%`, backgroundColor: theme.accentHex }}
                className="h-full rounded-full"
              />
            </div>
          </div>
        )}

        {/* Tags */}
        {collection.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {collection.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Owner Quick Actions Footer */}
        {isOwner && (
          <div className="mt-auto flex items-center justify-between gap-1.5 border-t border-white/10 pt-3 mt-4">
            <Link
              href={`/collections/${collection.id}`}
              className="text-xs font-bold text-amber-300 hover:text-amber-200"
            >
              Open shelf →
            </Link>
            <div className="flex items-center gap-1">
              {onTogglePin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onTogglePin(collection)}
                  title={collection.isPinned ? "Unpin collection" : "Pin collection"}
                  aria-label={collection.isPinned ? "Unpin collection" : "Pin collection"}
                  className={`rounded-lg border p-1.5 transition ${
                    collection.isPinned
                      ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                  }`}
                >
                  <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {onDuplicate && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDuplicate(collection)}
                  title="Duplicate collection"
                  aria-label="Duplicate collection"
                  className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 transition hover:border-teal-400/40 hover:text-teal-200"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {onToggleArchive && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onToggleArchive(collection)}
                  title={collection.isArchived ? "Restore from archive" : "Archive collection"}
                  aria-label={collection.isArchived ? "Restore from archive" : "Archive collection"}
                  className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 transition hover:border-amber-400/40 hover:text-amber-200"
                >
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
