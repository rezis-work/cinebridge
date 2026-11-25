"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  FolderHeart,
  Loader2,
  Palette,
  Sparkles,
  Tag,
  Trophy,
  X,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  COLLECTION_THEMES,
  COLLECTION_TYPE_META,
  describeSmartFilter,
  type ChallengeConfig,
  type CollectionSortMode,
  type CollectionSummaryDto,
  type CollectionType,
  type CollectionVisibility,
  type SmartCollectionFilter,
} from "./types";

interface CollectionBuilderModalProps {
  open: boolean;
  mode: "create" | "edit";
  initial?: CollectionSummaryDto | null;
  onClose: () => void;
  onSaved: (collection: CollectionSummaryDto) => Promise<void> | void;
}

const COLLECTION_TYPES: CollectionType[] = [
  "MANUAL",
  "CINEMA_MEMORIES",
  "SHARED",
  "SMART",
  "CHALLENGE",
  "PRIVATE_ARCHIVE",
];

const TARGET_PRESETS = [10, 25, 30, 50, 100] as const;

export function CollectionBuilderModal({
  open,
  mode,
  initial,
  onClose,
  onSaved,
}: CollectionBuilderModalProps) {
  const [genres, setGenres] = useState<Array<{ slug: string; name: string }>>([]);

  // Core fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<CollectionType>("MANUAL");
  const [visibility, setVisibility] = useState<CollectionVisibility>("PRIVATE");
  const [theme, setTheme] = useState("cinema-gold");
  const [sortMode, setSortMode] = useState<CollectionSortMode>("MANUAL");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");

  // Smart filter fields
  const [smartStatus, setSmartStatus] = useState<NonNullable<SmartCollectionFilter["status"]> | "">(
    "WATCHED",
  );
  const [smartMinRating, setSmartMinRating] = useState<number | "">(4);
  const [smartTitleType, setSmartTitleType] = useState<"" | "MOVIE" | "SERIES">("");
  const [smartGenre, setSmartGenre] = useState("");
  const [smartYear, setSmartYear] = useState("");
  const [smartFavoriteOnly, setSmartFavoriteOnly] = useState(false);

  // Challenge config fields
  const [challengeMetric, setChallengeMetric] =
    useState<ChallengeConfig["metric"]>("DISTINCT_COUNTRIES");
  const [challengeTarget, setChallengeTarget] = useState(30);
  const [challengeLabel, setChallengeLabel] = useState("Watch 30 films from 30 countries");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch catalog genres once
  useEffect(() => {
    if (!open) return;
    void apiRequest<{ genres: Array<{ slug: string; name: string }> }>("/v1/catalog/facets")
      .then((res) => setGenres(res.genres ?? []))
      .catch(() => undefined);
  }, [open]);

  // Hydrate fields whenever modal opens
  useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === "edit" && initial) {
      setName(initial.name);
      setDescription(initial.description ?? "");
      setType(initial.type);
      setVisibility(initial.visibility);
      setTheme(initial.theme || "cinema-gold");
      setSortMode(initial.sortMode || "MANUAL");
      setTags(initial.tags ?? []);
      setTagDraft("");

      const sf = initial.smartFilter;
      setSmartStatus(sf?.status ?? "");
      setSmartMinRating(sf?.minRating ?? "");
      setSmartTitleType(sf?.titleType ?? "");
      setSmartGenre(sf?.genre ?? "");
      setSmartYear(sf?.watchedYear ? String(sf.watchedYear) : "");
      setSmartFavoriteOnly(Boolean(sf?.favoriteOnly));

      const cc = initial.challengeConfig;
      setChallengeMetric(cc?.metric ?? "DISTINCT_COUNTRIES");
      setChallengeTarget(cc?.targetCount ?? 30);
      setChallengeLabel(cc?.label ?? "");
    } else {
      setName("");
      setDescription("");
      setType("MANUAL");
      setVisibility("PRIVATE");
      setTheme("cinema-gold");
      setSortMode("MANUAL");
      setTags([]);
      setTagDraft("");
      setSmartStatus("WATCHED");
      setSmartMinRating(4);
      setSmartTitleType("");
      setSmartGenre("");
      setSmartYear("");
      setSmartFavoriteOnly(false);
      setChallengeMetric("DISTINCT_COUNTRIES");
      setChallengeTarget(30);
      setChallengeLabel("Watch 30 films from 30 countries");
    }
  }, [open, mode, initial]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const addTag = () => {
    const cleaned = tagDraft
      .trim()
      .toLowerCase()
      .replace(/^#/, "")
      .replace(/[^a-z0-9-]/g, "");
    if (!cleaned || tags.includes(cleaned) || tags.length >= 12) {
      setTagDraft("");
      return;
    }
    setTags((prev) => [...prev, cleaned]);
    setTagDraft("");
  };

  const buildSmartFilter = (): SmartCollectionFilter => {
    const sf: SmartCollectionFilter = {};
    if (smartStatus) sf.status = smartStatus;
    if (smartMinRating !== "") sf.minRating = Number(smartMinRating);
    if (smartTitleType) sf.titleType = smartTitleType;
    if (smartGenre) sf.genre = smartGenre;
    if (smartYear.trim()) {
      const y = Number.parseInt(smartYear.trim(), 10);
      if (y >= 1900 && y <= 2100) sf.watchedYear = y;
    }
    if (smartFavoriteOnly) sf.favoriteOnly = true;
    return sf;
  };

  const buildChallengeConfig = (): ChallengeConfig => ({
    metric: challengeMetric,
    targetCount: Math.max(1, Math.min(1000, Math.trunc(challengeTarget) || 10)),
    ...(challengeLabel.trim() ? { label: challengeLabel.trim() } : {}),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Collection name is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim() || null,
        visibility,
        theme,
        tags,
        sortMode,
      };

      if (mode === "create") {
        payload.type = type;
      }

      if (type === "SMART") {
        payload.smartFilter = buildSmartFilter();
      } else if (mode === "edit") {
        payload.smartFilter = null;
      }

      if (type === "CHALLENGE") {
        payload.challengeConfig = buildChallengeConfig();
      } else if (mode === "edit") {
        payload.challengeConfig = null;
      }

      const saved =
        mode === "edit" && initial
          ? await apiRequest<CollectionSummaryDto>(`/v1/collections/${initial.id}`, {
              method: "PATCH",
              body: JSON.stringify(payload),
            })
          : await apiRequest<CollectionSummaryDto>("/v1/collections", {
              method: "POST",
              body: JSON.stringify(payload),
            });

      await onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save collection.");
    } finally {
      setSubmitting(false);
    }
  };

  const liveSmartSummary = describeSmartFilter(buildSmartFilter());

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="collection-builder-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0d111b] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4 sm:px-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <FolderHeart className="h-3.5 w-3.5" aria-hidden="true" />
              {mode === "edit" ? "Collection Settings" : "Collections Studio"}
            </div>
            <h2 id="collection-builder-title" className="mt-0.5 text-lg font-extrabold text-white">
              {mode === "edit" ? `Edit "${initial?.name}"` : "Create a New Collection"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close builder"
            className="rounded-xl border border-white/10 bg-[#141926] p-1.5 text-slate-400 hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Collection Type Selector (Create Mode Only) */}
          {mode === "create" && (
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                Collection Type
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {COLLECTION_TYPES.map((ct) => {
                  const meta = COLLECTION_TYPE_META[ct];
                  const active = type === ct;
                  return (
                    <button
                      key={ct}
                      type="button"
                      onClick={() => {
                        setType(ct);
                        if (ct === "PRIVATE_ARCHIVE") setVisibility("PRIVATE");
                        if (ct === "SHARED" && visibility === "PRIVATE") setVisibility("FRIENDS");
                      }}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-amber-400 bg-amber-500/15 text-amber-100"
                          : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25"
                      }`}
                    >
                      <div className="text-xs font-extrabold text-white">{meta.label}</div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-400">
                        {meta.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Name & Description */}
          <div className="space-y-3">
            <div>
              <label htmlFor="cb-col-name" className="block text-xs font-semibold text-slate-200">
                Collection Title <span className="text-amber-300">*</span>
              </label>
              <input
                id="cb-col-name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  type === "CHALLENGE"
                    ? "Around the World in 30 Films"
                    : type === "SMART"
                      ? "My 4.5★+ Masterpieces"
                      : "Rainy Night Neo-Noir"
                }
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
              />
            </div>

            <div>
              <label htmlFor="cb-col-desc" className="block text-xs font-semibold text-slate-200">
                Description / Curatorial Note
              </label>
              <textarea
                id="cb-col-desc"
                rows={2}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What brings these films together?"
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] p-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
              />
            </div>
          </div>

          {/* ============================================================
              SMART COLLECTION LIVE RULE BUILDER
          ============================================================ */}
          {type === "SMART" && (
            <div className="space-y-3 rounded-2xl border border-teal-400/30 bg-[#080b12] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Smart Auto-Update Rules
                </span>
                <span className="rounded-full border border-teal-400/30 bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold text-teal-200">
                  {liveSmartSummary}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Watch Status
                  </label>
                  <select
                    value={smartStatus}
                    onChange={(e) =>
                      setSmartStatus(e.target.value as NonNullable<SmartCollectionFilter["status"]> | "")
                    }
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="">Any status</option>
                    <option value="WATCHED">Watched</option>
                    <option value="WATCH_LATER">Watchlist</option>
                    <option value="WATCHING">Watching</option>
                    <option value="REWATCH">Rewatch</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Minimum Rating
                  </label>
                  <select
                    value={smartMinRating}
                    onChange={(e) =>
                      setSmartMinRating(e.target.value ? Number(e.target.value) : "")
                    }
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="">Any rating</option>
                    <option value="3.5">3.5★ &amp; up</option>
                    <option value="4">4.0★ &amp; up</option>
                    <option value="4.5">4.5★ &amp; up</option>
                    <option value="5">5.0★ only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Media Type
                  </label>
                  <select
                    value={smartTitleType}
                    onChange={(e) => setSmartTitleType(e.target.value as "" | "MOVIE" | "SERIES")}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="">Movies &amp; Series</option>
                    <option value="MOVIE">Movies Only</option>
                    <option value="SERIES">Series Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">Genre</label>
                  <select
                    value={smartGenre}
                    onChange={(e) => setSmartGenre(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="">Any genre</option>
                    {genres.map((g) => (
                      <option key={g.slug} value={g.slug}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Watched Year
                  </label>
                  <input
                    type="number"
                    min={1950}
                    max={2100}
                    value={smartYear}
                    onChange={(e) => setSmartYear(e.target.value)}
                    placeholder="e.g. 2026"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs text-white placeholder:text-slate-500"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-white/10 bg-[#111623] px-3 py-2 text-xs font-semibold text-rose-200">
                  <input
                    type="checkbox"
                    checked={smartFavoriteOnly}
                    onChange={(e) => setSmartFavoriteOnly(e.target.checked)}
                    className="accent-amber-400"
                  />
                  Favorites Only ♥
                </label>
              </div>
            </div>
          )}

          {/* ============================================================
              CHALLENGE GOAL BUILDER
          ============================================================ */}
          {type === "CHALLENGE" && (
            <div className="space-y-3 rounded-2xl border border-amber-400/30 bg-[#080b12] p-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                Challenge Goal Configuration
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Goal Metric
                  </label>
                  <select
                    value={challengeMetric}
                    onChange={(e) => {
                      const next = e.target.value as ChallengeConfig["metric"];
                      setChallengeMetric(next);
                      if (next === "TOTAL_TITLES") {
                        setChallengeLabel(`Watch ${challengeTarget} films`);
                      } else if (next === "DISTINCT_COUNTRIES") {
                        setChallengeLabel(`Watch films from ${challengeTarget} countries`);
                      } else {
                        setChallengeLabel(`Explore ${challengeTarget} distinct genres`);
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="TOTAL_TITLES">Total Films / Series</option>
                    <option value="DISTINCT_COUNTRIES">Distinct Countries</option>
                    <option value="DISTINCT_GENRES">Distinct Genres</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Target Number
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={challengeTarget}
                      onChange={(e) => setChallengeTarget(Number(e.target.value) || 1)}
                      className="w-20 rounded-lg border border-white/15 bg-[#111623] px-2.5 py-2 text-xs font-bold text-white"
                    />
                    <div className="flex flex-wrap gap-1">
                      {TARGET_PRESETS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setChallengeTarget(n)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-bold ${
                            challengeTarget === n
                              ? "border-amber-400 bg-amber-400 text-slate-950"
                              : "border-white/10 bg-[#141926] text-slate-300"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300">
                  Challenge Banner Label
                </label>
                <input
                  value={challengeLabel}
                  onChange={(e) => setChallengeLabel(e.target.value)}
                  placeholder="Watch 30 films from 30 countries"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#111623] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
          )}

          {/* Color Theme Swatches */}
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Palette className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Shelf Color Theme
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {COLLECTION_THEMES.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold transition ${
                      active
                        ? `${t.badgeClass} ring-1 ring-white/25`
                        : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25"
                    }`}
                  >
                    <span className={`h-3 w-3 shrink-0 rounded-full ${t.swatchClass}`} />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Visibility + Sort Mode */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-200">Visibility</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as CollectionVisibility)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs font-semibold text-white"
              >
                <option value="PRIVATE">Private (Only me)</option>
                <option value="UNLISTED">Unlisted (Shareable link)</option>
                <option value="FRIENDS">Friends &amp; Collaborators</option>
                <option value="PUBLIC">Public Discovery</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-200">Default Sort</label>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as CollectionSortMode)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs font-semibold text-white"
              >
                <option value="MANUAL">Manual Rank Order</option>
                <option value="ADDED_AT_DESC">Recently Added</option>
                <option value="RELEASE_YEAR_DESC">Newest Release Year</option>
                <option value="RATING_DESC">Highest Owner Rating</option>
              </select>
            </div>
          </div>

          {/* Tags Input */}
          <div className="space-y-2">
            <label htmlFor="cb-col-tag" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Tag className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Tags (press Enter to add)
            </label>
            <div className="flex gap-2">
              <input
                id="cb-col-tag"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="noir, tokyo, 90s, comfort…"
                className="flex-1 rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={addTag}
                className="rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400/50"
              >
                Add
              </button>
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                      aria-label={`Remove tag ${t}`}
                      className="text-slate-400 hover:text-rose-300"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-[#090c14] px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {mode === "edit" ? "Save Changes" : "Create Collection"}
          </button>
        </div>
      </form>
    </div>
  );
}
