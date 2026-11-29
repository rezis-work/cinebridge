"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Download,
  Film,
  Gem,
  Loader2,
  Share2,
  Sparkles,
  Star,
  Ticket,
  User,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "@/components/auth-provider";

interface WrappedPayload {
  requestedPeriod: "year" | "month" | "all";
  effectivePeriod: "year" | "month" | "all";
  year: number;
  month: number;
  periodLabel: string;
  fallbackNotice: string | null;
  isEmpty: boolean;
  profile: {
    username: string;
    displayName: string;
    accentTheme: string;
    avatarAssetKey: string | null;
  };
  slides: {
    volume: {
      totalWatched: number;
      moviesCount: number;
      seriesCount: number;
      totalMinutes: number;
      totalHours: number;
      daysEquivalent: number;
      totalDiaryVisits: number;
      averageRating: number | null;
      fiveStarCount: number;
    };
    taste: {
      topGenres: Array<{ name: string; count: number; sharePercent: number }>;
      moodTitle: string;
      moodDescription: string;
      moodPalette: [string, string];
    };
    collaborators: {
      topDirector: {
        personId: string;
        canonicalName: string;
        profileImageUrl: string | null;
        count: number;
        sampleTitles: string[];
      } | null;
      topActor: {
        personId: string;
        canonicalName: string;
        profileImageUrl: string | null;
        count: number;
        sampleTitles: string[];
      } | null;
    };
    theater: {
      favoriteFormat: string;
      formatBreakdown: Array<{ format: string; label: string; count: number; sharePercent: number }>;
      topVenue: { name: string; visitsCount: number } | null;
      totalVisits: number;
      mostMemorableVisit: {
        title: string;
        venue: string;
        format: string;
        visitedAt: string;
      } | null;
    };
    hiddenGem: {
      id: string;
      canonicalTitle: string;
      releaseYear: number | null;
      posterUrl: string | null;
      userRating: number | null;
      popularityScore: number;
      genres: string[];
    } | null;
    persona: {
      archetype: string;
      archetypeTagline: string;
      signatureStat: string;
      topPosters: Array<{
        id: string;
        canonicalTitle: string;
        posterUrl: string | null;
        rating: number | null;
      }>;
    };
  };
}

const SLIDE_THEMES = [
  "from-amber-500/30 via-[#121526] to-[#080a12]",
  "from-fuchsia-500/30 via-[#17122a] to-[#080a12]",
  "from-sky-500/30 via-[#0e1a2b] to-[#080a12]",
  "from-emerald-500/30 via-[#0e201d] to-[#080a12]",
  "from-rose-500/30 via-[#23101b] to-[#080a12]",
  "from-amber-400/35 via-orange-600/20 to-[#080a12]",
] as const;

