"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Crown,
  Download,
  Film,
  Flame,
  Loader2,
  Play,
  RefreshCw,
  Share2,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "@/components/auth-provider";

interface BracketFilm {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  genres: string[];
  director: string | null;
  elo: number;
  wins: number;
  losses: number;
  userRating?: number | null;
}

interface BracketTheme {
  key: "alltime" | "scifi" | "modern2020s" | "thrillers" | "animation" | "drama" | "my_library";
  name: string;
  tagline: string;
  badge: string;
  accent: string;
  requiresAuth?: boolean;
}

interface RecentChampion {
  code: string;
  name: string;
  themeKey: string;
  creatorName: string;
  playsCount: number;
  seedCount: number;
  createdAt: string;
  champion: BracketFilm | null;
}

interface ThemesResponse {
  themes: BracketTheme[];
  viewerCompletedCount: number;
  passportBadgeUnlocked: boolean;
  recentChampions: RecentChampion[];
}

interface StartResponse {
  themeKey: string;
  name: string;
  size: number;
  challengeCode: string | null;
  challengerOrigin: {
    creatorName: string;
    champion: BracketFilm | null;
  } | null;
  seeds: BracketFilm[];
}

interface VoteFeedback {
  winnerId: string;
  loserId: string;
  winnerPercent: number;
  loserPercent: number;
  winnerDelta: number;
  winnerElo: number;
  totalVotes: number;
}

interface EloRankEntry extends BracketFilm {
  rank: number;
  matches: number;
  winRate: number | null;
}

function getRoundLabel(contendersCount: number): string {
  if (contendersCount <= 2) return "Grand Final";
  if (contendersCount <= 4) return "Semifinals";
  if (contendersCount <= 8) return "Quarterfinals";
  return `Round of ${contendersCount}`;
}

