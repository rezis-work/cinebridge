"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Dices,
  ExternalLink,
  Film,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Tv,
  Wand2,
} from "lucide-react";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";
import { formatDuration, getEntryRuntime, type WatchEntryDto } from "./types";

interface TonightPickerProps {
  watchlistEntries: WatchEntryDto[];
  onStartWatching: (entry: WatchEntryDto) => Promise<void>;
  busyTitleId: string | null;
}

const TIME_BUDGETS: Array<{ label: string; sub: string; maxMinutes: number | null }> = [
  { label: "≤ 90m", sub: "Quick watch", maxMinutes: 90 },
  { label: "≤ 120m", sub: "Standard evening", maxMinutes: 120 },
  { label: "≤ 150m", sub: "Feature night", maxMinutes: 150 },
  { label: "Any length", sub: "Epic welcome", maxMinutes: null },
];

export function TonightPicker({
  watchlistEntries,
  onStartWatching,
  busyTitleId,
}: TonightPickerProps) {
  const [maxMinutes, setMaxMinutes] = useState<number | null>(120);
  const [genreSlug, setGenreSlug] = useState<string>("");
  const [pickIndex, setPickIndex] = useState<number>(0);

  // Upgrade 3: AI Watchlist Tonight Concierge inside /library
  const [aiMood, setAiMood] = useState("");
  const [aiSubsOnly, setAiSubsOnly] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiExplanationByTitleId, setAiExplanationByTitleId] = useState<Map<string, string>>(
    new Map(),
  );
  const [aiRankedTitleIds, setAiRankedTitleIds] = useState<string[]>([]);

  const handleAskAiTonight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await apiRequest<{
        recommendations: Array<{ titleId: string; explanation: string }>;
      }>("/v1/ai/watchlist-tonight", {
        method: "POST",
        body: JSON.stringify({
          moodPrompt:
            aiMood.trim() ||
            `Pick the best film from my watchlist for tonight${maxMinutes ? ` under ${maxMinutes} minutes` : ""}`,
          maxRuntimeMinutes: maxMinutes ?? undefined,
          onlyOnMySubscriptions: aiSubsOnly,
        }),
      });
      const ids = res.recommendations.map((r) => r.titleId);
      const map = new Map<string, string>();
      for (const r of res.recommendations) map.set(r.titleId, r.explanation);
      setAiRankedTitleIds(ids);
      setAiExplanationByTitleId(map);
      setPickIndex(0);
    } catch (err) {
      setAiError(err instanceof ApiClientError ? err.message : "Could not rank watchlist with AI");
    } finally {
      setAiBusy(false);
    }
  };

  const availableGenres = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; count: number }>();
    for (const entry of watchlistEntries) {
      for (const g of entry.title?.genres ?? []) {
        const prev = map.get(g.slug);
        if (prev) prev.count += 1;
        else map.set(g.slug, { slug: g.slug, name: g.name, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [watchlistEntries]);

  const candidates = useMemo(() => {
    const filtered = watchlistEntries.filter((entry) => {
      const { minutes } = getEntryRuntime(entry);
      if (maxMinutes !== null && minutes > maxMinutes) return false;
      if (genreSlug && !(entry.title?.genres ?? []).some((g) => g.slug === genreSlug)) {
        return false;
      }
      return true;
    });
    if (aiRankedTitleIds.length > 0) {
      const rankPos = new Map(aiRankedTitleIds.map((id, idx) => [id, idx]));
      return [...filtered].sort((a, b) => {
        const ra = rankPos.get(a.titleId) ?? 999;
        const rb = rankPos.get(b.titleId) ?? 999;
        return ra - rb;
      });
    }
    return filtered;
  }, [watchlistEntries, maxMinutes, genreSlug, aiRankedTitleIds]);

  const currentPick = candidates.length > 0 ? candidates[pickIndex % candidates.length] : null;

  const handleSpin = () => {
    if (candidates.length <= 1) return;
    let next = Math.floor(Math.random() * candidates.length);
    if (next === pickIndex % candidates.length) {
      next = (next + 1) % candidates.length;
    }
    setPickIndex(next);
  };

  if (watchlistEntries.length === 0) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_120%_at_100%_0%,rgba(245,184,65,0.12),transparent_65%)]"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              What Fits Tonight?
            </div>
            <h2 className="text-lg font-bold text-white">Your evening picker is ready</h2>
            <p className="text-sm text-slate-400">
              Add titles to your <span className="text-slate-200">Watchlist</span> and we&apos;ll
              match the perfect movie or episode to the exact free time you have tonight.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-300"
          >
            <Film className="h-4 w-4" aria-hidden="true" />
            Browse Catalog
          </Link>
        </div>
      </section>
    );
  }

  const pickRuntime = currentPick ? getEntryRuntime(currentPick) : null;
  const poster = optimizePosterUrl(currentPick?.title?.posterUrl, "w342");

  return (
    <section
      id="tonight-picker"
      className="relative overflow-hidden rounded-2xl border border-amber-400/20 bg-[#0d111b] p-5 sm:p-6"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_110%_at_95%_0%,rgba(245,184,65,0.14),transparent_60%),radial-gradient(ellipse_55%_100%_at_0%_100%,rgba(45,212,191,0.07),transparent_60%)]"
        aria-hidden="true"
      />

      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
        {/* Controls */}
        <div className="space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              What Fits Tonight?
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
              Match your free time to your watchlist
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Pick how much time you have tonight — we&apos;ll pull a ready-to-watch pick from your{" "}
              <span className="font-medium text-slate-200">{watchlistEntries.length}</span> queued
              titles.
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Time available
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIME_BUDGETS.map((budget) => {
                const active = maxMinutes === budget.maxMinutes;
                return (
                  <button
                    key={budget.label}
                    type="button"
                    onClick={() => {
                      setMaxMinutes(budget.maxMinutes);
                      setPickIndex(0);
                    }}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                        : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <div className="text-sm font-bold leading-tight">{budget.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{budget.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {availableGenres.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="tonight-genre-select"
                className="text-xs font-medium text-slate-400"
              >
                Mood / Genre:
              </label>
              <select
                id="tonight-genre-select"
                value={genreSlug}
                onChange={(e) => {
                  setGenreSlug(e.target.value);
                  setPickIndex(0);
                }}
                className="rounded-lg border border-white/10 bg-[#141926] px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-white/20"
              >
                <option value="">Any genre ({watchlistEntries.length})</option>
                {availableGenres.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {g.name} ({g.count})
                  </option>
                ))}
              </select>
              <span className="ml-auto text-xs font-medium text-slate-400">
                <span className="font-semibold text-amber-300">{candidates.length}</span>{" "}
                {candidates.length === 1 ? "match" : "matches"}
              </span>
            </div>
          )}

          {/* Upgrade 3: AI Mood Matcher directly inside Watchlist Tonight */}
          <form
            onSubmit={(e) => void handleAskAiTonight(e)}
            className="space-y-2 rounded-2xl border border-violet-400/25 bg-[#080b12]/90 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-violet-200">
                <Wand2 className="h-3 w-3 text-amber-300" aria-hidden="true" />
                AI Watchlist Concierge
              </span>
              <button
                type="button"
                onClick={() => setAiSubsOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                  aiSubsOnly
                    ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                }`}
              >
                <Tv className="h-2.5 w-2.5" aria-hidden="true" />
                My Subs Only
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={aiMood}
                onChange={(e) => setAiMood(e.target.value)}
                placeholder='Describe tonight’s mood (e.g. "tired after work, witty, visually rich")…'
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#111623] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={aiBusy}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {aiBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                AI Pick
              </button>
            </div>
            {aiError && <p className="text-[11px] text-rose-300">{aiError}</p>}
          </form>
        </div>

        {/* Result Spotlight */}
        {currentPick ? (
          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#080b12] p-4 sm:flex-row sm:items-center">
            <Link
              href={`/titles/${currentPick.titleId}`}
              className="group relative aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926] sm:w-32"
            >
              {poster ? (
                <img
                  src={poster}
                  alt={currentPick.title?.canonicalTitle ?? "Title poster"}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-600">
                  <Film className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
            </Link>

            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 text-amber-200">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {pickRuntime
                      ? `${formatDuration(pickRuntime.minutes)}${pickRuntime.isEstimated ? " est." : ""}`
                      : "—"}
                  </span>
                  {currentPick.title?.releaseYear && (
                    <span className="text-slate-400">{currentPick.title.releaseYear}</span>
                  )}
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-300">
                    {currentPick.title?.type === "SERIES" ? "Series" : "Movie"}
                  </span>
                  {aiExplanationByTitleId.has(currentPick.titleId) && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/15 px-2.5 py-0.5 text-violet-200">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      AI Top Match
                    </span>
                  )}
                </div>

                {aiExplanationByTitleId.get(currentPick.titleId) && (
                  <p className="mt-2 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] px-2.5 py-1.5 text-[11px] leading-relaxed text-violet-100">
                    {aiExplanationByTitleId.get(currentPick.titleId)}
                  </p>
                )}

                <Link
                  href={`/titles/${currentPick.titleId}`}
                  className="mt-2 block truncate text-lg font-bold text-white transition hover:text-amber-300"
                >
                  {currentPick.title?.canonicalTitle ?? "Untitled"}
                </Link>

                {(currentPick.title?.genres?.length ?? 0) > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {currentPick.title!.genres.slice(0, 3).map((g) => (
                      <span
                        key={g.slug}
                        className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300"
                      >
                        {g.name}
                      </span>
                    ))}
                  </div>
                )}

                {currentPick.notes && (
                  <p className="mt-2 line-clamp-2 text-xs italic text-slate-400">
                    &ldquo;{currentPick.notes}&rdquo;
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyTitleId === currentPick.titleId}
                  onClick={() => void onStartWatching(currentPick)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Start Watching
                </button>
                <button
                  type="button"
                  disabled={candidates.length <= 1}
                  onClick={handleSpin}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  Spin Again
                </button>
                <Link
                  href={`/titles/${currentPick.titleId}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/25 hover:text-white"
                >
                  Details
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-6 text-center">
            <Clock className="h-7 w-7 text-slate-500" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-white">
              Nothing in your watchlist fits this budget
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Try giving yourself a little more time or clearing the genre filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setMaxMinutes(null);
                setGenreSlug("");
                setPickIndex(0);
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Widen Budget
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
