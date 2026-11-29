"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Crown,
  Flame,
  Loader2,
  Lock,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "@/components/auth-provider";

interface MarketOption {
  index: number;
  label: string;
  sublabel: string | null;
  picksCount: number;
  percent: number;
}

interface PredictionMarketDto {
  id: string;
  slug: string;
  category: "AWARDS" | "BOX_OFFICE" | "RATINGS";
  season: string;
  title: string;
  subtitle: string | null;
  posterUrl: string | null;
  status: "OPEN" | "LOCKED" | "RESOLVED";
  correctOptionIndex: number | null;
  pointsBase: number;
  closesAt: string;
  totalPicks: number;
  options: MarketOption[];
  viewerPick: {
    optionIndex: number;
    confidence: number;
    pointsAwarded: number | null;
  } | null;
}

interface MarketsResponse {
  season: string;
  maxBoosts: number;
  activeBoostsUsed: number;
  totalViewerPicks: number;
  passportBadgeUnlocked: boolean;
  markets: PredictionMarketDto[];
}

interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarAssetKey: string | null;
  accentTheme: string;
  picksCount: number;
  doubleLocks: number;
  points: number;
  potentialPoints: number;
  tierLabel: string;
  tierColor: string;
  isViewer: boolean;
}

interface LeaderboardResponse {
  scope: "global" | "friends";
  season: string;
  entries: LeaderboardEntry[];
  viewerRank: number | null;
  totalPredictors: number;
}