export default function WrappedPage() {
  const { account, loading: authLoading } = useAuth();
  const [period, setPeriod] = useState<"year" | "month" | "all">("year");
  const [data, setData] = useState<WrappedPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [slideIdx, setSlideIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);

  const loadWrapped = useCallback(async (p: "year" | "month" | "all") => {
    setLoading(true);
    try {
      const now = new Date();
      const res = await apiRequest<WrappedPayload>(
        `/v1/me/wrapped?period=${p}&year=${now.getFullYear()}&month=${now.getMonth() + 1}`,
      );
      setData(res);
      setSlideIdx(0);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && account) {
      void loadWrapped(period);
    } else if (!authLoading && !account) {
      setLoading(false);
    }
  }, [authLoading, account, period, loadWrapped]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setSlideIdx((i) => Math.min(5, i + 1));
      if (e.key === "ArrowLeft") setSlideIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const exportStoryPng = async (shareNative = false) => {
    if (!data) return;
    setExporting(true);
    setExportNotice(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
      bg.addColorStop(0, "#191326");
      bg.addColorStop(0.45, "#0b0e18");
      bg.addColorStop(1, "#1c1309");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1080, 1920);

      const glow = ctx.createRadialGradient(540, 320, 60, 540, 320, 640);
      glow.addColorStop(0, "rgba(245, 158, 11, 0.34)");
      glow.addColorStop(1, "rgba(245, 158, 11, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1080, 1000);

      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 34px system-ui, -apple-system, sans-serif";
      ctx.fillText("CINEBRIDGE WRAPPED", 84, 140);

      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "600 28px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${data.periodLabel.toUpperCase()}  ·  @${data.profile.username}`,
        84,
        192,
      );

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 84px system-ui, -apple-system, sans-serif";
      const personaWords = data.slides.persona.archetype.split(" ");
      let lineY = 340;
      let curLine = "";
      for (const word of personaWords) {
        const test = curLine ? `${curLine} ${word}` : word;
        if (ctx.measureText(test).width > 910) {
          ctx.fillText(curLine, 84, lineY);
          curLine = word;
          lineY += 96;
        } else {
          curLine = test;
        }
      }
      if (curLine) ctx.fillText(curLine, 84, lineY);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 34px system-ui, -apple-system, sans-serif";
      ctx.fillText(data.slides.persona.archetypeTagline.slice(0, 54), 84, lineY + 64);

      const drawStatCard = (x: number, y: number, w: number, h: number, label: string, val: string) => {
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 32);
        ctx.fill();
        ctx.strokeStyle = "rgba(251,191,36,0.28)";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 24px system-ui, -apple-system, sans-serif";
        ctx.fillText(label.toUpperCase(), x + 36, y + 62);

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 62px system-ui, -apple-system, sans-serif";
        ctx.fillText(val, x + 36, y + 146);
      };

      const gridTop = lineY + 140;
      drawStatCard(84, gridTop, 436, 195, "Hours Watched", `${data.slides.volume.totalHours}h`);
      drawStatCard(560, gridTop, 436, 195, "Titles Logged", `${data.slides.volume.totalWatched}`);
      drawStatCard(
        84,
        gridTop + 225,
        436,
        195,
        "Top Genre",
        (data.slides.taste.topGenres[0]?.name ?? "Cinema").slice(0, 12),
      );
      drawStatCard(
        560,
        gridTop + 225,
        436,
        195,
        "Favorite Format",
        data.slides.theater.favoriteFormat.slice(0, 12),
      );

      const boxY = gridTop + 470;
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.beginPath();
      ctx.roundRect(84, boxY, 912, 360, 36);
      ctx.fill();

      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 28px system-ui, -apple-system, sans-serif";
      ctx.fillText("SIGNATURE HIGHLIGHTS", 124, boxY + 66);

      const highlights = [
        `🎬  Top Director: ${data.slides.collaborators.topDirector?.canonicalName ?? "Eclectic Mix"}`,
        `⭐  Top Actor: ${data.slides.collaborators.topActor?.canonicalName ?? "Ensemble Casts"}`,
        `💎  Hidden Gem: ${data.slides.hiddenGem?.canonicalTitle ?? "Exploring Classics"}`,
        `🍿  Cinema Mood: ${data.slides.taste.moodTitle}`,
      ];
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 34px system-ui, -apple-system, sans-serif";
      highlights.forEach((h, i) => {
        ctx.fillText(h.slice(0, 44), 124, boxY + 136 + i * 58);
      });

      ctx.fillStyle = "rgba(251, 191, 36, 0.9)";
      ctx.font = "800 30px system-ui, -apple-system, sans-serif";
      ctx.fillText("cinebridge-delta.vercel.app/wrapped", 84, 1820);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) return;

      const fileName = `cinebridge-wrapped-${data.year}.png`;
      if (
        shareNative &&
        typeof navigator !== "undefined" &&
        navigator.share &&
        navigator.canShare
      ) {
        const file = new File([blob], fileName, { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${data.profile.displayName}'s CineBridge Wrapped`,
            text: `My CineBridge Persona: ${data.slides.persona.archetype} (${data.slides.volume.totalHours}h watched!)`,
            files: [file],
          });
          setExportNotice("Shared 9:16 Story Card!");
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setExportNotice("Saved 9:16 PNG (1080×1920) ready for Instagram & TikTok Stories!");
    } catch {
      setExportNotice("Could not export PNG — please try again.");
    } finally {
      setExporting(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-3 text-slate-300">
        <Loader2 className="h-8 w-8 animate-spin text-amber-400" aria-hidden="true" />
        <p className="text-sm font-bold">Assembling your Cinema Story deck…</p>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-xl shadow-amber-500/25">
          <Sparkles className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl font-black text-white">CineBridge Wrapped</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to unlock your swipeable 6-card Monthly &amp; Yearly Cinema Story deck and export
          9:16 cards for Instagram &amp; TikTok.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/login"
            className="rounded-2xl bg-amber-400 px-6 py-3 text-sm font-extrabold text-slate-950 hover:bg-amber-300"
          >
            Sign in to View Wrapped
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center text-slate-300">
        Could not load CineBridge Wrapped right now. Please refresh!
      </div>
    );
  }

  const { slides } = data;

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            CineBridge Wrapped
          </span>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {data.periodLabel}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#0d111b] p-1">
          {(
            [
              { id: "month", label: "Monthly" },
              { id: "year", label: "Yearly" },
              { id: "all", label: "All-Time" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                period === opt.id
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {data.fallbackNotice && (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {data.fallbackNotice}
        </div>
      )}

      <div className="mx-auto max-w-[440px]">
        <div
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
            touchStartX.current = null;
            if (dx < -45) setSlideIdx((i) => Math.min(5, i + 1));
            if (dx > 45) setSlideIdx((i) => Math.max(0, i - 1));
          }}
          className={`relative flex min-h-[600px] flex-col justify-between overflow-hidden rounded-[34px] border border-white/15 bg-gradient-to-b p-6 shadow-2xl shadow-black/70 transition-all duration-300 sm:min-h-[640px] ${SLIDE_THEMES[slideIdx]}`}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-6 gap-1.5">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to story card ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  className="h-1.5 overflow-hidden rounded-full bg-white/15"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      idx <= slideIdx ? "w-full bg-amber-400" : "w-0"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-300/80">
              <span>@{data.profile.username}</span>
              <span>Card {slideIdx + 1} / 6</span>
            </div>
          </div>

          <div className="my-auto py-6">
            {slideIdx === 0 && (
              <div className="space-y-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
                  <Clock className="h-7 w-7" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                    Time In The Dark
                  </p>
                  <p className="mt-2 text-6xl font-black tracking-tight text-white">
                    {slides.volume.totalHours}
                    <span className="ml-1 text-2xl font-bold text-amber-300">hrs</span>
                  </p>
                  <p className="mt-2 text-xs text-slate-300">
                    That&apos;s <strong className="text-white">{slides.volume.daysEquivalent} days</strong>{" "}
                    of pure cinema across{" "}
                    <strong className="text-white">{slides.volume.totalWatched} titles</strong>!
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 text-left">
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Movies / Series</p>
                    <p className="mt-1 text-lg font-extrabold text-white">
                      {slides.volume.moviesCount} / {slides.volume.seriesCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Avg Rating</p>
                    <p className="mt-1 text-lg font-extrabold text-amber-300">
                      {slides.volume.averageRating ? `★ ${slides.volume.averageRating}` : "—"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-400">5★ Masterpieces</p>
                    <p className="mt-1 text-lg font-extrabold text-white">
                      {slides.volume.fiveStarCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Theater Stubs</p>
                    <p className="mt-1 text-lg font-extrabold text-white">
                      {slides.volume.totalDiaryVisits}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-5">
                <div className="text-center">
                  <p className="text-xs font-bold uppercase tracking-widest text-fuchsia-300">
                    Your Cinema Mood
                  </p>
                  <h2 className="mt-2 text-3xl font-black text-white">
                    {slides.taste.moodTitle}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {slides.taste.moodDescription}
                  </p>
                </div>

                <div className="space-y-2.5 pt-2">
                  {slides.taste.topGenres.length > 0 ? (
                    slides.taste.topGenres.map((g, i) => (
                      <div key={g.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-white">
                            #{i + 1} {g.name}
                          </span>
                          <span className="text-fuchsia-200">{g.sharePercent}%</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-amber-400"
                            style={{ width: `${Math.max(12, g.sharePercent)}%` }}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="rounded-2xl border border-white/10 bg-black/30 p-4 text-center text-xs text-slate-400">
                      Log a few movies in your Library to reveal your genre breakdown!
                    </p>
                  )}
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4">
                <div className="text-center">
                  <p className="text-xs font-bold uppercase tracking-widest text-sky-300">
                    Your Favorite Collaborators
                  </p>
                  <h2 className="mt-1.5 text-2xl font-black text-white">
                    Most-Watched Filmmakers &amp; Stars
                  </h2>
                </div>

                {[
                  { label: "Top Director", person: slides.collaborators.topDirector },
                  { label: "Top Actor", person: slides.collaborators.topActor },
                ].map(({ label, person }) => (
                  <div
                    key={label}
                    className="flex items-center gap-4 rounded-2xl border border-white/15 bg-black/35 p-4"
                  >
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-sky-400/30 bg-[#121725]">
                      {person?.profileImageUrl ? (
                        <img
                          src={person.profileImageUrl}
                          alt={person.canonicalName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sky-300">
                          <User className="h-7 w-7" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                        {label}
                      </p>
                      {person ? (
                        <>
                          <Link
                            href={`/people/${person.personId}`}
                            className="mt-0.5 block truncate text-base font-extrabold text-white hover:text-amber-300"
                          >
                            {person.canonicalName}
                          </Link>
                          <p className="text-xs text-slate-300">
                            {person.count} {person.count === 1 ? "film" : "films"} ·{" "}
                            {person.sampleTitles.join(", ")}
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-slate-400">
                          Watch more credited films to crown your #{label.toLowerCase()}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300">
                  <Ticket className="h-7 w-7" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                    Preferred Screen Format
                  </p>
                  <h2 className="mt-2 text-4xl font-black text-white">
                    {slides.theater.favoriteFormat}
                  </h2>
                  {slides.theater.topVenue && (
                    <p className="mt-2 text-xs text-slate-300">
                      Home theater:{" "}
                      <strong className="text-white">{slides.theater.topVenue.name}</strong> (
                      {slides.theater.topVenue.visitsCount} visits)
                    </p>
                  )}
                </div>

                {slides.theater.formatBreakdown.length > 0 ? (
                  <div className="space-y-2 text-left">
                    {slides.theater.formatBreakdown.slice(0, 4).map((f) => (
                      <div
                        key={f.format}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-xs"
                      >
                        <span className="font-bold text-white">{f.label}</span>
                        <span className="font-bold text-emerald-300">
                          {f.count} ({f.sharePercent}%)
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-4 text-xs text-slate-300">
                    Log a theatrical screening in{" "}
                    <Link href="/diary" className="font-bold text-emerald-300 underline">
                      Cinema Diary
                    </Link>{" "}
                    to track IMAX, Dolby &amp; 35mm stats!
                  </div>
                )}
              </div>
            )}

            {slideIdx === 4 && (
              <div className="space-y-4 text-center">
                <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-200">
                  <Gem className="h-3.5 w-3.5" aria-hidden="true" />
                  Biggest Hidden Gem
                </div>
                {slides.hiddenGem ? (
                  <>
                    <Link
                      href={`/titles/${slides.hiddenGem.id}`}
                      className="mx-auto block w-44 overflow-hidden rounded-2xl border-2 border-rose-400/40 bg-[#121725] shadow-2xl transition hover:scale-[1.02]"
                    >
                      {slides.hiddenGem.posterUrl ? (
                        <img
                          src={optimizePosterUrl(slides.hiddenGem.posterUrl, "w342") ?? ""}
                          alt={slides.hiddenGem.canonicalTitle}
                          className="aspect-[2/3] w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[2/3] items-center justify-center text-slate-600">
                          <Film className="h-10 w-10" aria-hidden="true" />
                        </div>
                      )}
                    </Link>
                    <div>
                      <h2 className="text-2xl font-black text-white">
                        {slides.hiddenGem.canonicalTitle}
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        {slides.hiddenGem.releaseYear ?? ""}
                        {slides.hiddenGem.genres.length > 0
                          ? ` · ${slides.hiddenGem.genres.join(" / ")}`
                          : ""}
                      </p>
                      {slides.hiddenGem.userRating && (
                        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-extrabold text-amber-200">
                          <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          You rated it {slides.hiddenGem.userRating}★
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="rounded-2xl border border-white/10 bg-black/30 p-5 text-xs text-slate-300">
                    Rate films in your Library to spotlight your most underrated favorite!
                  </p>
                )}
              </div>
            )}

            {slideIdx === 5 && (
              <div className="space-y-5 text-center">
                <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
                  <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                  Your Cinema Persona
                </div>
                <div>
                  <h2 className="bg-gradient-to-r from-amber-200 via-amber-400 to-orange-400 bg-clip-text text-4xl font-black text-transparent">
                    {slides.persona.archetype}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-200">
                    {slides.persona.archetypeTagline}
                  </p>
                  <p className="mt-2 text-[11px] font-bold text-amber-300">
                    {slides.persona.signatureStat}
                  </p>
                </div>

                {slides.persona.topPosters.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 pt-2">
                    {slides.persona.topPosters.map((p) => (
                      <Link
                        key={p.id}
                        href={`/titles/${p.id}`}
                        className="overflow-hidden rounded-xl border border-white/15 bg-black/40"
                      >
                        <img
                          src={optimizePosterUrl(p.posterUrl, "w185") ?? ""}
                          alt={p.canonicalTitle}
                          className="aspect-[2/3] w-full object-cover"
                        />
                      </Link>
                    ))}
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void exportStoryPng(false)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-3 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-300 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {exporting ? "Rendering…" : "Export 9:16 Story PNG"}
                  </button>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void exportStoryPng(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    Share
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-3">
            <button
              type="button"
              disabled={slideIdx === 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs font-bold text-white transition hover:border-amber-400/50 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </button>

            <button
              type="button"
              onClick={() => void exportStoryPng(false)}
              className="text-[11px] font-bold text-amber-300 hover:underline"
            >
              Save 9:16 PNG
            </button>

            <button
              type="button"
              disabled={slideIdx === 5}
              onClick={() => setSlideIdx((i) => Math.min(5, i + 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-amber-400 hover:text-slate-950 disabled:opacity-30"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {exportNotice && (
          <p className="mt-3 text-center text-xs font-semibold text-emerald-300">
            {exportNotice}
          </p>
        )}
      </div>
    </div>
  );
}
