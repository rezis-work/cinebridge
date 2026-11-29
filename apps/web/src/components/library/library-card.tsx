"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  Film,
  FolderPlus,
  Heart,
  NotebookPen,
  Repeat2,
  Star,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { WatchProviderBadges } from "@/components/streaming/watch-badges";
import { formatShortDate, optimizePosterUrl } from "@/lib/api-client";
import type { TitleWatchBadgesDto } from "@/lib/streaming-services";
import {
  formatDuration,
  getEntryRuntime,
  HALF_STAR_SCORES,
  STATUS_META,
  WATCH_STATUS_ORDER,
  type CollectionSummaryDto,
  type WatchEntryDto,
  type WatchStatus,
} from "./types";

interface LibraryCardProps {
  entry: WatchEntryDto;
  viewMode: "grid" | "list";
  collections: CollectionSummaryDto[];
  busy: boolean;
  watchBadges?: TitleWatchBadgesDto | null;
  onUpdateEntry: (
    entry: WatchEntryDto,
    patch: {
      status?: WatchStatus;
      isFavorite?: boolean;
      rewatchCount?: number;
      notes?: string | null;
    },
  ) => Promise<void>;
  onRate: (entry: WatchEntryDto, score: number | null) => Promise<void>;
  onDelete: (entry: WatchEntryDto) => Promise<void>;
  onAddToCollection: (entry: WatchEntryDto, collectionId: string) => Promise<void>;
}