const CATEGORY_META = {
  AWARDS: {
    label: "Awards",
    icon: Trophy,
    pill: "border-amber-400/35 bg-amber-500/15 text-amber-200",
  },
  BOX_OFFICE: {
    label: "Box Office",
    icon: TrendingUp,
    pill: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
  RATINGS: {
    label: "Ratings",
    icon: Star,
    pill: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  },
} as const;

export default function PredictionsPage() {
  const { account } = useAuth();
  const [category, setCategory] = useState<"ALL" | "AWARDS" | "BOX_OFFICE" | "RATINGS">("ALL");
  const [scope, setScope] = useState<"global" | "friends">("global");
  const [marketsData, setMarketsData] = useState<MarketsResponse | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingMarketId, setSavingMarketId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = useCallback(
    async (cat: typeof category, sc: typeof scope) => {
      setLoading(true);
      try {
        const [mRes, lRes] = await Promise.all([
          apiRequest<MarketsResponse>(`/v1/predictions/markets?category=${cat}`),
          apiRequest<LeaderboardResponse>(`/v1/predictions/leaderboard?scope=${sc}&limit=15`),
        ]);
        setMarketsData(mRes);
        setLeaderboard(lRes);
      } catch {
        // Non-fatal
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadAll(category, scope);
  }, [category, scope, loadAll]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  const handlePick = async (market: PredictionMarketDto, optionIndex: number, confidence: 1 | 2) => {
    if (!account) {
      showToast("Sign in to lock your seasonal predictions and climb the leaderboard!");
      return;
    }
    setSavingMarketId(market.id);
    try {
      const res = await apiRequest<{
        pick: { marketId: string; optionIndex: number; confidence: number };
        totalPicks: number;
        options: MarketOption[];
        activeBoostsUsed: number;
        totalViewerPicks: number;
        passportBadgeUnlocked: boolean;
      }>("/v1/predictions/picks", {
        method: "POST",
        body: JSON.stringify({ marketId: market.id, optionIndex, confidence }),
      });

      setMarketsData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          activeBoostsUsed: res.activeBoostsUsed,
          totalViewerPicks: res.totalViewerPicks,
          passportBadgeUnlocked: res.passportBadgeUnlocked,
          markets: prev.markets.map((m) =>
            m.id === market.id
              ? {
                  ...m,
                  totalPicks: res.totalPicks,
                  options: res.options,
                  viewerPick: {
                    optionIndex: res.pick.optionIndex,
                    confidence: res.pick.confidence,
                    pointsAwarded: m.viewerPick?.pointsAwarded ?? null,
                  },
                }
              : m,
          ),
        };
      });

      const lb = await apiRequest<LeaderboardResponse>(
        `/v1/predictions/leaderboard?scope=${scope}&limit=15`,
      );
      setLeaderboard(lb);
      showToast(
        confidence === 2
          ? "2× Confidence Lock activated! Double points on the line."
          : res.totalViewerPicks === 3
            ? "🏆 2026 Prediction League Trophy unlocked on your Cinema Passport!"
            : "Prediction locked in!",
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save prediction.");
    } finally {
      setSavingMarketId(null);
    }
  };

  const passportCount = marketsData?.totalViewerPicks ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Hero Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#161226] via-[#0d111b] to-[#1a1308] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              2026–27 Season · Prediction Leagues
            </span>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              Awards &amp; Box Office Prediction Leagues
            </h1>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Call Oscars &amp; Golden Globes winners, opening-weekend blockbusters, and CineBridge
              ratings. Deploy up to <strong className="text-amber-300">2× Confidence Locks</strong>{" "}
              and earn seasonal trophies on your Cinema Passport!
            </p>
          </div>

          {/* Passport Trophy Progress Card */}
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/30 bg-black/40 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                <Award className="h-4 w-4 text-amber-300" aria-hidden="true" />
                Cinema Passport Trophy
              </span>
              {marketsData?.passportBadgeUnlocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Unlocked!
                </span>
              ) : (
                <span className="text-[11px] font-bold text-slate-400">
                  {Math.min(passportCount, 3)} / 3 picks
                </span>
              )}
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                style={{ width: `${Math.min(100, Math.round((passportCount / 3) * 100))}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>
                2× Locks:{" "}
                <strong className="text-amber-300">
                  {marketsData?.activeBoostsUsed ?? 0} / {marketsData?.maxBoosts ?? 2}
                </strong>
              </span>
              {account?.profile?.username ? (
                <Link
                  href={`/u/${account.profile.username}`}
                  className="font-bold text-amber-300 hover:underline"
                >
                  View Passport →
                </Link>
              ) : (
                <Link href="/login" className="font-bold text-amber-300 hover:underline">
                  Sign in to Play →
                </Link>
              )}
            </div>
          </div>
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

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "ALL", label: "All Markets", icon: Sparkles },
            { id: "AWARDS", label: "Awards (Oscars & Globes)", icon: Trophy },
            { id: "BOX_OFFICE", label: "Box Office", icon: TrendingUp },
            { id: "RATINGS", label: "Community Ratings", icon: Star },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
                active
                  ? "bg-amber-400 text-slate-950"
                  : "border border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/40 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Split: Markets (Left) + Live Leaderboard (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {loading && !marketsData ? (
            <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-16 text-xs text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Loading live prediction markets…
            </div>
          ) : (
            (marketsData?.markets ?? []).map((market) => {
              const meta = CATEGORY_META[market.category];
              const CatIcon = meta.icon;
              const poster = optimizePosterUrl(market.posterUrl, "w185");
              const isSaving = savingMarketId === market.id;
              const pickedIdx = market.viewerPick?.optionIndex ?? null;
              const isDoubled = market.viewerPick?.confidence === 2;

              return (
                <article
                  key={market.id}
                  className="rounded-3xl border border-white/10 bg-[#0d111b] p-5 transition hover:border-white/20"
                >
                  <div className="flex items-start gap-4">
                    {poster && (
                      <div className="hidden h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926] sm:block">
                        <img
                          src={poster}
                          alt={market.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${meta.pill}`}
                          >
                            <CatIcon className="h-3 w-3" aria-hidden="true" />
                            {meta.label}
                          </span>
                          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                            +{isDoubled ? market.pointsBase * 2 : market.pointsBase} pts
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {market.totalPicks}{" "}
                            {market.totalPicks === 1 ? "prediction" : "predictions"}
                          </span>
                        </div>

                        {pickedIdx !== null && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() =>
                              void handlePick(market, pickedIdx, isDoubled ? 1 : 2)
                            }
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-extrabold transition ${
                              isDoubled
                                ? "border-amber-400 bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20"
                                : "border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                            }`}
                          >
                            <Zap className="h-3 w-3" aria-hidden="true" />
                            {isDoubled ? "2× Locked" : "Boost 2×"}
                          </button>
                        )}
                      </div>

                      <h2 className="mt-2 text-base font-extrabold text-white sm:text-lg">
                        {market.title}
                      </h2>
                      {market.subtitle && (
                        <p className="mt-0.5 text-xs text-slate-400">{market.subtitle}</p>
                      )}
                    </div>
                  </div>

                  {/* Interactive Options with Live Crowd Consensus */}
                  <div className="mt-4 space-y-2">
                    {market.options.map((opt) => {
                      const selected = pickedIdx === opt.index;
                      return (
                        <button
                          key={opt.index}
                          type="button"
                          disabled={isSaving || market.status !== "OPEN"}
                          onClick={() =>
                            void handlePick(market, opt.index, isDoubled ? 2 : 1)
                          }
                          className={`group relative w-full overflow-hidden rounded-2xl border px-3.5 py-2.5 text-left transition ${
                            selected
                              ? "border-amber-400 bg-amber-400/10"
                              : "border-white/10 bg-[#080b12] hover:border-amber-400/40"
                          }`}
                        >
                          {/* Live Consensus Bar */}
                          <div
                            className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-500 ${
                              selected ? "bg-amber-400/15" : "bg-white/[0.04]"
                            }`}
                            style={{ width: `${opt.percent}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                {selected && (
                                  <CheckCircle2
                                    className="h-4 w-4 shrink-0 text-amber-300"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="truncate text-xs font-extrabold text-white sm:text-sm">
                                  {opt.label}
                                </span>
                              </div>
                              {opt.sublabel && (
                                <p className="mt-0.5 text-[11px] text-slate-400">{opt.sublabel}</p>
                              )}
                            </div>
                            <div className="shrink-0 text-right">
                              <span
                                className={`text-xs font-black ${
                                  selected ? "text-amber-300" : "text-slate-300"
                                }`}
                              >
                                {opt.percent}%
                              </span>
                              <p className="text-[10px] text-slate-500">
                                {opt.picksCount} {opt.picksCount === 1 ? "pick" : "picks"}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Locks {new Date(market.closesAt).toLocaleDateString()}
                    </span>
                    {isSaving && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        Saving pick…
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Right Column: Live Global / Friends Leaderboard */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="sticky top-20 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-white">League Standings</h2>
              </div>
              <div className="flex rounded-xl border border-white/10 bg-[#080b12] p-0.5">
                <button
                  type="button"
                  onClick={() => setScope("global")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    scope === "global"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Global
                </button>
                <button
                  type="button"
                  onClick={() => setScope("friends")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    scope === "friends"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Users className="h-3 w-3" aria-hidden="true" />
                  Friends
                </button>
              </div>
            </div>

            {leaderboard?.viewerRank && (
              <div className="mt-3 flex items-center justify-between rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2 text-xs">
                <span className="font-bold text-amber-200">Your Current Rank</span>
                <span className="font-black text-white">
                  #{leaderboard.viewerRank} of {leaderboard.totalPredictors}
                </span>
              </div>
            )}

            <div className="mt-4 space-y-2">
              {leaderboard && leaderboard.entries.length > 0 ? (
                leaderboard.entries.map((entry) => (
                  <Link
                    key={entry.userId}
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
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span>@{entry.username}</span>
                          <span>·</span>
                          <span className="font-bold text-amber-300">{entry.tierLabel}</span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-black text-white">{entry.points} pts</p>
                      <p className="text-[10px] text-slate-500">{entry.picksCount} picks</p>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                  <Flame className="mx-auto mb-2 h-6 w-6 text-amber-300/70" aria-hidden="true" />
                  {scope === "friends"
                    ? "Follow cinephiles and lock picks to start a Friends Prediction League!"
                    : "Be the very first to lock in a 2026–27 prediction!"}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
