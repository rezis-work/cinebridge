"use client";

import React, { useEffect, useState } from "react";
import {
  Clock,
  Film,
  FlaskConical,
  Loader2,
  Minus,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import type { TitleSummaryDto } from "@/lib/types";
import { AiMessageRenderer } from "./ai-message-renderer";
import { RecommendationCard } from "./recommendation-card";
import type { MovieAlchemyResultDto, RecommendationFeedback } from "./types";

interface MovieAlchemyPanelProps {
  aiEnabled: boolean;
  countryCode: string;
  watchlistIds: Set<string>;
  onAddToWatchlist: (titleId: string, titleName: string, recId?: string) => Promise<void>;
  onMoreLikeThis: (titleName: string) => void;
  onFeedback: (
    recId: string,
    feedback: RecommendationFeedback,
    reason?: string,
  ) => Promise<void>;
  onCompleted?: () => Promise<void>;
}

const VIBE_SUBTRACT_CHIPS = [
  "too slow",
  "bleak ending",
  "heavy gore / horror",
  "corny romance",
  "overly complex plot",
  "loud non-stop explosions",
] as const;

const PRESET_EXAMPLES = [
  { label: "Mind-bending Sci-Fi, brisk pace", subtractVibe: "too slow", note: "Under 2 hours, gripping from minute 1" },
  { label: "Stylish Heist + Smart Mystery", subtractVibe: "bleak ending", note: "Clever twists & charismatic cast" },
  { label: "Cozy Atmospheric Adventure", subtractVibe: "heavy gore / horror", note: "Great for a relaxed late evening" },
];

export function MovieAlchemyPanel({
  aiEnabled,
  countryCode,
  watchlistIds,
  onAddToWatchlist,
  onMoreLikeThis,
  onFeedback,
  onCompleted,
}: MovieAlchemyPanelProps) {
  const [includeTitles, setIncludeTitles] = useState<TitleSummaryDto[]>([]);
  const [subtractTitles, setSubtractTitles] = useState<TitleSummaryDto[]>([]);
  const [subtractVibe, setSubtractVibe] = useState("");
  const [extraNote, setExtraNote] = useState("");
  const [maxRuntime, setMaxRuntime] = useState<number | undefined>(undefined);
  const [excludeWatched, setExcludeWatched] = useState(true);

  const [pickerTarget, setPickerTarget] = useState<"include" | "subtract">("include");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<TitleSummaryDto[]>([]);
  const [searching, setSearching] = useState(false);

  const [mixing, setMixing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MovieAlchemyResultDto | null>(null);

  const { debouncedQuery, flushNow } = useDebouncedSearchQuery(searchQuery, {
    delayMs: 380,
    minLength: 2,
  });

  useEffect(() => {
    if (debouncedQuery.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const path = `/v1/catalog/titles?q=${encodeURIComponent(debouncedQuery)}&limit=8`;
    const cached = getCachedSearch<{ items: TitleSummaryDto[] }>(path);
    if (cached) {
      setSearchResults(cached.items);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    void cachedSearchRequest<{ items: TitleSummaryDto[] }>(path, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setSearchResults(res.items);
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) setSearchResults([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearching(false);
      });

    return () => controller.abort();
  }, [debouncedQuery]);

  const handleSelectMovie = (title: TitleSummaryDto) => {
    if (pickerTarget === "include") {
      if (includeTitles.length >= 3 || includeTitles.some((t) => t.id === title.id)) return;
      setIncludeTitles((prev) => [...prev, title]);
      setSubtractTitles((prev) => prev.filter((t) => t.id !== title.id));
    } else {
      if (subtractTitles.length >= 2 || subtractTitles.some((t) => t.id === title.id)) return;
      setSubtractTitles((prev) => [...prev, title]);
      setIncludeTitles((prev) => prev.filter((t) => t.id !== title.id));
    }
    setSearchQuery("");
    setSearchResults([]);
  };

  const handleMix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (includeTitles.length === 0 || mixing || !aiEnabled) return;
    setMixing(true);
    setError(null);
    try {
      const res = await apiRequest<MovieAlchemyResultDto>("/v1/ai/alchemy", {
        method: "POST",
        body: JSON.stringify({
          includeTitleIds: includeTitles.map((t) => t.id),
          subtractTitleIds: subtractTitles.map((t) => t.id),
          subtractVibe: subtractVibe.trim() || undefined,
          extraNote: extraNote.trim() || undefined,
          maxRuntimeMinutes: maxRuntime,
          excludeWatched,
          countryCode,
        }),
      });
      setResult(res);
      await onCompleted?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not run Movie Alchemy");
    } finally {
      setMixing(false);
    }
  };

  const handleAlchemyFeedback = async (
    recId: string,
    feedback: RecommendationFeedback,
    reason?: string,
  ) => {
    setResult((prev) =>
      prev
        ? {
            ...prev,
            recommendations: prev.recommendations.map((r) =>
              r.id === recId
                ? { ...r, feedback, feedbackReason: feedback === "NONE" ? null : (reason ?? null) }
                : r,
            ),
          }
        : prev,
    );
    await onFeedback(recId, feedback, reason);
  };

  return (
    <section className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-300">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            Upstash Vector Arithmetic + Credit Graph
          </div>
          <h2 className="mt-0.5 text-xl font-extrabold text-white">Movie Alchemy Mixer</h2>
          <p className="mt-1 text-xs text-slate-400">
            Combine the DNA of 1–3 films and subtract a vibe or title (e.g.{" "}
            <span className="text-amber-200">Interstellar + Arrival − too slow</span>). CineBridge
            runs real vector math + cast/director credit traversal.
          </p>
        </div>
      </div>

      {/* Live Equation Preview */}
      <div className="rounded-2xl border border-violet-400/25 bg-[#080b12] p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Your Cinema Formula
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {includeTitles.length === 0 ? (
            <span className="rounded-xl border border-dashed border-amber-400/35 px-3 py-1.5 text-xs text-amber-200/80">
              + Pick 1 to 3 seed films below
            </span>
          ) : (
            includeTitles.map((t, idx) => (
              <React.Fragment key={t.id}>
                {idx > 0 && <span className="font-mono text-sm font-extrabold text-amber-400">+</span>}
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-100">
                  {t.canonicalTitle}
                  {t.releaseYear ? <span className="text-[10px] opacity-70">({t.releaseYear})</span> : null}
                  <button
                    type="button"
                    aria-label={`Remove ${t.canonicalTitle}`}
                    onClick={() => setIncludeTitles((prev) => prev.filter((x) => x.id !== t.id))}
                    className="rounded p-0.5 text-amber-200 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              </React.Fragment>
            ))
          )}

          {subtractTitles.map((t) => (
            <React.Fragment key={t.id}>
              <span className="font-mono text-sm font-extrabold text-rose-400">−</span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-100">
                {t.canonicalTitle}
                <button
                  type="button"
                  aria-label={`Remove subtracted ${t.canonicalTitle}`}
                  onClick={() => setSubtractTitles((prev) => prev.filter((x) => x.id !== t.id))}
                  className="rounded p-0.5 text-rose-200 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            </React.Fragment>
          ))}

          {subtractVibe.trim() && (
            <>
              <span className="font-mono text-sm font-extrabold text-rose-400">−</span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-200">
                &ldquo;{subtractVibe.trim()}&rdquo;
                <button
                  type="button"
                  aria-label="Clear subtracted vibe"
                  onClick={() => setSubtractVibe("")}
                  className="rounded p-0.5 text-rose-200 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Movie Search Picker */}
      <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#080b12] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-white/10 bg-[#0d111b] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPickerTarget("include")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold transition ${
                pickerTarget === "include"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Film ({includeTitles.length}/3)
            </button>
            <button
              type="button"
              onClick={() => setPickerTarget("subtract")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold transition ${
                pickerTarget === "subtract"
                  ? "bg-rose-400 text-slate-950"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              Subtract Film ({subtractTitles.length}/2)
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            {pickerTarget === "include"
              ? "Blend DNA from up to 3 films or series"
              : "Optional: push away from a film's tone"}
          </span>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-300"
            aria-hidden="true"
          />
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                flushNow();
              } else if (e.key === "Escape" && searchQuery) {
                e.preventDefault();
                setSearchQuery("");
                flushNow("");
              }
            }}
            placeholder={
              pickerTarget === "include"
                ? "Search a film to ADD (e.g. Interstellar, Arrival, Dune, Parasite)…"
                : "Search a film whose vibe you want to SUBTRACT…"
            }
            className="w-full rounded-xl border border-white/15 bg-[#111623] py-2.5 pl-10 pr-10 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
          {searching ? (
            <Loader2
              className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-300"
              aria-hidden="true"
            />
          ) : searchQuery ? (
            <button
              type="button"
              aria-label="Clear film search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearchQuery("");
                flushNow("");
              }}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {searchResults.length > 0 && (
          <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pt-1 sm:grid-cols-2 lg:grid-cols-4">
            {searchResults.map((m) => {
              const poster = optimizePosterUrl(m.posterUrl, "w185");
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMovie(m)}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#111623] p-2 text-left transition hover:border-amber-400/50"
                >
                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-[#1a2133]">
                    {poster ? (
                      <img
                        src={poster}
                        alt={m.canonicalTitle}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{m.canonicalTitle}</p>
                    <p className="text-[10px] text-slate-400">{m.releaseYear ?? "—"}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Vibe Subtraction + Runtime + Submit */}
      <form onSubmit={(e) => void handleMix(e)} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="alchemy-subtract-vibe" className="text-[11px] font-bold text-rose-200">
              − Subtract a vibe (optional)
            </label>
            <input
              id="alchemy-subtract-vibe"
              type="text"
              value={subtractVibe}
              onChange={(e) => setSubtractVibe(e.target.value)}
              placeholder='e.g. "too slow", "bleak ending", "jump scares"'
              className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-rose-400/60 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1">
              {VIBE_SUBTRACT_CHIPS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSubtractVibe(subtractVibe === v ? "" : v)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                    subtractVibe === v
                      ? "border-rose-400 bg-rose-500/20 text-rose-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-rose-400/40 hover:text-rose-200"
                  }`}
                >
                  − {v}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="alchemy-note" className="text-[11px] font-bold text-amber-200">
              Extra direction or twist (optional)
            </label>
            <input
              id="alchemy-note"
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder='e.g. "hidden gem under 2 hours" or "starring great ensemble cast"'
              className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1">
              {PRESET_EXAMPLES.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setSubtractVibe(p.subtractVibe);
                    setExtraNote(p.note);
                  }}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] font-semibold text-slate-400 transition hover:border-amber-400/40 hover:text-amber-200"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b12] p-1">
              <Clock className="ml-1.5 h-3 w-3 text-amber-300" aria-hidden="true" />
              {[
                { label: "Any", value: undefined },
                { label: "≤ 105m", value: 105 },
                { label: "≤ 130m", value: 130 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setMaxRuntime(opt.value)}
                  className={`rounded-lg px-2 py-0.5 font-semibold transition ${
                    maxRuntime === opt.value
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setExcludeWatched((v) => !v)}
              className={`rounded-xl border px-2.5 py-1.5 font-semibold transition ${
                excludeWatched
                  ? "border-teal-400/40 bg-teal-500/15 text-teal-200"
                  : "border-white/10 bg-[#080b12] text-slate-400"
              }`}
            >
              Unseen Only: {excludeWatched ? "ON" : "OFF"}
            </button>
          </div>

          <button
            type="submit"
            disabled={mixing || includeTitles.length === 0 || !aiEnabled}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-violet-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:opacity-95 disabled:opacity-50"
          >
            {mixing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            )}
            {mixing ? "Computing Vector Formula…" : "Mix Cinema Formula"}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4 border-t border-white/10 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-white">
              <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>Formula Result: {result.formulaLabel}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {result.pipelineTrace.map((step) => (
                <span
                  key={step}
                  className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-200"
                >
                  {step.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
            <AiMessageRenderer
              content={result.assistantMessage}
              recommendations={result.recommendations}
            />
          </div>

          {result.recommendations.length > 0 && (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {result.recommendations.map((rec) => (
                <RecommendationCard
                  key={rec.id}
                  rec={rec}
                  inWatchlist={watchlistIds.has(rec.titleId)}
                  onAddToWatchlist={onAddToWatchlist}
                  onMoreLikeThis={onMoreLikeThis}
                  onFeedback={handleAlchemyFeedback}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