export function LibraryCard({
  entry,
  viewMode,
  collections,
  busy,
  watchBadges,
  onUpdateEntry,
  onRate,
  onDelete,
  onAddToCollection,
}: LibraryCardProps) {
  const [openPanel, setOpenPanel] = useState<"none" | "rating" | "note" | "collection">("none");
  const [noteDraft, setNoteDraft] = useState(entry.notes ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addedCollectionIds, setAddedCollectionIds] = useState<Set<string>>(new Set());

  const titleName = entry.title?.canonicalTitle ?? "Canonical Title";
  const poster = optimizePosterUrl(entry.title?.posterUrl, "w342");
  const runtime = getEntryRuntime(entry);
  const statusMeta = STATUS_META[entry.status] ?? STATUS_META.WATCH_LATER;
  const isSeries = entry.title?.type === "SERIES";

  const togglePanel = (panel: "rating" | "note" | "collection") => {
    setConfirmDelete(false);
    if (panel === "note") setNoteDraft(entry.notes ?? "");
    setOpenPanel((cur) => (cur === panel ? "none" : panel));
  };

  const handleSaveNote = async () => {
    const cleaned = noteDraft.trim();
    await onUpdateEntry(entry, { notes: cleaned || null });
    setOpenPanel("none");
  };

  const handleCollectionPick = async (collectionId: string) => {
    await onAddToCollection(entry, collectionId);
    setAddedCollectionIds((prev) => new Set(prev).add(collectionId));
  };

  const inlinePanels = (
    <>
      {/* Inline Half-Star Rating Picker */}
      {openPanel === "rating" && (
        <div className="mt-2.5 rounded-xl border border-amber-400/25 bg-[#080b12] p-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span>Quick Rate (0.5★ – 5.0★)</span>
            <button
              type="button"
              onClick={() => setOpenPanel("none")}
              className="text-slate-400 hover:text-white"
              aria-label="Close rating picker"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1">
            {HALF_STAR_SCORES.map((score) => {
              const active = entry.rating === score;
              return (
                <button
                  key={score}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onRate(entry, score);
                    setOpenPanel("none");
                  }}
                  className={`rounded-lg border py-1 text-[11px] font-bold transition ${
                    active
                      ? "border-amber-400 bg-amber-400 text-slate-950"
                      : "border-white/10 bg-[#141926] text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                  }`}
                >
                  {score}★
                </button>
              );
            })}
          </div>
          {entry.rating !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await onRate(entry, null);
                setOpenPanel("none");
              }}
              className="mt-2 w-full rounded-lg border border-white/10 py-1 text-[11px] font-medium text-slate-400 transition hover:border-rose-400/40 hover:text-rose-300"
            >
              Clear rating
            </button>
          )}
        </div>
      )}

      {/* Inline Personal Note Editor */}
      {openPanel === "note" && (
        <div className="mt-2.5 rounded-xl border border-white/15 bg-[#080b12] p-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span>Personal Note</span>
            <button
              type="button"
              onClick={() => setOpenPanel("none")}
              className="text-slate-400 hover:text-white"
              aria-label="Close note editor"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            rows={2}
            maxLength={4000}
            placeholder="Who recommended it, favorite scene, mood…"
            className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#111623] p-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60"
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setOpenPanel("none")}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveNote()}
              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Inline Add-to-Collection Picker */}
      {openPanel === "collection" && (
        <div className="mt-2.5 rounded-xl border border-teal-400/25 bg-[#080b12] p-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span>Add to Collection</span>
            <button
              type="button"
              onClick={() => setOpenPanel("none")}
              className="text-slate-400 hover:text-white"
              aria-label="Close collection picker"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {collections.length === 0 ? (
            <div className="mt-2 text-[11px] text-slate-400">
              No collections yet.{" "}
              <Link href="/collections" className="font-semibold text-amber-300 hover:underline">
                Create one
              </Link>
            </div>
          ) : (
            <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
              {collections.map((col) => {
                const added = addedCollectionIds.has(col.id);
                return (
                  <button
                    key={col.id}
                    type="button"
                    disabled={busy || added}
                    onClick={() => void handleCollectionPick(col.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      added
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-[#141926] text-slate-200 hover:border-teal-400/40 hover:text-white"
                    }`}
                  >
                    <span className="truncate font-medium">{col.name}</span>
                    {added ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                        {col.itemCount ?? 0}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );

  // ========================
  // EDITORIAL LIST VIEW
  // ========================
  if (viewMode === "list") {
    return (
      <article className="cb-card rounded-2xl border border-white/10 bg-[#0d111b] p-3.5 transition hover:border-white/20 sm:p-4">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start">
          {/* Poster */}
          <Link
            href={`/titles/${entry.titleId}`}
            className="group relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]"
          >
            {poster ? (
              <img
                src={poster}
                alt={titleName}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-600">
                {isSeries ? (
                  <Tv className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <Film className="h-6 w-6" aria-hidden="true" />
                )}
              </div>
            )}
          </Link>

          {/* Info & Quick Controls */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <Link
                  href={`/titles/${entry.titleId}`}
                  className="block truncate text-base font-bold text-white transition hover:text-amber-300"
                >
                  {titleName}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                    {statusMeta.label}
                  </span>
                  {entry.title?.releaseYear && <span>{entry.title.releaseYear}</span>}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                    {formatDuration(runtime.minutes)}
                    {runtime.isEstimated ? " est." : ""}
                  </span>
                  {entry.rewatchCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/25 bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                      <Repeat2 className="h-3 w-3" aria-hidden="true" />
                      {entry.rewatchCount}× rewatched
                    </span>
                  )}
                  {entry.watchedAt && (
                    <span className="text-[11px] text-slate-500">
                      Logged {formatShortDate(entry.watchedAt)}
                    </span>
                  )}
                </div>
                {watchBadges && (watchBadges.stream.length > 0 || watchBadges.rent.length > 0 || watchBadges.buy.length > 0) && (
                  <div className="mt-2">
                    <WatchProviderBadges badges={watchBadges} maxStream={4} />
                  </div>
                )}
              </div>

              {/* Right-side compact controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label={`Status for ${titleName}`}
                  disabled={busy}
                  value={entry.status}
                  onChange={(e) =>
                    void onUpdateEntry(entry, { status: e.target.value as WatchStatus })
                  }
                  className="rounded-lg border border-white/10 bg-[#141926] px-2 py-1.5 text-xs font-semibold text-slate-100 hover:border-white/25"
                >
                  {WATCH_STATUS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => togglePanel("rating")}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                    entry.rating !== null
                      ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${entry.rating !== null ? "fill-current" : ""}`}
                    aria-hidden="true"
                  />
                  {entry.rating !== null ? entry.rating : "Rate"}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateEntry(entry, { isFavorite: !entry.isFavorite })}
                  aria-label={entry.isFavorite ? "Remove from favorites" : "Mark as favorite"}
                  className={`rounded-lg border p-1.5 transition ${
                    entry.isFavorite
                      ? "border-rose-400/40 bg-rose-500/15 text-rose-300"
                      : "border-white/10 bg-[#141926] text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                  }`}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${entry.isFavorite ? "fill-current" : ""}`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onUpdateEntry(entry, { rewatchCount: entry.rewatchCount + 1 })
                  }
                  title="Log +1 rewatch"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141926] px-2 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-violet-400/45 hover:text-violet-200"
                >
                  <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                  +1
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => togglePanel("note")}
                  title="Edit personal note"
                  className={`rounded-lg border p-1.5 transition ${
                    entry.notes || openPanel === "note"
                      ? "border-amber-400/35 bg-amber-500/10 text-amber-200"
                      : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                  }`}
                >
                  <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => togglePanel("collection")}
                  title="Add to collection"
                  className={`rounded-lg border p-1.5 transition ${
                    openPanel === "collection"
                      ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                      : "border-white/10 bg-[#141926] text-slate-400 hover:border-teal-400/40 hover:text-teal-200"
                  }`}
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                {confirmDelete ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onDelete(entry)}
                    className="rounded-lg border border-rose-500/50 bg-rose-500/20 px-2 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30"
                  >
                    Confirm
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                    title="Remove from library"
                    className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {(entry.title?.genres?.length ?? 0) > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {entry.title!.genres.slice(0, 4).map((g) => (
                  <span
                    key={g.slug}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-300"
                  >
                    {g.name}
                  </span>
                ))}
              </div>
            )}

            {watchBadges && (watchBadges.stream.length > 0 || watchBadges.rent.length > 0 || watchBadges.buy.length > 0) && (
          <div className="mt-2">
            <WatchProviderBadges badges={watchBadges} compact maxStream={2} />
          </div>
        )}

        {entry.notes && openPanel !== "note" && (
              <p className="mt-2 line-clamp-2 text-xs italic text-slate-400">
                &ldquo;{entry.notes}&rdquo;
              </p>
            )}

            {inlinePanels}
          </div>
        </div>
      </article>
    );
  }

  // ========================
  // POSTER GRID CARD VIEW
  // ========================
  return (
    <article className="cb-card group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b] transition hover:border-amber-400/35">
      {/* 2:3 Poster */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#141926]">
        <Link href={`/titles/${entry.titleId}`} className="block h-full w-full">
          {poster ? (
            <img
              src={poster}
              alt={titleName}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-600">
              {isSeries ? (
                <Tv className="h-9 w-9" aria-hidden="true" />
              ) : (
                <Film className="h-9 w-9" aria-hidden="true" />
              )}
              <span className="px-3 text-center text-xs font-medium text-slate-400">
                {titleName}
              </span>
            </div>
          )}
        </Link>

        {/* Bottom gradient legibility scrim */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#06070b] via-[#06070b]/60 to-transparent"
          aria-hidden="true"
        />

        {/* Top-left Status Badge */}
        <div className="absolute left-2.5 top-2.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-sm ${statusMeta.badgeClass} bg-[#06070b]/85`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
            {statusMeta.shortLabel}
          </span>
        </div>

        {/* Top-right Favorite Toggle */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onUpdateEntry(entry, { isFavorite: !entry.isFavorite })}
          aria-label={entry.isFavorite ? "Remove from favorites" : "Mark as favorite"}
          className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border transition ${
            entry.isFavorite
              ? "border-rose-400/60 bg-rose-500/85 text-white"
              : "border-white/15 bg-[#06070b]/80 text-slate-200 hover:border-rose-400/60 hover:text-rose-300"
          }`}
        >
          <Heart
            className={`h-4 w-4 ${entry.isFavorite ? "fill-current" : ""}`}
            aria-hidden="true"
          />
        </button>

        {/* Bottom Overlay Chips: Runtime, Rating, Rewatch */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-1.5 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 rounded-md bg-[#06070b]/85 px-2 py-0.5 text-slate-200">
            <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
            {formatDuration(runtime.minutes)}
          </span>
          <div className="flex items-center gap-1">
            {entry.rewatchCount > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-violet-500/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                <Repeat2 className="h-2.5 w-2.5" aria-hidden="true" />
                {entry.rewatchCount}
              </span>
            )}
            {entry.rating !== null && (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                {entry.rating}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Card Body & Inline Quick Controls */}
      <div className="flex flex-1 flex-col p-3">
        <Link
          href={`/titles/${entry.titleId}`}
          className="line-clamp-1 text-sm font-bold text-white transition hover:text-amber-300"
          title={titleName}
        >
          {titleName}
        </Link>

        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
          <span>{entry.title?.releaseYear ?? "—"}</span>
          <span>·</span>
          <span>{isSeries ? "Series" : "Movie"}</span>
          {entry.title?.genres?.[0] && (
            <>
              <span>·</span>
              <span className="truncate text-slate-300">{entry.title.genres[0].name}</span>
            </>
          )}
        </div>

        {watchBadges && (watchBadges.stream.length > 0 || watchBadges.rent.length > 0 || watchBadges.buy.length > 0) && (
          <div className="mt-2">
            <WatchProviderBadges badges={watchBadges} compact maxStream={2} />
          </div>
        )}

        {entry.notes && openPanel !== "note" && (
          <p className="mt-1.5 line-clamp-2 text-[11px] italic text-slate-400">
            &ldquo;{entry.notes}&rdquo;
          </p>
        )}

        {/* Inline Status Select */}
        <div className="mt-auto pt-3">
          <select
            aria-label={`Change status for ${titleName}`}
            disabled={busy}
            value={entry.status}
            onChange={(e) =>
              void onUpdateEntry(entry, { status: e.target.value as WatchStatus })
            }
            className="w-full rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:border-white/25"
          >
            {WATCH_STATUS_ORDER.map((st) => (
              <option key={st} value={st}>
                {STATUS_META[st].label}
              </option>
            ))}
          </select>

          {/* Compact Action Strip */}
          <div className="mt-2 flex items-center justify-between gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => togglePanel("rating")}
              title="Rate title"
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-bold transition ${
                entry.rating !== null || openPanel === "rating"
                  ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                  : "border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
              }`}
            >
              <Star
                className={`h-3 w-3 ${entry.rating !== null ? "fill-current" : ""}`}
                aria-hidden="true"
              />
              {entry.rating !== null ? entry.rating : "Rate"}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onUpdateEntry(entry, { rewatchCount: entry.rewatchCount + 1 })
              }
              title="Log +1 rewatch"
              className="inline-flex items-center justify-center gap-0.5 rounded-lg border border-white/10 bg-[#141926] px-2 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-violet-400/45 hover:text-violet-200"
            >
              <Repeat2 className="h-3 w-3" aria-hidden="true" />
              +1
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => togglePanel("note")}
              title="Personal note"
              className={`rounded-lg border p-1.5 transition ${
                entry.notes || openPanel === "note"
                  ? "border-amber-400/35 bg-amber-500/10 text-amber-200"
                  : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
              }`}
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => togglePanel("collection")}
              title="Add to collection"
              className={`rounded-lg border p-1.5 transition ${
                openPanel === "collection"
                  ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                  : "border-white/10 bg-[#141926] text-slate-400 hover:border-teal-400/40 hover:text-teal-200"
              }`}
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {confirmDelete ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDelete(entry)}
                className="rounded-lg border border-rose-500/50 bg-rose-500/20 px-2 py-1.5 text-[10px] font-bold text-rose-200"
              >
                Del?
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                title="Remove from library"
                className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {inlinePanels}
        </div>
      </div>
    </article>
  );
}
