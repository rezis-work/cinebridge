"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Award,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Crown,
  Download,
  Film,
  Grid3X3,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "@/components/auth-provider";

interface BingoStampDto {
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
  rating: number | null;
  source: "MANUAL" | "AUTO";
}

interface BingoSquareDto {
  index: number;
  key: string;
  title: string;
  hint: string;
  emoji: string;
  isFreeSpace: boolean;
  completed: boolean;
  stamp: BingoStampDto | null;
}

interface WinningLineDto {
  id: string;
  label: string;
  indices: number[];
}

interface BingoBoardResponse {
  isOwner: boolean;
  subject: { username: string; displayName: string } | null;
  scope: "2026" | "all";
  year: number;
  squares: BingoSquareDto[];
  completedCount: number;
  totalSquares: number;
  bingoLines: number;
  winningLines: WinningLineDto[];
  isBlackout: boolean;
  passportBadgeUnlocked: boolean;
}

interface SuggestionItem {
  id: string;
  canonicalTitle: string;
  type: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  genres: string[];
  viewerStatus: string | null;
}

interface BingoLeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  completedCount: number;
  bingoLines: number;
  isBlackout: boolean;
  isViewer: boolean;
}

interface QuickSearchTitle {
  id: string;
  label: string;
  subtitle: string;
  imageUrl: string | null;
}

const BINGO_LETTERS = ["B", "I", "N", "G", "O"] as const;

