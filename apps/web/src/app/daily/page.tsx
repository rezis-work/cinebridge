"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Film,
  Flame,
  Gamepad2,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Share2,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "@/components/auth-provider";

interface GuessItem {
  titleId?: string | null;
  label: string;
  correct: boolean;
  skipped?: boolean;
}

interface ClueItem {
  level: number;
  title: string;
  unlocked: boolean;
  items: string[];
}

interface AnswerItem {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  overview: string | null;
  genres: string[];
  directors: string[];
  cast: string[];
}

interface DailyResponse {
  puzzleDate: string;
  puzzleNumber: number;
  nextResetAt: string;
  maxAttempts: number;
  posterUrl: string | null;
  blurLevel: number;
  clues: ClueItem[];
  attempt: {
    guesses: GuessItem[];
    solved: boolean;
    completed: boolean;
    attemptsUsed: number;
    durationSec: number | null;
  };
  answer: AnswerItem | null;
  stats: {
    currentStreak: number;
    bestStreak: number;
    totalPlayed: number;
    totalSolved: number;
    winRate: number;
    guessDistribution: number[];
  };
  communityStats: {
    totalPlayers: number;
    solveRate: number;
    avgAttempts: number | null;
  };
}

interface PracticeState {
  practiceTitleId: string;
  mode: "random" | "watched";
  maxAttempts: number;
  posterUrl: string | null;
  blurLevel: number;
  clues: ClueItem[];
  guesses: GuessItem[];
  solved: boolean;
  completed: boolean;
  attemptsUsed: number;
  answer: AnswerItem | null;
}

interface LeaderboardEntry {
  rank: number;
  userId: string | null;
  username: string;
  displayName: string;
  solved: boolean;
  attemptsUsed: number;
  durationSec: number | null;
  grid: string;
  isViewer: boolean;
}

interface AutocompleteItem {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
}

const GUEST_TOKEN_KEY = "cb_daily_guest_token_v1";