function CineBracketContent() {
  const { account } = useAuth();
  const searchParams = useSearchParams();
  const challengeParam = searchParams.get("challenge");

  const [activeTab, setActiveTab] = useState<"tournament" | "personal" | "elo">("tournament");
  const [bracketSize, setBracketSize] = useState<8 | 16>(16);

  // Lobby data
  const [themesData, setThemesData] = useState<ThemesResponse | null>(null);
  const [loadingThemes, setLoadingThemes] = useState(true);

  // Active tournament state
  const [session, setSession] = useState<StartResponse | null>(null);
  const [starting, setStarting] = useState(false);
  const [currentRoundFilms, setCurrentRoundFilms] = useState<BracketFilm[]>([]);
  const [nextRoundWinners, setNextRoundWinners] = useState<BracketFilm[]>([]);
  const [matchIdx, setMatchIdx] = useState(0);
  const [roundsLog, setRoundsLog] = useState<
    Array<{ round: string; winnerId: string; loserId: string }>
  >([]);
  const [semifinalists, setSemifinalists] = useState<BracketFilm[]>([]);
  const [champion, setChampion] = useState<BracketFilm | null>(null);
  const [runnerUp, setRunnerUp] = useState<BracketFilm | null>(null);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [voteFeedback, setVoteFeedback] = useState<VoteFeedback | null>(null);
  const [voting, setVoting] = useState(false);

  // Personal Elo Duel state
  const [personalFilms, setPersonalFilms] = useState<BracketFilm[]>([]);
  const [personalElos, setPersonalElos] = useState<Record<string, number>>({});
  const [personalPair, setPersonalPair] = useState<[BracketFilm, BracketFilm] | null>(null);
  const [personalDuelsCount, setPersonalDuelsCount] = useState(0);
  const [loadingPersonal, setLoadingPersonal] = useState(false);
  const [pinningTop4, setPinningTop4] = useState(false);
  const [pinnedTop4, setPinnedTop4] = useState(false);

  // Global Elo Leaderboard state
  const [eloEntries, setEloEntries] = useState<EloRankEntry[]>([]);
  const [loadingElo, setLoadingElo] = useState(false);

  // Toast & Copy state
  const [toast, setToast] = useState<string | null>(null);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const autoLoadedChallengeRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const loadThemes = useCallback(async () => {
    setLoadingThemes(true);
    try {
      const res = await apiRequest<ThemesResponse>("/v1/brackets/themes");
      setThemesData(res);
    } catch {
      setThemesData(null);
    } finally {
      setLoadingThemes(false);
    }
  }, []);

  const loadGlobalElo = useCallback(async () => {
    setLoadingElo(true);
    try {
      const res = await apiRequest<{ entries: EloRankEntry[] }>(
        "/v1/brackets/elo-rankings?limit=25",
      );
      setEloEntries(res.entries ?? []);
    } catch {
      setEloEntries([]);
    } finally {
      setLoadingElo(false);
    }
  }, []);

  const pickNextPersonalPair = useCallback(
    (films: BracketFilm[], elos: Record<string, number>): [BracketFilm, BracketFilm] | null => {
      if (films.length < 2) return null;
      const sorted = [...films].sort((a, b) => (elos[b.id] ?? 1500) - (elos[a.id] ?? 1500));
      const idxA = Math.floor(Math.random() * sorted.length);
      // Pair against a nearby contender in Elo for high-signal ranking convergence
      const offsets = [-2, -1, 1, 2, 3].filter(
        (off) => idxA + off >= 0 && idxA + off < sorted.length,
      );
      const off = offsets[Math.floor(Math.random() * offsets.length)] ?? (idxA === 0 ? 1 : -1);
      const idxB = idxA + off;
      return Math.random() < 0.5
        ? [sorted[idxA]!, sorted[idxB]!]
        : [sorted[idxB]!, sorted[idxA]!];
    },
    [],
  );

  const loadPersonalDuel = useCallback(async () => {
    if (!account) return;
    setLoadingPersonal(true);
    setPinnedTop4(false);
    try {
      const res = await apiRequest<{ items: BracketFilm[] }>("/v1/brackets/personal-duel");
      const items = res.items ?? [];
      const initElos: Record<string, number> = {};
      for (const f of items) {
        // Seed initial personal Elo slightly by existing star rating
        initElos[f.id] = 1500 + ((f.userRating ?? 4) - 4) * 40;
      }
      setPersonalFilms(items);
      setPersonalElos(initElos);
      setPersonalDuelsCount(0);
      setPersonalPair(pickNextPersonalPair(items, initElos));
    } catch {
      setPersonalFilms([]);
    } finally {
      setLoadingPersonal(false);
    }
  }, [account, pickNextPersonalPair]);

  const startTournament = useCallback(
    async (opts: { themeKey?: BracketTheme["key"]; size?: 8 | 16; challengeCode?: string }) => {
      setStarting(true);
      setActiveTab("tournament");
      setChampion(null);
      setRunnerUp(null);
      setSavedCode(null);
      setVoteFeedback(null);
      setRoundsLog([]);
      setSemifinalists([]);
      try {
        const res = await apiRequest<StartResponse>("/v1/brackets/start", {
          method: "POST",
          body: JSON.stringify({
            themeKey: opts.themeKey ?? "alltime",
            size: opts.size ?? bracketSize,
            ...(opts.challengeCode ? { challengeCode: opts.challengeCode } : {}),
          }),
        });
        if (res.seeds.length < 4) {
          showToast("Not enough movies available for this bracket.");
          return;
        }
        setSession(res);
        setCurrentRoundFilms(res.seeds);
        setNextRoundWinners([]);
        setMatchIdx(0);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not start bracket.");
      } finally {
        setStarting(false);
      }
    },
    [bracketSize, showToast],
  );

  useEffect(() => {
    void loadThemes();
  }, [loadThemes]);

  useEffect(() => {
    if (challengeParam && autoLoadedChallengeRef.current !== challengeParam) {
      autoLoadedChallengeRef.current = challengeParam;
      void startTournament({ challengeCode: challengeParam });
    }
  }, [challengeParam, startTournament]);

  useEffect(() => {
    if (activeTab === "elo") {
      void loadGlobalElo();
    } else if (activeTab === "personal" && account && personalFilms.length === 0) {
      void loadPersonalDuel();
    }
  }, [activeTab, account, personalFilms.length, loadGlobalElo, loadPersonalDuel]);

  const leftContender = currentRoundFilms[matchIdx * 2] ?? null;
  const rightContender = currentRoundFilms[matchIdx * 2 + 1] ?? null;

  const handleTournamentPick = useCallback(
    async (winner: BracketFilm, loser: BracketFilm) => {
      if (!session || voting || champion) return;
      setVoting(true);

      // Fire real Elo + Crowd Split vote
      try {
        const voteRes = await apiRequest<VoteFeedback>("/v1/brackets/vote", {
          method: "POST",
          body: JSON.stringify({ winnerId: winner.id, loserId: loser.id }),
        });
        setVoteFeedback(voteRes);
      } catch {
        setVoteFeedback(null);
      }

      const roundName = getRoundLabel(currentRoundFilms.length);
      const nextLog = [...roundsLog, { round: roundName, winnerId: winner.id, loserId: loser.id }];
      setRoundsLog(nextLog);

      const updatedWinners = [...nextRoundWinners, winner];
      const totalMatchesInRound = Math.floor(currentRoundFilms.length / 2);

      // Pause briefly so player sees the live crowd split %
      window.setTimeout(async () => {
        setVoteFeedback(null);
        if (matchIdx + 1 < totalMatchesInRound) {
          setNextRoundWinners(updatedWinners);
          setMatchIdx(matchIdx + 1);
          setVoting(false);
          return;
        }

        // Round finished!
        if (updatedWinners.length === 4) {
          setSemifinalists(updatedWinners);
        }

        if (updatedWinners.length === 1) {
          // Crown Champion!
          setChampion(winner);
          setRunnerUp(loser);
          setVoting(false);
          try {
            const done = await apiRequest<{
              code: string;
              sharePath: string;
              passportBadgeUnlocked: boolean;
            }>("/v1/brackets/complete", {
              method: "POST",
              body: JSON.stringify({
                themeKey: session.themeKey,
                name: session.name,
                seedTitleIds: session.seeds.map((s) => s.id),
                championTitleId: winner.id,
                runnerUpTitleId: loser.id,
                rounds: nextLog,
                ...(session.challengeCode ? { challengeCode: session.challengeCode } : {}),
              }),
            });
            setSavedCode(done.code);
            void loadThemes();
            showToast(
              done.passportBadgeUnlocked
                ? `🏆 ${winner.canonicalTitle} crowned Champion! Tournament Curator badge unlocked!`
                : `🏆 ${winner.canonicalTitle} crowned Champion!`,
            );
          } catch {
            // Non-fatal
          }
          return;
        }

        // Advance to next round
        setCurrentRoundFilms(updatedWinners);
        setNextRoundWinners([]);
        setMatchIdx(0);
        setVoting(false);
      }, 650);
    },
    [
      session,
      voting,
      champion,
      currentRoundFilms.length,
      roundsLog,
      nextRoundWinners,
      matchIdx,
      loadThemes,
      showToast,
    ],
  );

  // Keyboard shortcuts ← / → during active bracket matchups
  useEffect(() => {
    if (activeTab !== "tournament" || !session || champion || !leftContender || !rightContender) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        void handleTournamentPick(leftContender, rightContender);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        void handleTournamentPick(rightContender, leftContender);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab, session, champion, leftContender, rightContender, handleTournamentPick]);

  const handlePersonalPick = (winner: BracketFilm, loser: BracketFilm) => {
    const rW = personalElos[winner.id] ?? 1500;
    const rL = personalElos[loser.id] ?? 1500;
    const expectedW = 1 / (1 + Math.pow(10, (rL - rW) / 400));
    const delta = Math.max(8, Math.round(32 * (1 - expectedW)));
    const nextElos = {
      ...personalElos,
      [winner.id]: rW + delta,
      [loser.id]: Math.max(900, rL - delta),
    };
    setPersonalElos(nextElos);
    setPersonalDuelsCount((c) => c + 1);
    setPersonalPair(pickNextPersonalPair(personalFilms, nextElos));

    // Also update global community Elo in the background!
    void apiRequest("/v1/brackets/vote", {
      method: "POST",
      body: JSON.stringify({ winnerId: winner.id, loserId: loser.id }),
    }).catch(() => undefined);
  };

  const personalRankedTop10 = useMemo(() => {
    return [...personalFilms]
      .sort((a, b) => (personalElos[b.id] ?? 1500) - (personalElos[a.id] ?? 1500))
      .slice(0, 10);
  }, [personalFilms, personalElos]);

  const handlePinPersonalTop4 = async () => {
    if (personalRankedTop10.length === 0) return;
    setPinningTop4(true);
    try {
      await apiRequest("/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify({
          pinnedFavoriteTitleIds: personalRankedTop10.slice(0, 4).map((f) => f.id),
        }),
      });
      setPinnedTop4(true);
      showToast("Updated your Profile's All-Time 4!");
    } catch {
      showToast("Could not update All-Time 4.");
    } finally {
      setPinningTop4(false);
    }
  };

  const handleCopyChallengeLink = async () => {
    if (!savedCode || typeof window === "undefined") return;
    const url = `${window.location.origin}/brackets?challenge=${savedCode}`;
    const text = `🏆 My ${session?.name ?? "CineBracket"} Champion is ${champion?.canonicalTitle ?? "this film"}! Play the exact same ${session?.seeds.length ?? 16}-film bracket and beat my pick:\n${url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `CineBracket · ${session?.name ?? ""}`, text, url });
        showToast("Challenge link shared!");
        return;
      }
    } catch {
      // Fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedChallenge(true);
      showToast("Challenge link copied! Send it to a friend.");
      window.setTimeout(() => setCopiedChallenge(false), 2500);
    } catch {
      showToast("Could not copy challenge link.");
    }
  };

  const exportChampionPng = async () => {
    if (!champion || !session) return;
    setExportingPng(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
      bg.addColorStop(0, "#1c1327");
      bg.addColorStop(0.5, "#0b0e18");
      bg.addColorStop(1, "#221507");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1080, 1350);

      const glow = ctx.createRadialGradient(540, 420, 40, 540, 420, 560);
      glow.addColorStop(0, "rgba(251, 191, 36, 0.32)");
      glow.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1080, 1000);

      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 32px system-ui, -apple-system, sans-serif";
      ctx.fillText("CINEBRIDGE · CINEBRACKET CHAMPION", 80, 110);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 28px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${session.name.toUpperCase()}  ·  ${session.seeds.length}-FILM KNOCKOUT`,
        80,
        158,
      );

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 76px system-ui, -apple-system, sans-serif";
      ctx.fillText(`🏆 ${champion.canonicalTitle.slice(0, 22)}`, 80, 310);

      ctx.fillStyle = "#fcd34d";
      ctx.font = "700 34px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${champion.releaseYear ?? ""}${champion.director ? `  ·  Dir. ${champion.director}` : ""}`,
        80,
        370,
      );

      // Summary Box
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.roundRect(80, 460, 920, 540, 36);
      ctx.fill();
      ctx.strokeStyle = "rgba(251,191,36,0.3)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 28px system-ui, -apple-system, sans-serif";
      ctx.fillText("TOURNAMENT PODIUM", 124, 530);

      ctx.fillStyle = "#ffffff";
      ctx.font = "800 40px system-ui, -apple-system, sans-serif";
      ctx.fillText(`1st  ${champion.canonicalTitle.slice(0, 30)}`, 124, 620);

      if (runnerUp) {
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "700 34px system-ui, -apple-system, sans-serif";
        ctx.fillText(`2nd  ${runnerUp.canonicalTitle.slice(0, 32)}`, 124, 700);
      }

      const semis = semifinalists.filter((f) => f.id !== champion.id && f.id !== runnerUp?.id);
      if (semis.length > 0) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 28px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          `Semifinalists: ${semis.map((s) => s.canonicalTitle).join(" · ").slice(0, 48)}`,
          124,
          785,
        );
      }

      if (savedCode) {
        ctx.fillStyle = "#fbbf24";
        ctx.font = "800 30px system-ui, -apple-system, sans-serif";
        ctx.fillText(`Challenge Code: ${savedCode}`, 124, 920);
      }

      ctx.fillStyle = "rgba(251,191,36,0.85)";
      ctx.font = "800 28px system-ui, -apple-system, sans-serif";
      ctx.fillText("cinebridge-delta.vercel.app/brackets", 80, 1265);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cinebracket-champion-${savedCode ?? "winner"}.png`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Saved Champion Card PNG!");
    } catch {
      showToast("Could not export PNG.");
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Arena Header */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#191227] via-[#0d111b] to-[#1d1409] p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              CineBracket · Knockout Arena &amp; Elo Ranker
            </span>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              Crown Your Ultimate Film Champion
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Battle 16 movies head-to-head, see live crowd splits &amp; CineBridge Elo ratings,
              rank your personal Top 10, and challenge friends to play your exact same bracket!
            </p>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1">
            {(
              [
                { id: "tournament", label: "Knockout Brackets", icon: Trophy },
                { id: "personal", label: "Rank My Top 10", icon: Zap },
                { id: "elo", label: "Global Elo", icon: TrendingUp },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                    activeTab === t.id
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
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

      {/* ========================================================
          TAB 1: KNOCKOUT TOURNAMENTS
         ======================================================== */}
      {activeTab === "tournament" && (
        <>
          {starting ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-24 text-xs text-slate-300">
              <Loader2 className="mb-2 h-7 w-7 animate-spin text-amber-400" aria-hidden="true" />
              Seeding tournament contenders…
            </div>
          ) : session && champion ? (
            /* CHAMPION CELEBRATION SCREEN */
            <div className="space-y-6">
              <div className="rounded-3xl border border-amber-400/40 bg-gradient-to-b from-amber-500/20 via-[#0d111b] to-[#0d111b] p-6 text-center sm:p-8">
                <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/20 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                  <Crown className="h-4 w-4" aria-hidden="true" />
                  {session.name} Champion
                </div>

                <div className="mt-6 flex flex-col items-center justify-center gap-6 md:flex-row">
                  <Link
                    href={`/titles/${champion.id}`}
                    className="group relative w-48 overflow-hidden rounded-2xl border-2 border-amber-400 bg-[#121725] shadow-2xl shadow-amber-500/25 transition hover:scale-[1.03]"
                  >
                    {champion.posterUrl ? (
                      <img
                        src={optimizePosterUrl(champion.posterUrl, "w500") ?? ""}
                        alt={champion.canonicalTitle}
                        className="aspect-[2/3] w-full object-cover"
                      />
                    ) : (
                      <div className="flex aspect-[2/3] items-center justify-center text-slate-600">
                        <Film className="h-10 w-10" aria-hidden="true" />
                      </div>
                    )}
                  </Link>

                  <div className="max-w-md space-y-3 text-center md:text-left">
                    <h2 className="text-3xl font-black text-white sm:text-4xl">
                      {champion.canonicalTitle}
                    </h2>
                    <p className="text-xs text-slate-300 sm:text-sm">
                      {champion.releaseYear ?? ""}
                      {champion.director ? ` · Directed by ${champion.director}` : ""}
                      {champion.genres.length > 0 ? ` · ${champion.genres.join(" / ")}` : ""}
                    </p>
                    {runnerUp && (
                      <p className="text-xs text-slate-400">
                        Defeated <strong className="text-white">{runnerUp.canonicalTitle}</strong>{" "}
                        in the Grand Final
                      </p>
                    )}

                    {/* Friend Challenge Comparison */}
                    {session.challengerOrigin?.champion && (
                      <div className="rounded-2xl border border-violet-400/35 bg-violet-500/10 p-3 text-left text-xs">
                        <p className="font-extrabold text-violet-200">
                          Challenge Comparison vs. {session.challengerOrigin.creatorName}
                        </p>
                        <p className="mt-1 text-slate-200">
                          {session.challengerOrigin.champion.id === champion.id
                            ? `🔥 Great minds think alike! You both crowned ${champion.canonicalTitle}!`
                            : `⚔️ Split decision! ${session.challengerOrigin.creatorName} crowned ${session.challengerOrigin.champion.canonicalTitle}, while you crowned ${champion.canonicalTitle}.`}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap justify-center gap-2 pt-2 md:justify-start">
                      {savedCode && (
                        <button
                          type="button"
                          onClick={() => void handleCopyChallengeLink()}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-300"
                        >
                          {copiedChallenge ? (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Share2 className="h-4 w-4" aria-hidden="true" />
                          )}
                          {copiedChallenge
                            ? "Challenge Link Copied!"
                            : "Challenge Friend (Same Bracket)"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={exportingPng}
                        onClick={() => void exportChampionPng()}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        {exportingPng ? "Rendering…" : "Export Champion PNG"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSession(null);
                          setChampion(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] px-4 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400/45"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        New Bracket
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : session && leftContender && rightContender ? (
            /* ACTIVE HEAD-TO-HEAD SHOWDOWN ARENA */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d111b] px-4 py-3">
                <button
                  type="button"
                  onClick={() => setSession(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Exit Bracket
                </button>

                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-200">
                    {getRoundLabel(currentRoundFilms.length)}
                  </span>
                  <span className="text-xs font-bold text-slate-300">
                    Match {matchIdx + 1} of {Math.floor(currentRoundFilms.length / 2)}
                  </span>
                </div>

                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Tip: Use <kbd className="rounded border border-white/15 px-1.5 py-0.5 font-mono">←</kbd>{" "}
                  / <kbd className="rounded border border-white/15 px-1.5 py-0.5 font-mono">→</kbd>{" "}
                  keys to vote fast
                </span>
              </div>

              {/* Crowd Split Flash Banner */}
              {voteFeedback && (
                <div className="flex items-center justify-center gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-extrabold text-emerald-100">
                  <Flame className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>
                    {voteFeedback.winnerPercent}% of CineBridge cinephiles agreed · Winner Elo{" "}
                    <span className="text-amber-300">
                      {voteFeedback.winnerElo} (+{voteFeedback.winnerDelta})
                    </span>
                  </span>
                </div>
              )}

              {/* Side-by-Side Poster Showdown */}
              <div className="relative grid grid-cols-1 gap-5 md:grid-cols-2">
                {[
                  { film: leftContender, opp: rightContender, side: "LEFT" as const },
                  { film: rightContender, opp: leftContender, side: "RIGHT" as const },
                ].map(({ film, opp, side }) => {
                  const poster = optimizePosterUrl(film.posterUrl, "w500");
                  const isPickedWinner = voteFeedback?.winnerId === film.id;
                  const isPickedLoser = voteFeedback?.loserId === film.id;
                  return (
                    <button
                      key={film.id}
                      type="button"
                      disabled={voting}
                      onClick={() => void handleTournamentPick(film, opp)}
                      className={`group relative flex flex-col overflow-hidden rounded-3xl border-2 bg-[#0d111b] p-5 text-left transition duration-300 ${
                        isPickedWinner
                          ? "scale-[1.02] border-emerald-400 bg-emerald-950/25 shadow-2xl shadow-emerald-500/20"
                          : isPickedLoser
                            ? "scale-[0.98] border-white/5 opacity-45"
                            : "border-white/10 hover:-translate-y-1 hover:border-amber-400/70 hover:shadow-2xl hover:shadow-amber-500/15"
                      }`}
                    >
                      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                        <div className="aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-[#080b12] shadow-xl sm:w-44">
                          {poster ? (
                            <img
                              src={poster}
                              alt={film.canonicalTitle}
                              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-600">
                              <Film className="h-10 w-10" aria-hidden="true" />
                            </div>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col justify-between space-y-3 text-center sm:text-left">
                          <div>
                            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
                              <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                                Elo {film.elo}
                              </span>
                              {film.releaseYear && (
                                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                                  {film.releaseYear}
                                </span>
                              )}
                            </div>

                            <h3 className="mt-2.5 text-xl font-black text-white group-hover:text-amber-200 sm:text-2xl">
                              {film.canonicalTitle}
                            </h3>

                            {film.director && (
                              <p className="mt-1 text-xs font-semibold text-slate-300">
                                Directed by {film.director}
                              </p>
                            )}

                            {film.genres.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                                {film.genres.map((g) => (
                                  <span
                                    key={g}
                                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                                  >
                                    {g}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-3">
                            <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-200 transition group-hover:bg-amber-400 group-hover:text-slate-950">
                              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                              Pick Winner ({side === "LEFT" ? "←" : "→"})
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}

                {/* Center VS Emblem (Desktop) */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-amber-400 bg-[#080b12] text-xs font-black text-amber-300 shadow-xl md:flex">
                  VS
                </div>
              </div>
            </div>
          ) : (
            /* TOURNAMENT LOBBY */
            <div className="space-y-6">
              {/* Size Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-white">Choose a Tournament Arena</h2>
                  <p className="text-xs text-slate-400">
                    Every head-to-head pick updates real CineBridge Elo ratings &amp; unlocks your
                    Tournament Curator Passport trophy.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#0d111b] p-1">
                  {([8, 16] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBracketSize(sz)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                        bracketSize === sz
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {sz} Films {sz === 8 ? "(Quick)" : "(Full)"}
                    </button>
                  ))}
                </div>
              </div>

              {loadingThemes ? (
                <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-16 text-xs text-slate-400">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
                  Loading arenas…
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {(themesData?.themes ?? []).map((theme) => {
                    const needsAuth = Boolean(theme.requiresAuth && !account);
                    return (
                      <div
                        key={theme.key}
                        className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] transition hover:border-amber-400/45"
                      >
                        <div>
                          <div className={`h-2 w-full bg-gradient-to-r ${theme.accent}`} />
                          <div className="p-5">
                            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                              {theme.badge} · {bracketSize} Films
                            </span>
                            <h3 className="mt-2.5 text-lg font-extrabold text-white">
                              {theme.name}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-400">
                              {theme.tagline}
                            </p>
                          </div>
                        </div>

                        <div className="border-t border-white/[0.06] px-5 py-3.5">
                          {needsAuth ? (
                            <Link
                              href="/login"
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-500/20"
                            >
                              Sign in to Play Your Library
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void startTournament({ themeKey: theme.key, size: bracketSize })
                              }
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                              Start {bracketSize}-Film Bracket
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Recent Community Champions — Play Their Exact Bracket! */}
              {themesData && themesData.recentChampions.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-white">
                      Recent Community Champions · Replay Any Bracket
                    </h2>
                    <span className="text-xs text-slate-400">
                      Click any bracket to battle the exact same seeds
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {themesData.recentChampions.map((rc) => {
                      const poster = optimizePosterUrl(rc.champion?.posterUrl, "w185");
                      return (
                        <div
                          key={rc.code}
                          className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0d111b] p-3"
                        >
                          <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-[#080b12]">
                            {poster ? (
                              <img
                                src={poster}
                                alt={rc.champion?.canonicalTitle ?? rc.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-600">
                                <Trophy className="h-4 w-4" aria-hidden="true" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-extrabold text-white">
                              🏆 {rc.champion?.canonicalTitle ?? "Champion"}
                            </p>
                            <p className="truncate text-[10px] text-slate-400">
                              by {rc.creatorName} · {rc.name}
                            </p>
                            <button
                              type="button"
                              onClick={() => void startTournament({ challengeCode: rc.code })}
                              className="mt-1.5 text-[11px] font-extrabold text-amber-300 hover:underline"
                            >
                              Play Same Bracket →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ========================================================
          TAB 2: RANK MY TOP 10 (PERSONAL ELO DUELS)
         ======================================================== */}
      {activeTab === "personal" && (
        <div className="space-y-5">
          {!account ? (
            <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-10 text-center">
              <Zap className="mx-auto h-10 w-10 text-amber-300" aria-hidden="true" />
              <h2 className="mt-3 text-xl font-black text-white">
                Mathematically Rank Your True Top 10
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-400">
                Sign in to run rapid head-to-head Elo duels across your own 4★–5★ films and
                discover which movie is truly your #1 of all time.
              </p>
              <Link
                href="/login"
                className="mt-5 inline-flex rounded-2xl bg-amber-400 px-6 py-2.5 text-xs font-extrabold text-slate-950"
              >
                Sign in to Start Personal Duels
              </Link>
            </div>
          ) : loadingPersonal ? (
            <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-20 text-xs text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Loading your top-rated &amp; watched films…
            </div>
          ) : personalFilms.length < 2 || !personalPair ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center">
              <p className="text-sm font-extrabold text-white">
                Rate or watch at least 2 movies in your Library first!
              </p>
              <Link
                href="/library"
                className="mt-4 inline-flex rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
              >
                Go to Library →
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0d111b] px-4 py-3 text-xs">
                  <span className="font-extrabold text-amber-200">
                    Which film do you love MORE?
                  </span>
                  <span className="font-mono text-slate-400">{personalDuelsCount} duels done</span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {[
                    { film: personalPair[0], opp: personalPair[1] },
                    { film: personalPair[1], opp: personalPair[0] },
                  ].map(({ film, opp }) => {
                    const poster = optimizePosterUrl(film.posterUrl, "w342");
                    return (
                      <button
                        key={film.id}
                        type="button"
                        onClick={() => handlePersonalPick(film, opp)}
                        className="group overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-4 text-left transition hover:-translate-y-1 hover:border-amber-400/70"
                      >
                        <div className="aspect-[2/3] w-full overflow-hidden rounded-2xl bg-[#080b12]">
                          {poster ? (
                            <img
                              src={poster}
                              alt={film.canonicalTitle}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-600">
                              <Film className="h-8 w-8" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <p className="mt-3 truncate text-sm font-extrabold text-white group-hover:text-amber-200">
                          {film.canonicalTitle}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {film.releaseYear ?? ""}
                          {film.userRating ? ` · You rated ★ ${film.userRating}` : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Personal Top 10 Sidebar */}
              <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-white">Your Live True Top 10</h2>
                  <button
                    type="button"
                    disabled={pinningTop4 || pinnedTop4 || personalDuelsCount < 1}
                    onClick={() => void handlePinPersonalTop4()}
                    className="rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-45"
                  >
                    {pinnedTop4
                      ? "Pinned to Profile ✓"
                      : pinningTop4
                        ? "Saving…"
                        : "Set Top 4 as All-Time 4"}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Do 8–12 quick duels to converge your exact personal ranking.
                </p>

                <div className="mt-3 space-y-1.5">
                  {personalRankedTop10.map((film, idx) => (
                    <div
                      key={film.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#080b12] px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-black ${
                            idx < 4
                              ? "bg-amber-400/20 text-amber-200"
                              : "bg-white/5 text-slate-400"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate font-bold text-white">{film.canonicalTitle}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-amber-300">
                        {Math.round(personalElos[film.id] ?? 1500)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          TAB 3: GLOBAL COMMUNITY ELO RANKINGS
         ======================================================== */}
      {activeTab === "elo" && (
        <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-white">
                Global CineBridge Elo Leaderboard
              </h2>
              <p className="text-xs text-slate-400">
                Powered live by every head-to-head CineBracket showdown vote.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadGlobalElo()}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>

          {loadingElo ? (
            <div className="flex items-center justify-center py-16 text-xs text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Calculating live Elo rankings…
            </div>
          ) : (
            <div className="space-y-2">
              {eloEntries.map((entry) => {
                const poster = optimizePosterUrl(entry.posterUrl, "w185");
                return (
                  <Link
                    key={entry.id}
                    href={`/titles/${entry.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#080b12] p-3 transition hover:border-amber-400/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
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
                      <div className="h-12 w-8 shrink-0 overflow-hidden rounded-lg bg-[#121725]">
                        {poster ? (
                          <img
                            src={poster}
                            alt={entry.canonicalTitle}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            <Film className="h-3.5 w-3.5" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-white">
                          {entry.canonicalTitle}
                          {entry.releaseYear ? (
                            <span className="ml-1.5 text-xs font-normal text-slate-400">
                              ({entry.releaseYear})
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {entry.director ? `Dir. ${entry.director} · ` : ""}
                          {entry.genres.join(" / ")}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="inline-flex items-center gap-1 rounded-lg bg-amber-400/15 px-2.5 py-0.5 font-mono text-xs font-black text-amber-200">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {entry.elo}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {entry.matches > 0
                          ? `${entry.wins}W–${entry.losses}L (${entry.winRate}%)`
                          : "Unranked contender"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CineBracketsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center text-xs text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
          Opening CineBracket Arena…
        </div>
      }
    >
      <CineBracketContent />
    </Suspense>
  );
}