function CinemaBingoContent() {
  const { account } = useAuth();
  const searchParams = useSearchParams();
  const userParam = searchParams.get("user");

  const [scope, setScope] = useState<"all" | "2026">("all");
  const [board, setBoard] = useState<BingoBoardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeSquare, setActiveSquare] = useState<BingoSquareDto | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [manualQuery, setManualQuery] = useState("");
  const [manualMatches, setManualMatches] = useState<QuickSearchTitle[]>([]);
  const [stampingBusy, setStampingBusy] = useState(false);

  const [lbScope, setLbScope] = useState<"global" | "friends">("global");
  const [leaderboard, setLeaderboard] = useState<BingoLeaderboardEntry[]>([]);
  const [watchlistedIds, setWatchlistedIds] = useState<Set<string>>(new Set());
  const [exportingPng, setExportingPng] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const loadBoard = useCallback(
    async (sc: "all" | "2026") => {
      setLoading(true);
      try {
        const qs = `scope=${sc}${userParam ? `&username=${encodeURIComponent(userParam)}` : ""}`;
        const res = await apiRequest<BingoBoardResponse>(`/v1/bingo/board?${qs}`);
        setBoard(res);
      } catch {
        setBoard(null);
      } finally {
        setLoading(false);
      }
    },
    [userParam],
  );

  const loadLeaderboard = useCallback(async (sc: "global" | "friends") => {
    try {
      const res = await apiRequest<{ entries: BingoLeaderboardEntry[] }>(
        `/v1/bingo/leaderboard?scope=${sc}&limit=15`,
      );
      setLeaderboard(res.entries ?? []);
    } catch {
      setLeaderboard([]);
    }
  }, []);

  useEffect(() => {
    void loadBoard(scope);
  }, [scope, account?.user.id, loadBoard]);

  useEffect(() => {
    void loadLeaderboard(lbScope);
  }, [lbScope, loadLeaderboard]);

  const openSquareModal = async (sq: BingoSquareDto) => {
    setActiveSquare(sq);
    setManualQuery("");
    setManualMatches([]);
    setLoadingSuggestions(true);
    try {
      const res = await apiRequest<{ suggestions: SuggestionItem[] }>(
        `/v1/bingo/squares/${sq.key}/suggestions`,
      );
      setSuggestions(res.suggestions ?? []);
    } catch {
      setSuggestions([]);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  // Lock body scroll & close on Escape when inspector modal is open
  useEffect(() => {
    if (!activeSquare) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveSquare(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [activeSquare]);

  // Debounced manual title search inside square modal
  useEffect(() => {
    const q = manualQuery.trim();
    if (q.length < 2) {
      setManualMatches([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ items: QuickSearchTitle[] }>(
          `/v1/connections/search?kind=TITLE&q=${encodeURIComponent(q)}`,
        );
        setManualMatches(res.items ?? []);
      } catch {
        setManualMatches([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [manualQuery]);

  const handleStampSquare = async (
    squareKey: string,
    titleId: string | null,
    markWatched = false,
  ) => {
    if (!account) {
      showToast("Sign in to stamp squares and unlock your Bingo Champion badge!");
      return;
    }
    setStampingBusy(true);
    try {
      const updated = await apiRequest<BingoBoardResponse>("/v1/bingo/stamp", {
        method: "POST",
        body: JSON.stringify({ squareKey, titleId, scope, markWatched }),
      });
      setBoard((prev) => ({
        ...updated,
        subject: prev?.subject ?? updated.subject,
      }));
      const refreshedSq = updated.squares.find((s) => s.key === squareKey) ?? null;
      setActiveSquare(refreshedSq);
      void loadLeaderboard(lbScope);
      showToast(
        titleId
          ? updated.bingoLines > (board?.bingoLines ?? 0)
            ? `🎉 BINGO! You just completed Bingo Line #${updated.bingoLines}!`
            : "Square stamped!"
          : "Reset square to auto-match.",
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not stamp square.");
    } finally {
      setStampingBusy(false);
    }
  };

  const handleAddToWatchlist = async (titleId: string, titleName: string) => {
    if (!account) {
      showToast("Sign in to add titles to your Watchlist.");
      return;
    }
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setWatchlistedIds((prev) => new Set(prev).add(titleId));
      showToast(`Added "${titleName}" to Watchlist!`);
    } catch {
      showToast("Could not update Watchlist.");
    }
  };

  const winningSquareSet = useMemo(() => {
    const s = new Set<number>();
    for (const line of board?.winningLines ?? []) {
      for (const idx of line.indices) s.add(idx);
    }
    return s;
  }, [board]);

  const exportBingoPng = async () => {
    if (!board) return;
    setExportingPng(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 1480;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const bg = ctx.createLinearGradient(0, 0, 1200, 1480);
      bg.addColorStop(0, "#171126");
      bg.addColorStop(0.5, "#090c15");
      bg.addColorStop(1, "#1e1408");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1200, 1480);

      // Header
      ctx.fillStyle = "#fbbf24";
      ctx.font = "900 32px system-ui, -apple-system, sans-serif";
      ctx.fillText("CINEBRIDGE · 5×5 CINEMA BINGO", 64, 82);

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 50px system-ui, -apple-system, sans-serif";
      const ownerLabel = board.subject ? `${board.subject.displayName}'s Board` : "2026 Cinema Bingo";
      ctx.fillText(ownerLabel.slice(0, 28), 64, 146);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 26px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${board.completedCount}/25 Squares  ·  ${board.bingoLines} Bingo ${board.bingoLines === 1 ? "Line" : "Lines"}${board.isBlackout ? "  ·  BLACKOUT 🏆" : ""}`,
        64,
        192,
      );

      // B I N G O column header
      const gridLeft = 64;
      const gridTop = 260;
      const gap = 16;
      const cellW = (1200 - 128 - gap * 4) / 5;
      const cellH = 212;

      BINGO_LETTERS.forEach((letter, col) => {
        const cx = gridLeft + col * (cellW + gap) + cellW / 2;
        ctx.fillStyle = "#fbbf24";
        ctx.font = "900 42px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(letter, cx, gridTop - 16);
      });
      ctx.textAlign = "left";

      // Draw 25 tiles
      for (const sq of board.squares) {
        const row = Math.floor(sq.index / 5);
        const col = sq.index % 5;
        const x = gridLeft + col * (cellW + gap);
        const y = gridTop + row * (cellH + gap);
        const inWinLine = winningSquareSet.has(sq.index);

        ctx.fillStyle = sq.completed
          ? inWinLine
            ? "rgba(251, 191, 36, 0.24)"
            : "rgba(16, 185, 129, 0.16)"
          : "rgba(255, 255, 255, 0.04)";
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 20);
        ctx.fill();

        ctx.strokeStyle = inWinLine
          ? "#fbbf24"
          : sq.completed
            ? "rgba(52, 211, 153, 0.6)"
            : "rgba(255, 255, 255, 0.12)";
        ctx.lineWidth = inWinLine ? 3.5 : 1.5;
        ctx.stroke();

        // Emoji + Check
        ctx.font = "34px system-ui, -apple-system, sans-serif";
        ctx.fillText(sq.emoji, x + 16, y + 48);
        if (sq.completed) {
          ctx.fillStyle = inWinLine ? "#fbbf24" : "#34d399";
          ctx.font = "900 26px system-ui, -apple-system, sans-serif";
          ctx.fillText("✓", x + cellW - 36, y + 42);
        }

        // Square label
        ctx.fillStyle = sq.completed ? "#fde68a" : "#94a3b8";
        ctx.font = "800 18px system-ui, -apple-system, sans-serif";
        ctx.fillText(sq.title.slice(0, 18), x + 16, y + 92);

        // Movie title if stamped
        if (sq.stamp) {
          ctx.fillStyle = "#ffffff";
          ctx.font = "800 20px system-ui, -apple-system, sans-serif";
          const words = sq.stamp.canonicalTitle.split(" ");
          let l1 = "";
          let l2 = "";
          for (const w of words) {
            if ((l1 + " " + w).trim().length <= 15) l1 = (l1 + " " + w).trim();
            else if ((l2 + " " + w).trim().length <= 15) l2 = (l2 + " " + w).trim();
          }
          ctx.fillText(l1, x + 16, y + 136);
          if (l2) ctx.fillText(l2, x + 16, y + 162);
          if (sq.stamp.releaseYear) {
            ctx.fillStyle = "#94a3b8";
            ctx.font = "600 16px system-ui, -apple-system, sans-serif";
            ctx.fillText(String(sq.stamp.releaseYear), x + 16, y + 190);
          }
        } else if (sq.isFreeSpace && sq.completed) {
          ctx.fillStyle = "#fcd34d";
          ctx.font = "800 18px system-ui, -apple-system, sans-serif";
          ctx.fillText("FREE SPACE", x + 16, y + 144);
        } else {
          ctx.fillStyle = "#475569";
          ctx.font = "600 16px system-ui, -apple-system, sans-serif";
          ctx.fillText("Unstamped", x + 16, y + 146);
        }
      }

      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 26px system-ui, -apple-system, sans-serif";
      ctx.fillText("cinebridge-delta.vercel.app/bingo", 64, 1432);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cinebridge-bingo-${scope}.png`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Saved 5×5 Cinema Bingo PNG!");
    } catch {
      showToast("Could not export Bingo PNG.");
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Header Hero */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#1b1228] via-[#0d111b] to-[#1d1408] p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
                <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
                5×5 Cinema Bingo Challenge
              </span>
              {board?.passportBadgeUnlocked && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  {board.isBlackout
                    ? "Bingo Blackout Legend!"
                    : board.bingoLines >= 3
                      ? "Bingo Champion Unlocked"
                      : "Cinema Bingo Winner Unlocked"}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              {board?.subject && !board.isOwner
                ? `${board.subject.displayName}'s Film Bingo`
                : "Interactive 5×5 Film Bingo Board"}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Every square auto-stamps with movie posters from your CineBridge Watch History &amp;
              Cinema Diary. Click any square to discover eligible films, swap posters, complete
              Bingo lines, and unlock the <strong>Bingo Champion</strong> Passport badge!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl border border-white/10 bg-black/40 p-1">
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                  scope === "all"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                All-Time
              </button>
              <button
                type="button"
                onClick={() => setScope("2026")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                  scope === "2026"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                2026 Only
              </button>
            </div>

            <button
              type="button"
              disabled={exportingPng || !board}
              onClick={() => void exportBingoPng()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-300 disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exportingPng ? "Exporting…" : "Export 5×5 PNG"}
            </button>
          </div>
        </div>

        {/* KPI Bar */}
        {board && (
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/10 pt-5">
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Squares Stamped
              </p>
              <p className="mt-1 text-2xl font-black text-amber-300">
                {board.completedCount}
                <span className="ml-1 text-xs font-semibold text-slate-400">/ 25</span>
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Bingo Lines
              </p>
              <p className="mt-1 text-2xl font-black text-emerald-300">
                {board.bingoLines}
                <span className="ml-1 text-xs font-semibold text-slate-400">/ 12</span>
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Winning Lines
              </p>
              <p className="mt-1 truncate text-xs font-extrabold text-white sm:text-sm">
                {board.winningLines.length > 0
                  ? board.winningLines.map((l) => l.label).join(" · ")
                  : "Complete any 5 in a row!"}
              </p>
            </div>
          </div>
        )}
      </header>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-[130] -translate-x-1/2 rounded-2xl border border-amber-400/40 bg-[#121725] px-4 py-2.5 text-xs font-bold text-amber-100 shadow-2xl sm:bottom-6"
        >
          {toast}
        </div>
      )}

      {/* Main Split: 5x5 Board (Left) + Leaderboard (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-8">
          <div className="rounded-3xl border border-white/10 bg-[#0a0e18] p-3 sm:p-5">
            {/* B I N G O Marquee Header */}
            <div className="mb-2.5 grid grid-cols-5 gap-2 sm:gap-3">
              {BINGO_LETTERS.map((letter) => (
                <div
                  key={letter}
                  className="rounded-xl border border-amber-400/25 bg-gradient-to-b from-amber-400/15 to-transparent py-1.5 text-center text-base font-black tracking-widest text-amber-300 sm:text-xl"
                >
                  {letter}
                </div>
              ))}
            </div>

            {loading || !board ? (
              <div className="flex items-center justify-center py-28 text-xs text-slate-400">
                <Loader2 className="mr-2 h-6 w-6 animate-spin text-amber-400" aria-hidden="true" />
                Auto-stamping your Cinema Bingo board…
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-2 sm:gap-3">
                {board.squares.map((sq) => {
                  const poster = optimizePosterUrl(sq.stamp?.posterUrl, "w342");
                  const inWinningLine = winningSquareSet.has(sq.index);

                  return (
                    <button
                      key={sq.key}
                      type="button"
                      onClick={() => void openSquareModal(sq)}
                      className={`group relative aspect-[3/4] overflow-hidden rounded-xl border-2 text-left transition duration-200 hover:-translate-y-0.5 sm:rounded-2xl ${
                        inWinningLine
                          ? "border-amber-400 shadow-lg shadow-amber-500/25"
                          : sq.completed
                            ? "border-emerald-400/60 shadow-md shadow-emerald-500/10"
                            : "border-white/10 bg-[#101522] hover:border-amber-400/50"
                      }`}
                    >
                      {/* Background Poster if stamped */}
                      {poster ? (
                        <>
                          <img
                            src={poster}
                            alt={sq.stamp?.canonicalTitle ?? sq.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/25" />
                        </>
                      ) : sq.isFreeSpace ? (
                        <div className="absolute inset-0 bg-gradient-to-br from-amber-500/25 via-[#181229] to-[#0a0d16]" />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-b from-[#131929] to-[#0a0e18]" />
                      )}

                      {/* Top Badges */}
                      <div className="relative flex items-start justify-between p-1.5 sm:p-2">
                        <span className="text-sm sm:text-base">{sq.emoji}</span>
                        {sq.completed && (
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black shadow ${
                              inWinningLine
                                ? "bg-amber-400 text-slate-950"
                                : "bg-emerald-400 text-slate-950"
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                          </span>
                        )}
                      </div>

                      {/* Bottom Content */}
                      <div className="absolute inset-x-0 bottom-0 p-1.5 sm:p-2.5">
                        <p
                          className={`line-clamp-2 text-[9px] font-extrabold leading-tight sm:text-[11px] ${
                            inWinningLine
                              ? "text-amber-200"
                              : sq.completed
                                ? "text-emerald-200"
                                : "text-slate-200"
                          }`}
                        >
                          {sq.title}
                        </p>
                        {sq.stamp ? (
                          <p className="mt-0.5 truncate text-[8px] font-bold text-white/90 sm:text-[10px]">
                            {sq.stamp.canonicalTitle}
                          </p>
                        ) : sq.isFreeSpace && sq.completed ? (
                          <p className="mt-0.5 text-[8px] font-bold text-amber-300 sm:text-[10px]">
                            Free Space
                          </p>
                        ) : (
                          <p className="mt-0.5 hidden text-[9px] text-slate-500 group-hover:text-amber-300 sm:block">
                            Tap to unlock →
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {!account && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs">
                <span className="text-amber-100">
                  Sign in to auto-fill all 25 squares with posters from your Watch History &amp;
                  Cinema Diary!
                </span>
                <Link
                  href="/login"
                  className="rounded-xl bg-amber-400 px-3.5 py-1.5 font-extrabold text-slate-950"
                >
                  Sign in to Play
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* Right Sidebar: Bingo Leaderboard */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-white">Bingo Leaderboard</h2>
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
                    key={entry.userId}
                    href={`/bingo?user=${entry.username}`}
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
                        <p className="text-[10px] text-slate-400">@{entry.username}</p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-black text-amber-300">
                        {entry.isBlackout
                          ? "BLACKOUT 🏆"
                          : `${entry.bingoLines} ${entry.bingoLines === 1 ? "Bingo" : "Bingos"}`}
                      </p>
                      <p className="text-[10px] text-slate-500">{entry.completedCount}/25 sq.</p>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                  <Trophy className="mx-auto mb-2 h-6 w-6 text-amber-300/70" aria-hidden="true" />
                  Watch films &amp; stamp squares to top the Cinema Bingo leaderboard!
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Portal-Rendered Square Inspector Modal */}
      {mounted &&
        activeSquare &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeSquare.title}
            className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          >
            <div
              aria-hidden="true"
              onClick={() => setActiveSquare(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <div className="relative z-10 flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0c101a] shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
                <div>
                  <span className="text-lg">{activeSquare.emoji}</span>
                  <h2 className="mt-1 text-lg font-extrabold text-white">{activeSquare.title}</h2>
                  <p className="text-xs text-slate-400">{activeSquare.hint}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSquare(null)}
                  aria-label="Close square inspector"
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {/* Currently Stamped Movie */}
                {activeSquare.stamp && (
                  <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-400/35 bg-emerald-950/25 p-3.5">
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl bg-[#080b12]">
                      {activeSquare.stamp.posterUrl ? (
                        <img
                          src={optimizePosterUrl(activeSquare.stamp.posterUrl, "w185") ?? ""}
                          alt={activeSquare.stamp.canonicalTitle}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Film className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {activeSquare.stamp.source === "MANUAL" ? "Pinned Stamp" : "Auto-Matched"}
                      </span>
                      <Link
                        href={`/titles/${activeSquare.stamp.titleId}`}
                        onClick={() => setActiveSquare(null)}
                        className="mt-1 block truncate text-sm font-extrabold text-white hover:text-amber-300"
                      >
                        {activeSquare.stamp.canonicalTitle}
                        {activeSquare.stamp.releaseYear
                          ? ` (${activeSquare.stamp.releaseYear})`
                          : ""}
                      </Link>
                      {activeSquare.stamp.rating && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-amber-300">
                          <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                          {activeSquare.stamp.rating}★
                        </p>
                      )}
                    </div>
                    {board?.isOwner && activeSquare.stamp.source === "MANUAL" && (
                      <button
                        type="button"
                        disabled={stampingBusy}
                        onClick={() => void handleStampSquare(activeSquare.key, null)}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Auto
                      </button>
                    )}
                  </div>
                )}

                {/* Manual Movie Search to Pin/Swap Any Film */}
                {board?.isOwner && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Pin / Swap With Any Movie in Catalog
                    </p>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={manualQuery}
                        onChange={(e) => setManualQuery(e.target.value)}
                        placeholder="Search a movie to stamp this square…"
                        className="w-full rounded-xl border border-white/15 bg-[#080b12] py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    {manualMatches.length > 0 && (
                      <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#080b12] p-1.5">
                        {manualMatches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={stampingBusy}
                            onClick={() => void handleStampSquare(activeSquare.key, m.id, true)}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-amber-400/20 hover:text-amber-100"
                          >
                            <span className="truncate font-bold">
                              {m.label} {m.subtitle ? `(${m.subtitle})` : ""}
                            </span>
                            <span className="shrink-0 text-[10px] font-extrabold text-amber-300">
                              Stamp ✓
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Eligible Movies That Unlock This Square */}
                <div>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Eligible Films For This Square
                  </p>
                  {loadingSuggestions ? (
                    <div className="flex items-center justify-center py-8 text-xs text-slate-400">
                      <Loader2
                        className="mr-2 h-4 w-4 animate-spin text-amber-400"
                        aria-hidden="true"
                      />
                      Finding matching movies…
                    </div>
                  ) : suggestions.length > 0 ? (
                    <div className="space-y-2">
                      {suggestions.map((film) => {
                        const poster = optimizePosterUrl(film.posterUrl, "w185");
                        const inWl =
                          film.viewerStatus === "WATCH_LATER" || watchlistedIds.has(film.id);
                        return (
                          <div
                            key={film.id}
                            className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#080b12] p-2.5"
                          >
                            <Link
                              href={`/titles/${film.id}`}
                              onClick={() => setActiveSquare(null)}
                              className="h-12 w-8 shrink-0 overflow-hidden rounded-lg bg-[#121725]"
                            >
                              {poster ? (
                                <img
                                  src={poster}
                                  alt={film.canonicalTitle}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-600">
                                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                                </div>
                              )}
                            </Link>
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/titles/${film.id}`}
                                onClick={() => setActiveSquare(null)}
                                className="block truncate text-xs font-extrabold text-white hover:text-amber-300"
                              >
                                {film.canonicalTitle}
                              </Link>
                              <p className="truncate text-[10px] text-slate-400">
                                {film.releaseYear ?? ""}
                                {film.runtimeMinutes ? ` · ${film.runtimeMinutes}m` : ""}
                                {film.genres.length > 0 ? ` · ${film.genres.join(", ")}` : ""}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {board?.isOwner && (
                                <button
                                  type="button"
                                  disabled={stampingBusy}
                                  onClick={() =>
                                    void handleStampSquare(activeSquare.key, film.id, true)
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-2.5 py-1.5 text-[10px] font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                                >
                                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                                  Seen · Stamp
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={inWl}
                                onClick={() =>
                                  void handleAddToWatchlist(film.id, film.canonicalTitle)
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 hover:border-amber-400/45 disabled:opacity-55"
                              >
                                <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
                                {inWl ? "Saved" : "Watchlist"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-400">
                      Use the search box above to stamp any film from our catalog!
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default function CinemaBingoPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center text-xs text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
          Loading 5×5 Cinema Bingo…
        </div>
      }
    >
      <CinemaBingoContent />
    </Suspense>
  );
}