function getOrCreateGuestToken(): string {
  if (typeof window === "undefined") return "ssr-guest";
  try {
    const existing = window.localStorage.getItem(GUEST_TOKEN_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated = `g_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    window.localStorage.setItem(GUEST_TOKEN_KEY, generated);
    return generated;
  } catch {
    return `g_${Date.now().toString(36)}`;
  }
}

function formatCountdown(targetIso: string | null): string {
  if (!targetIso) return "—";
  const diffMs = Math.max(0, new Date(targetIso).getTime() - Date.now());
  const totalSec = Math.floor(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function buildEmojiGrid(guesses: GuessItem[], maxAttempts = 5): string {
  return Array.from({ length: maxAttempts }, (_, i) => {
    const g = guesses[i];
    if (!g) return "⬜";
    if (g.correct) return "🟩";
    return g.skipped ? "🟨" : "🟥";
  }).join("");
}

export default function CineDailyPage() {
  const { account } = useAuth();
  const [mode, setMode] = useState<"daily" | "random" | "watched">("daily");
  const [guestToken, setGuestToken] = useState<string>("");

  // Daily state
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [loadingDaily, setLoadingDaily] = useState(true);

  // Practice state
  const [practice, setPractice] = useState<PracticeState | null>(null);
  const [practiceSeenIds, setPracticeSeenIds] = useState<string[]>([]);
  const [practiceStreak, setPracticeStreak] = useState(0);
  const [loadingPractice, setLoadingPractice] = useState(false);

  // Leaderboard
  const [lbScope, setLbScope] = useState<"global" | "friends">("global");
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  // Guess input & autocomplete
  const [query, setQuery] = useState("");
  const [selectedOption, setSelectedOption] = useState<AutocompleteItem | null>(null);
  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [addingWatchlist, setAddingWatchlist] = useState(false);
  const [watchlistedIds, setWatchlistedIds] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<string>("—");
  const inputWrapRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    setGuestToken(getOrCreateGuestToken());
  }, []);

  const loadLeaderboard = useCallback(async (scope: "global" | "friends") => {
    try {
      const res = await apiRequest<{ entries: LeaderboardEntry[] }>(
        `/v1/daily/leaderboard?scope=${scope}&limit=15`,
      );
      setLeaderboard(res.entries ?? []);
    } catch {
      setLeaderboard([]);
    }
  }, []);

  const loadDaily = useCallback(
    async (token: string) => {
      setLoadingDaily(true);
      try {
        const res = await apiRequest<DailyResponse>(
          `/v1/daily/today?guestToken=${encodeURIComponent(token)}`,
        );
        setDaily(res);
      } catch {
        setDaily(null);
      } finally {
        setLoadingDaily(false);
      }
    },
    [],
  );

  const startPracticeRound = useCallback(
    async (practiceMode: "random" | "watched", seen: string[]) => {
      setLoadingPractice(true);
      setQuery("");
      setSelectedOption(null);
      setSuggestions([]);
      try {
        const excludeParam = seen.slice(-25).join(",");
        const res = await apiRequest<{
          practiceTitleId: string;
          mode: "random" | "watched";
          maxAttempts: number;
          posterUrl: string | null;
          blurLevel: number;
          clues: ClueItem[];
        }>(
          `/v1/daily/practice?mode=${practiceMode}${excludeParam ? `&exclude=${encodeURIComponent(excludeParam)}` : ""}`,
        );
        setPractice({
          ...res,
          guesses: [],
          solved: false,
          completed: false,
          attemptsUsed: 0,
          answer: null,
        });
        setPracticeSeenIds((prev) => [...prev, res.practiceTitleId]);
      } catch {
        showToast("Could not start practice round.");
      } finally {
        setLoadingPractice(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (!guestToken) return;
    void loadDaily(guestToken);
  }, [guestToken, account?.user.id, loadDaily]);

  useEffect(() => {
    void loadLeaderboard(lbScope);
  }, [lbScope, loadLeaderboard]);

  // Live countdown to next midnight UTC puzzle
  useEffect(() => {
    if (!daily?.nextResetAt) return;
    setCountdown(formatCountdown(daily.nextResetAt));
    const timer = window.setInterval(() => {
      setCountdown(formatCountdown(daily.nextResetAt));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [daily?.nextResetAt]);

  // Debounced movie title autocomplete
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || selectedOption) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ items: AutocompleteItem[] }>(
          `/v1/daily/autocomplete?q=${encodeURIComponent(trimmed)}`,
        );
        setSuggestions(res.items ?? []);
        setHighlightedIdx(0);
        setDropdownOpen(true);
      } catch {
        setSuggestions([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, selectedOption]);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (inputWrapRef.current && !inputWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const activeGame = useMemo(() => {
    if (mode === "daily") {
      if (!daily) return null;
      return {
        posterUrl: daily.posterUrl,
        blurLevel: daily.blurLevel,
        clues: daily.clues,
        guesses: daily.attempt.guesses,
        solved: daily.attempt.solved,
        completed: daily.attempt.completed,
        attemptsUsed: daily.attempt.attemptsUsed,
        maxAttempts: daily.maxAttempts,
        answer: daily.answer,
      };
    }
    if (!practice) return null;
    return {
      posterUrl: practice.posterUrl,
      blurLevel: practice.blurLevel,
      clues: practice.clues,
      guesses: practice.guesses,
      solved: practice.solved,
      completed: practice.completed,
      attemptsUsed: practice.attemptsUsed,
      maxAttempts: practice.maxAttempts,
      answer: practice.answer,
    };
  }, [mode, daily, practice]);

  const handleSubmitGuess = async (skip = false) => {
    if (submitting || !activeGame || activeGame.completed) return;
    if (!skip && !selectedOption && !query.trim()) return;

    setSubmitting(true);
    setDropdownOpen(false);
    try {
      if (mode === "daily") {
        const res = await apiRequest<DailyResponse>("/v1/daily/guess", {
          method: "POST",
          body: JSON.stringify({
            ...(skip
              ? { skip: true }
              : selectedOption
                ? { titleId: selectedOption.id, guessText: selectedOption.canonicalTitle }
                : { guessText: query.trim() }),
            guestToken,
          }),
        });
        setDaily(res);
        setQuery("");
        setSelectedOption(null);
        setSuggestions([]);
        if (res.attempt.completed) {
          void loadLeaderboard(lbScope);
          showToast(
            res.attempt.solved
              ? `🎬 Nailed it in ${res.attempt.attemptsUsed}/${res.maxAttempts}!`
              : `Mystery film revealed: ${res.answer?.canonicalTitle ?? ""}`,
          );
        }
      } else if (practice) {
        const res = await apiRequest<{
          practiceTitleId: string;
          maxAttempts: number;
          posterUrl: string | null;
          blurLevel: number;
          clues: ClueItem[];
          guesses: GuessItem[];
          solved: boolean;
          completed: boolean;
          attemptsUsed: number;
          answer: AnswerItem | null;
        }>("/v1/daily/practice/step", {
          method: "POST",
          body: JSON.stringify({
            practiceTitleId: practice.practiceTitleId,
            previousGuesses: practice.guesses,
            ...(skip
              ? { skip: true }
              : selectedOption
                ? { guessTitleId: selectedOption.id, guessText: selectedOption.canonicalTitle }
                : { guessText: query.trim() }),
          }),
        });
        setPractice({ ...res, mode: practice.mode });
        setQuery("");
        setSelectedOption(null);
        setSuggestions([]);
        if (res.completed) {
          setPracticeStreak((s) => (res.solved ? s + 1 : 0));
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not submit guess.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareResult = async () => {
    if (!daily || !daily.attempt.completed) return;
    const grid = buildEmojiGrid(daily.attempt.guesses, daily.maxAttempts);
    const scoreText = daily.attempt.solved
      ? `${daily.attempt.attemptsUsed}/${daily.maxAttempts} 🔥`
      : `X/${daily.maxAttempts} 🎬`;
    const streakLine =
      daily.stats.currentStreak > 0 ? `  Streak: ${daily.stats.currentStreak}d` : "";
    const text = `🎬 CineBridge Daily #${daily.puzzleNumber} — ${scoreText}\n${grid}${streakLine}\nhttps://cinebridge-delta.vercel.app/daily`;

    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: `CineBridge Daily #${daily.puzzleNumber}`, text });
        showToast("Shared your spoiler-free grid!");
        return;
      }
    } catch {
      // Fallback to clipboard
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      showToast("Spoiler-free result copied to clipboard!");
      window.setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      showToast("Could not copy result.");
    }
  };

  const handleAddToWatchlist = async (titleId: string) => {
    if (!account) {
      showToast("Sign in to add movies to your Watchlist.");
      return;
    }
    setAddingWatchlist(true);
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setWatchlistedIds((prev) => new Set(prev).add(titleId));
      showToast("Added to your Watchlist!");
    } catch {
      showToast("Could not update Watchlist.");
    } finally {
      setAddingWatchlist(false);
    }
  };

  const posterSrc = optimizePosterUrl(activeGame?.posterUrl, "w500");

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Header Hero */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#191224] via-[#0d111b] to-[#1a1308] p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
                <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                CineBridge Daily {daily ? `#${daily.puzzleNumber}` : ""}
              </span>
              {daily && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-300">
                  <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  Next film in {countdown}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              Guess Today&apos;s Mystery Film
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              5 progressive clues, 1 blurred poster that sharpens with every guess. Solve in as few
              clues as possible, keep your daily streak alive, and share your spoiler-free grid!
            </p>
          </div>

          {/* Live Streak & Stats Pills */}
          <div className="grid grid-cols-3 gap-2.5 sm:w-auto">
            <div className="rounded-2xl border border-amber-400/30 bg-black/40 px-4 py-3 text-center">
              <div className="flex items-center justify-center gap-1 text-amber-300">
                <Flame className="h-4 w-4" aria-hidden="true" />
                <span className="text-xl font-black text-white">
                  {mode === "daily" ? (daily?.stats.currentStreak ?? 0) : practiceStreak}
                </span>
              </div>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {mode === "daily" ? "Streak" : "Practice Run"}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-center">
              <div className="flex items-center justify-center gap-1 text-emerald-300">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                <span className="text-xl font-black text-white">
                  {daily?.stats.bestStreak ?? 0}
                </span>
              </div>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Best Streak
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-center">
              <span className="text-xl font-black text-white">{daily?.stats.winRate ?? 0}%</span>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Win Rate
              </p>
            </div>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setMode("daily")}
            className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
              mode === "daily"
                ? "bg-amber-400 text-slate-950"
                : "border border-white/10 bg-[#080b12] text-slate-300 hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Today&apos;s Daily {daily ? `#${daily.puzzleNumber}` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("random");
              void startPracticeRound("random", practiceSeenIds);
            }}
            className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
              mode === "random"
                ? "bg-amber-400 text-slate-950"
                : "border border-white/10 bg-[#080b12] text-slate-300 hover:text-white"
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Endless Practice
          </button>
          {account && (
            <button
              type="button"
              onClick={() => {
                setMode("watched");
                void startPracticeRound("watched", practiceSeenIds);
              }}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
                mode === "watched"
                  ? "bg-amber-400 text-slate-950"
                  : "border border-white/10 bg-[#080b12] text-slate-300 hover:text-white"
              }`}
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              From My Watched Films
            </button>
          )}
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-amber-400/40 bg-[#121725] px-4 py-2.5 text-xs font-bold text-amber-100 shadow-2xl sm:bottom-6"
        >
          {toast}
        </div>
      )}

      {/* Main Arena Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left / Center: Game Stage */}
        <section className="space-y-5 lg:col-span-8">
          {(mode === "daily" && loadingDaily) || (mode !== "daily" && loadingPractice) ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-24 text-xs text-slate-400">
              <Loader2 className="mb-2 h-7 w-7 animate-spin text-amber-400" aria-hidden="true" />
              Loading mystery reel…
            </div>
          ) : !activeGame ? (
            <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-10 text-center text-sm text-slate-400">
              Could not load today&apos;s film puzzle. Please refresh!
            </div>
          ) : (
            <>
              {/* Poster + Clues Card */}
              <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
                  {/* Blurred Mystery Poster Frame */}
                  <div className="flex flex-col items-center md:col-span-5">
                    <div className="relative aspect-[2/3] w-full max-w-[250px] overflow-hidden rounded-2xl border-2 border-amber-400/30 bg-[#070a11] shadow-2xl">
                      {posterSrc ? (
                        <img
                          src={posterSrc}
                          alt={
                            activeGame.completed && activeGame.answer
                              ? activeGame.answer.canonicalTitle
                              : "Mystery movie poster"
                          }
                          style={{
                            filter: `blur(${activeGame.blurLevel}px)`,
                            transform: activeGame.blurLevel > 0 ? "scale(1.14)" : "scale(1)",
                          }}
                          className="h-full w-full object-cover transition-all duration-700"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Film className="h-12 w-12" aria-hidden="true" />
                        </div>
                      )}

                      {!activeGame.completed && (
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent px-3 py-2.5 text-center">
                          <span className="rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                            Clue {Math.min(5, activeGame.attemptsUsed + 1)} of{" "}
                            {activeGame.maxAttempts}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Attempt Dots */}
                    <div className="mt-4 flex items-center gap-2">
                      {Array.from({ length: activeGame.maxAttempts }).map((_, i) => {
                        const g = activeGame.guesses[i];
                        return (
                          <div
                            key={i}
                            className={`flex h-8 w-8 items-center justify-center rounded-xl border text-xs font-black transition ${
                              !g
                                ? "border-white/15 bg-[#080b12] text-slate-600"
                                : g.correct
                                  ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                                  : g.skipped
                                    ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
                                    : "border-rose-400/45 bg-rose-500/20 text-rose-200"
                            }`}
                          >
                            {!g ? i + 1 : g.correct ? "✓" : g.skipped ? "→" : "✕"}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 5 Progressive Clues Column */}
                  <div className="space-y-2.5 md:col-span-7">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                        Progressive Clues
                      </h2>
                      <span className="text-[11px] text-slate-400">
                        {activeGame.maxAttempts - activeGame.attemptsUsed} guesses left
                      </span>
                    </div>

                    {activeGame.clues.map((clue) => (
                      <div
                        key={clue.level}
                        className={`rounded-2xl border p-3 transition ${
                          clue.unlocked
                            ? "border-amber-400/25 bg-[#121726]"
                            : "border-white/[0.06] bg-[#080b12]/70 opacity-65"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-white">
                            Clue {clue.level} · {clue.title}
                          </span>
                          {!clue.unlocked && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Locked
                            </span>
                          )}
                        </div>
                        {clue.unlocked && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {clue.items.map((item, idx) => (
                              <span
                                key={idx}
                                className={`rounded-lg px-2 py-0.5 text-xs ${
                                  clue.level === 5
                                    ? "bg-transparent px-0 leading-relaxed text-slate-200"
                                    : "border border-white/10 bg-white/[0.05] font-semibold text-amber-100"
                                }`}
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Guess Input Bar (Active Game) */}
                {!activeGame.completed && (
                  <div className="mt-6 border-t border-white/10 pt-5">
                    <div ref={inputWrapRef} className="relative flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <Search
                          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={query}
                          onChange={(e) => {
                            setQuery(e.target.value);
                            setSelectedOption(null);
                          }}
                          onFocus={() => {
                            if (suggestions.length > 0) setDropdownOpen(true);
                          }}
                          onKeyDown={(e) => {
                            if (dropdownOpen && suggestions.length > 0) {
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                setHighlightedIdx((i) => Math.min(suggestions.length - 1, i + 1));
                                return;
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                setHighlightedIdx((i) => Math.max(0, i - 1));
                                return;
                              }
                              if (e.key === "Enter") {
                                e.preventDefault();
                                const pick = suggestions[highlightedIdx];
                                if (pick) {
                                  setSelectedOption(pick);
                                  setQuery(
                                    `${pick.canonicalTitle}${pick.releaseYear ? ` (${pick.releaseYear})` : ""}`,
                                  );
                                  setDropdownOpen(false);
                                }
                                return;
                              }
                            } else if (e.key === "Enter" && (selectedOption || query.trim())) {
                              e.preventDefault();
                              void handleSubmitGuess(false);
                            }
                          }}
                          placeholder="Type a movie title (e.g. Interstellar, Inception)…"
                          className="w-full rounded-2xl border border-white/15 bg-[#080b12] py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                        />

                        {dropdownOpen && suggestions.length > 0 && (
                          <div className="absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 overflow-y-auto rounded-2xl border border-white/15 bg-[#0f1422] p-1.5 shadow-2xl">
                            {suggestions.map((item, idx) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setSelectedOption(item);
                                  setQuery(
                                    `${item.canonicalTitle}${item.releaseYear ? ` (${item.releaseYear})` : ""}`,
                                  );
                                  setDropdownOpen(false);
                                }}
                                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                                  idx === highlightedIdx
                                    ? "bg-amber-400/20 text-amber-100"
                                    : "text-slate-200 hover:bg-white/5"
                                }`}
                              >
                                <span className="font-bold">{item.canonicalTitle}</span>
                                {item.releaseYear && (
                                  <span className="font-mono text-[11px] text-slate-400">
                                    {item.releaseYear}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={submitting || (!selectedOption && !query.trim())}
                          onClick={() => void handleSubmitGuess(false)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-5 py-3 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-45 sm:flex-none"
                        >
                          {submitting ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          )}
                          Submit Guess
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleSubmitGuess(true)}
                          className="inline-flex items-center justify-center gap-1 rounded-2xl border border-white/15 bg-[#121725] px-4 py-3 text-xs font-bold text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200 disabled:opacity-45"
                        >
                          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                          Skip
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Guess History Pills */}
                {activeGame.guesses.length > 0 && (
                  <div className="mt-4 space-y-1.5">
                    {activeGame.guesses.map((g, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                          g.correct
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                            : g.skipped
                              ? "border-amber-400/25 bg-amber-500/10 text-amber-200"
                              : "border-rose-400/30 bg-rose-500/10 text-rose-200"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 font-bold">
                          {g.correct ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                          ) : g.skipped ? (
                            <SkipForward className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-4 w-4 text-rose-300" aria-hidden="true" />
                          )}
                          {g.label}
                        </span>
                        <span className="font-mono text-[10px] uppercase opacity-75">
                          Guess #{idx + 1}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Completed / Victory Reveal Banner */}
              {activeGame.completed && activeGame.answer && (
                <div
                  className={`rounded-3xl border p-5 sm:p-6 ${
                    activeGame.solved
                      ? "border-emerald-400/40 bg-gradient-to-br from-emerald-950/40 via-[#0d111b] to-amber-950/25"
                      : "border-amber-400/35 bg-gradient-to-br from-rose-950/30 via-[#0d111b] to-[#0d111b]"
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <p
                        className={`text-xs font-extrabold uppercase tracking-wider ${
                          activeGame.solved ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {activeGame.solved
                          ? `🎉 Solved in ${activeGame.attemptsUsed}/${activeGame.maxAttempts} clues!`
                          : "Nice try! Today's mystery film was:"}
                      </p>
                      <h2 className="mt-1 text-2xl font-black text-white">
                        {activeGame.answer.canonicalTitle}
                        {activeGame.answer.releaseYear ? ` (${activeGame.answer.releaseYear})` : ""}
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        {activeGame.answer.directors.length > 0
                          ? `Dir. ${activeGame.answer.directors.join(", ")} · `
                          : ""}
                        {activeGame.answer.genres.join(" / ")}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {mode === "daily" ? (
                        <button
                          type="button"
                          onClick={() => void handleShareResult()}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-300"
                        >
                          {copiedShare ? (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Share2 className="h-4 w-4" aria-hidden="true" />
                          )}
                          {copiedShare ? "Copied Grid!" : "Share Spoiler-Free Grid"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void startPracticeRound(mode, practiceSeenIds)}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          Next Mystery Film →
                        </button>
                      )}

                      <Link
                        href={`/titles/${activeGame.answer.id}`}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:border-amber-400/45"
                      >
                        View Title Page
                      </Link>

                      <button
                        type="button"
                        disabled={addingWatchlist || watchlistedIds.has(activeGame.answer.id)}
                        onClick={() => void handleAddToWatchlist(activeGame.answer!.id)}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400/45 disabled:opacity-60"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        {watchlistedIds.has(activeGame.answer.id) ? "Watchlisted ✓" : "Watchlist"}
                      </button>
                    </div>
                  </div>

                  {!account && mode === "daily" && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs">
                      <span className="text-amber-100">
                        Sign in now to save today&apos;s solve, unlock your{" "}
                        <strong>Daily Cinephile</strong> Passport badge, and join the Leaderboard!
                      </span>
                      <Link
                        href="/login"
                        className="rounded-xl bg-amber-400 px-3 py-1.5 font-extrabold text-slate-950"
                      >
                        Sign in to Save Streak
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {/* Right Sidebar: Community Pulse + Today's Leaderboard */}
        <aside className="space-y-5 lg:col-span-4">
          {/* Today's Community Solve Stats */}
          {daily && (
            <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Daily #{daily.puzzleNumber} Global Pulse
              </h2>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl border border-white/[0.07] bg-[#080b12] p-2.5">
                  <p className="text-lg font-black text-white">
                    {daily.communityStats.totalPlayers}
                  </p>
                  <p className="text-[10px] text-slate-400">Players</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-[#080b12] p-2.5">
                  <p className="text-lg font-black text-emerald-300">
                    {daily.communityStats.solveRate}%
                  </p>
                  <p className="text-[10px] text-slate-400">Solved</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-[#080b12] p-2.5">
                  <p className="text-lg font-black text-amber-300">
                    {daily.communityStats.avgAttempts ?? "—"}
                  </p>
                  <p className="text-[10px] text-slate-400">Avg Clues</p>
                </div>
              </div>
            </div>
          )}

          {/* Live Daily Leaderboard */}
          <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-white">Today&apos;s Solvers</h2>
              </div>
              <div className="flex rounded-xl border border-white/10 bg-[#080b12] p-0.5">
                <button
                  type="button"
                  onClick={() => setLbScope("global")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    lbScope === "global"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Global
                </button>
                <button
                  type="button"
                  onClick={() => setLbScope("friends")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    lbScope === "friends"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Users className="h-3 w-3" aria-hidden="true" />
                  Friends
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {leaderboard.length > 0 ? (
                leaderboard.map((entry) => (
                  <Link
                    key={`${entry.rank}-${entry.username}`}
                    href={`/u/${entry.username}`}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3 transition ${
                      entry.isViewer
                        ? "border-amber-400/45 bg-amber-500/10"
                        : "border-white/[0.07] bg-[#080b12] hover:border-white/20"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                          entry.rank === 1
                            ? "bg-amber-400 text-slate-950"
                            : entry.rank === 2
                              ? "bg-slate-300 text-slate-950"
                              : entry.rank === 3
                                ? "bg-orange-400 text-slate-950"
                                : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-white">
                          {entry.displayName}
                          {entry.isViewer && (
                            <span className="ml-1 text-[10px] text-amber-300">(You)</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] tracking-widest">{entry.grid}</p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-black text-white">
                        {entry.solved ? `${entry.attemptsUsed}/5` : "X/5"}
                      </p>
                      {entry.durationSec !== null && (
                        <p className="text-[10px] text-slate-500">{entry.durationSec}s</p>
                      )}
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                  <Gamepad2 className="mx-auto mb-2 h-6 w-6 text-amber-300/70" aria-hidden="true" />
                  {lbScope === "friends"
                    ? "None of your followed friends have finished today's film yet — set the pace!"
                    : "Be the very first cinephile on today's leaderboard!"}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
