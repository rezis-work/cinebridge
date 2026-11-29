"use client";

import React, { useEffect, useState } from "react";
import {
  BarChart2,
  Film,
  FolderHeart,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest, ApiClientError, formatShortDate, optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import type { TitleSummaryDto } from "@/lib/types";
import { getInitials, POST_KIND_META, type FeedPostDto, type PostKind } from "./types";

interface FeedComposerProps {
  username: string;
  displayName: string;
  forcedKind?: PostKind | null;
  onPublished: (post: FeedPostDto) => void;
  onError: (msg: string) => void;
}

interface CollectionOption {
  id: string;
  name: string;
  visibility: string;
  itemCount?: number;
}

interface VisitOption {
  id: string;
  titleId: string;
  visitedAt: string;
  format: string;
  manualCinemaName: string | null;
  cinema: { name: string } | null;
  title: { canonicalTitle: string; posterUrl: string | null } | null;
}

const PROMPT_STARTERS: Record<PostKind, string[]> = {
  RECOMMENDATION: [
    "If you loved Interstellar, don't miss this one:",
    "My favorite underrated movie I watched this month:",
    "Perfect late-night double feature:",
  ],
  REVIEW: [
    "Just walked out of the theater — here's my spoiler-free take:",
    "Rewatched this masterpiece and it hits even harder:",
  ],
  QUESTION: [
    "What's the best cinema screening you've ever attended?",
    "Looking for a gripping thriller under 2 hours — any picks?",
  ],
  POLL: [
    "Best Christopher Nolan experience on an IMAX screen?",
    "What should our weekend movie night pick be?",
  ],
  COLLECTION: ["Just curated a new shelf on CineBridge — check out these picks:"],
  VISIT_CARD: ["Just got back from an unforgettable screening!"],
};

export function FeedComposer({
  username,
  displayName,
  forcedKind,
  onPublished,
  onError,
}: FeedComposerProps) {
  const [kind, setKind] = useState<PostKind>("RECOMMENDATION");
  const [body, setBody] = useState("");
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Attached movie search
  const [showMovieSearch, setShowMovieSearch] = useState(false);
  const [movieQuery, setMovieQuery] = useState("");
  const [movieResults, setMovieResults] = useState<TitleSummaryDto[]>([]);
  const [searchingMovies, setSearchingMovies] = useState(false);
  const [attachedTitle, setAttachedTitle] = useState<TitleSummaryDto | null>(null);

  // Poll options
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);

  // Collection / Visit attachments
  const [collections, setCollections] = useState<CollectionOption[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState("");
  const [visits, setVisits] = useState<VisitOption[]>([]);
  const [selectedVisitId, setSelectedVisitId] = useState("");

  useEffect(() => {
    if (forcedKind) setKind(forcedKind);
  }, [forcedKind]);

  const { debouncedQuery: debouncedMovieQuery, flushNow: flushMovieSearch } =
    useDebouncedSearchQuery(movieQuery, { delayMs: 400, minLength: 2 });

  // Debounced movie search with 60s cache + AbortController cancellation
  useEffect(() => {
    if (!showMovieSearch || debouncedMovieQuery.length < 2) {
      setMovieResults([]);
      setSearchingMovies(false);
      return;
    }

    const path = `/v1/catalog/titles?q=${encodeURIComponent(debouncedMovieQuery)}&limit=8`;
    const cached = getCachedSearch<{ items: TitleSummaryDto[] }>(path);
    if (cached) {
      setMovieResults(cached.items);
      setSearchingMovies(false);
      return;
    }

    const controller = new AbortController();
    setSearchingMovies(true);
    void cachedSearchRequest<{ items: TitleSummaryDto[] }>(path, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setMovieResults(res.items);
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) setMovieResults([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearchingMovies(false);
      });

    return () => {
      controller.abort();
    };
  }, [showMovieSearch, debouncedMovieQuery]);

  // Lazy load user collections when COLLECTION kind chosen
  useEffect(() => {
    if (kind !== "COLLECTION" || collections.length > 0) return;
    void apiRequest<{ items: CollectionOption[] }>("/v1/collections?limit=30")
      .then((res) => {
        setCollections(res.items);
        if (res.items[0] && !selectedCollectionId) setSelectedCollectionId(res.items[0].id);
      })
      .catch(() => undefined);
  }, [kind, collections.length, selectedCollectionId]);

  // Lazy load user visits when VISIT_CARD kind chosen
  useEffect(() => {
    if (kind !== "VISIT_CARD" || visits.length > 0) return;
    void apiRequest<{ items: VisitOption[] }>("/v1/cinema-visits?limit=30")
      .then((res) => {
        setVisits(res.items);
        if (res.items[0] && !selectedVisitId) setSelectedVisitId(res.items[0].id);
      })
      .catch(() => undefined);
  }, [kind, visits.length, selectedVisitId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedBody = body.trim();
    if (!cleanedBody) return;

    const cleanedPoll =
      kind === "POLL"
        ? pollOptions.map((o) => o.trim()).filter(Boolean)
        : null;
    if (kind === "POLL" && (!cleanedPoll || cleanedPoll.length < 2)) {
      onError("Please provide at least 2 poll options.");
      return;
    }

    const chosenVisit =
      kind === "VISIT_CARD" ? visits.find((v) => v.id === selectedVisitId) : null;

    setSubmitting(true);
    try {
      const created = await apiRequest<FeedPostDto>("/v1/social/posts", {
        method: "POST",
        body: JSON.stringify({
          kind,
          body: cleanedBody,
          containsSpoilers,
          titleId: attachedTitle?.id ?? chosenVisit?.titleId ?? null,
          collectionId: kind === "COLLECTION" && selectedCollectionId ? selectedCollectionId : null,
          visitId: kind === "VISIT_CARD" && selectedVisitId ? selectedVisitId : null,
          pollOptions: cleanedPoll,
        }),
      });

      setBody("");
      setContainsSpoilers(false);
      setAttachedTitle(null);
      setShowMovieSearch(false);
      setMovieQuery("");
      setPollOptions(["", ""]);
      onPublished(created);
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : "Could not publish post.");
    } finally {
      setSubmitting(false);
    }
  };

  const meta = POST_KIND_META[kind];
  const initials = getInitials(displayName, username);

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-3.5 rounded-3xl border border-white/10 bg-[#0d111b] p-4 sm:p-5"
    >
      {/* Mode Selector Pills */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-xs font-extrabold text-slate-950">
            {initials}
          </span>
          <div>
            <p className="text-xs font-bold text-white">{displayName}</p>
            <p className="text-[11px] text-slate-400">@{username}</p>
          </div>
        </div>
        <span className="text-[11px] font-medium text-slate-500">{body.length} / 4000</span>
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {(
          [
            { id: "RECOMMENDATION", label: "Recommendation", icon: Sparkles },
            { id: "REVIEW", label: "Short Review", icon: MessageSquareText },
            { id: "POLL", label: "Poll", icon: BarChart2 },
            { id: "QUESTION", label: "Question", icon: HelpCircle },
            { id: "COLLECTION", label: "Shelf", icon: FolderHeart },
            { id: "VISIT_CARD", label: "Visit Card", icon: Ticket },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = kind === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setKind(id)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? "border-amber-400 bg-amber-400 text-slate-950"
                  : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Textarea */}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={4000}
        placeholder={meta.placeholder}
        required
        className="w-full rounded-2xl border border-white/10 bg-[#080b12] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/70"
      />

      {/* Quick Prompt Starters (when body empty) */}
      {!body.trim() && PROMPT_STARTERS[kind].length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_STARTERS[kind].map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => setBody(`${starter} `)}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-amber-400/40 hover:text-amber-200"
            >
              &ldquo;{starter}&rdquo;
            </button>
          ))}
        </div>
      )}

      {/* Poll Options Builder */}
      {kind === "POLL" && (
        <div className="space-y-2 rounded-2xl border border-violet-400/30 bg-[#080b12] p-3.5">
          <div className="flex items-center justify-between text-xs font-bold text-violet-200">
            <span className="inline-flex items-center gap-1.5">
              <BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
              Poll Options (2–6)
            </span>
            {pollOptions.length < 6 && (
              <button
                type="button"
                onClick={() => setPollOptions((prev) => [...prev, ""])}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-bold text-violet-200 hover:bg-violet-500/25"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Add Option
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  value={opt}
                  maxLength={120}
                  onChange={(e) =>
                    setPollOptions((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value : v)),
                    )
                  }
                  placeholder={`Option ${idx + 1}…`}
                  className="flex-1 rounded-xl border border-white/10 bg-[#111623] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400"
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove poll option"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collection Selector */}
      {kind === "COLLECTION" && (
        <div className="rounded-2xl border border-teal-400/30 bg-[#080b12] p-3.5">
          <label className="block text-xs font-bold text-teal-200">
            Attach One of Your Collections
          </label>
          {collections.length === 0 ? (
            <p className="mt-1 text-xs text-slate-400">
              No collections yet — create one in Collections Studio to share it here.
            </p>
          ) : (
            <select
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#111623] px-3 py-2 text-xs font-semibold text-white"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.itemCount ?? 0} items · {c.visibility})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Cinema Visit Selector */}
      {kind === "VISIT_CARD" && (
        <div className="rounded-2xl border border-rose-400/30 bg-[#080b12] p-3.5">
          <label className="block text-xs font-bold text-rose-200">
            Attach a Sanitized Cinema Visit Card
          </label>
          {visits.length === 0 ? (
            <p className="mt-1 text-xs text-slate-400">
              No cinema visits logged yet — log a screening in Cinema Diary to share it here.
            </p>
          ) : (
            <select
              value={selectedVisitId}
              onChange={(e) => setSelectedVisitId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#111623] px-3 py-2 text-xs font-semibold text-white"
            >
              {visits.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title?.canonicalTitle ?? "Cinema Visit"} —{" "}
                  {v.cinema?.name || v.manualCinemaName || "Cinema"} ({formatShortDate(v.visitedAt)})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Attached Film Preview */}
      {attachedTitle && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-[#080b12] p-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-12 w-8 shrink-0 overflow-hidden rounded-md border border-white/10 bg-[#141926]">
              {attachedTitle.posterUrl ? (
                <img
                  src={optimizePosterUrl(attachedTitle.posterUrl, "w185")!}
                  alt={attachedTitle.canonicalTitle}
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
              <p className="truncate text-xs font-bold text-white">
                {attachedTitle.canonicalTitle}
              </p>
              <p className="text-[11px] text-slate-400">
                {attachedTitle.releaseYear ?? "—"} · Attached Film
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAttachedTitle(null)}
            aria-label="Remove attached film"
            className="rounded-lg p-1 text-slate-400 hover:text-rose-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Inline Film Search Drawer */}
      {showMovieSearch && !attachedTitle && (
        <div className="space-y-2 rounded-2xl border border-white/10 bg-[#080b12] p-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-300"
              aria-hidden="true"
            />
            <input
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={movieQuery}
              onChange={(e) => setMovieQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  flushMovieSearch();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  if (movieQuery) {
                    setMovieQuery("");
                    flushMovieSearch("");
                  } else {
                    setShowMovieSearch(false);
                  }
                }
              }}
              placeholder="Search 1,000+ movies & series to tag…"
              className="w-full rounded-xl border border-white/15 bg-[#111623] py-2 pl-8 pr-9 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
            />
            {searchingMovies ? (
              <Loader2
                className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-amber-300"
                aria-hidden="true"
              />
            ) : (
              <button
                type="button"
                aria-label={movieQuery ? "Clear movie search" : "Close movie search"}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (movieQuery) {
                    setMovieQuery("");
                    flushMovieSearch("");
                  } else {
                    setShowMovieSearch(false);
                  }
                }}
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {movieResults.length > 0 && (
            <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {movieResults.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAttachedTitle(m);
                    setShowMovieSearch(false);
                    setMovieQuery("");
                  }}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#111623] p-1.5 text-left hover:border-amber-400/50"
                >
                  <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-[#1a2133]">
                    {m.posterUrl ? (
                      <img
                        src={optimizePosterUrl(m.posterUrl, "w185")!}
                        alt={m.canonicalTitle}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Film className="h-3 w-3" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{m.canonicalTitle}</p>
                    <p className="text-[10px] text-slate-400">{m.releaseYear ?? "—"}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMovieSearch((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              attachedTitle || showMovieSearch
                ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            {attachedTitle ? "Movie Tagged" : "Tag Film"}
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#141926] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-400/35">
            <input
              type="checkbox"
              checked={containsSpoilers}
              onChange={(e) => setContainsSpoilers(e.target.checked)}
              className="accent-amber-400"
            />
            <ShieldAlert className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            Spoiler Shield
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting || !body.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Publish
        </button>
      </div>
    </form>
  );
}
