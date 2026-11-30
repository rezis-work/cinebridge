"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BookmarkPlus,
  Check,
  Compass,
  Crown,
  Download,
  Film,
  Globe,
  Loader2,
  MapPin,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import worldMapData from "@/lib/world-map-paths.json";
import { useAuth } from "@/components/auth-provider";

interface MapCountryShape {
  code: string;
  name: string;
  d: string;
  cx: number;
  cy: number;
}

interface MapPin {
  code: string;
  name: string;
  cx: number;
  cy: number;
}

interface CountryStatDto {
  code: string;
  continent: string | null;
  watchedCount: number;
  catalogCount: number;
  avgRating: number | null;
  sampleTitles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    userRating: number | null;
  }>;
}

interface ContinentDto {
  key: string;
  label: string;
  exploredCount: number;
  availableCount: number;
  watchedFilms: number;
}

interface AtlasOverviewResponse {
  mode: "personal" | "user" | "catalog";
  subject: { username: string; displayName: string } | null;
  summary: {
    countriesExplored: number;
    totalCatalogCountries: number;
    continentsUnlocked: number;
    totalContinents: number;
    totalWatchedFilms: number;
    topCountry: { code: string; watchedCount: number } | null;
    tierLabel: string;
    nextTierGoal: number | null;
  };
  continents: ContinentDto[];
  countries: CountryStatDto[];
  catalogCounts: Record<string, number>;
}

interface CountryDossierResponse {
  code: string;
  continent: string | null;
  totalCatalogFilms: number;
  watchedCount: number;
  avgRating: number | null;
  watchedFilms: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    posterUrl: string | null;
    genres: string[];
    director: string | null;
    userRating: number | null;
  }>;
  unseenGems: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    posterUrl: string | null;
    genres: string[];
    director: string | null;
    inWatchlist: boolean;
  }>;
}

interface StampNextRecommendation {
  countryCode: string;
  continent: string | null;
  catalogCountInCountry: number;
  title: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    overview: string | null;
    posterUrl: string | null;
    genres: string[];
    director: string | null;
  };
}

interface ExplorerLeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  countriesCount: number;
  continentsCount: number;
  totalFilms: number;
  tierLabel: string;
  sampleCodes: string[];
  isViewer: boolean;
}

const MAP_COUNTRIES = worldMapData.countries as MapCountryShape[];
const MAP_PINS = worldMapData.pins as MapPin[];

const COUNTRY_NAMES: Record<string, string> = Object.fromEntries([
  ...MAP_COUNTRIES.map((c) => [c.code, c.name]),
  ...MAP_PINS.map((p) => [p.code, p.name]),
]);

function codeToFlag(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "🌍";
  const a = 0x1f1e6 + upper.charCodeAt(0) - 65;
  const b = 0x1f1e6 + upper.charCodeAt(1) - 65;
  return String.fromCodePoint(a, b);
}

function getCountryName(code: string): string {
  return COUNTRY_NAMES[code.toUpperCase()] ?? code.toUpperCase();
}

function getCountryFill(
  watchedCount: number,
  catalogCount: number,
  isCatalogMode: boolean,
  selected: boolean,
  hovered: boolean,
): string {
  if (selected) return "#fde68a";
  const metric = isCatalogMode ? catalogCount : watchedCount;
  if (metric >= 10) return hovered ? "#fcd34d" : "#fbbf24";
  if (metric >= 3) return hovered ? "#f59e0b" : "#d97706";
  if (metric >= 1) return hovered ? "#d97706" : "#9a3412";
  if (catalogCount > 0) return hovered ? "#334155" : "#1b2436";
  return hovered ? "#1e293b" : "#101521";
}

function WorldAtlasContent() {
  const { account } = useAuth();
  const searchParams = useSearchParams();
  const userParam = searchParams.get("user");

  const [overview, setOverview] = useState<AtlasOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [dossier, setDossier] = useState<CountryDossierResponse | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  const [continentFilter, setContinentFilter] = useState<string>("ALL");
  const [countrySearch, setCountrySearch] = useState("");
  const [stampRec, setStampRec] = useState<StampNextRecommendation | null>(null);
  const [stamping, setStamping] = useState(false);
  const [seenStampCodes, setSeenStampCodes] = useState<string[]>([]);

  const [lbScope, setLbScope] = useState<"global" | "friends">("global");
  const [leaderboard, setLeaderboard] = useState<ExplorerLeaderboardEntry[]>([]);
  const [watchlistedIds, setWatchlistedIds] = useState<Set<string>>(new Set());
  const [exportingPng, setExportingPng] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const qs = userParam ? `?username=${encodeURIComponent(userParam)}` : "";
      const res = await apiRequest<AtlasOverviewResponse>(`/v1/atlas/overview${qs}`);
      setOverview(res);
    } catch {
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [userParam]);

  const loadLeaderboard = useCallback(async (scope: "global" | "friends") => {
    try {
      const res = await apiRequest<{ entries: ExplorerLeaderboardEntry[] }>(
        `/v1/atlas/leaderboard?scope=${scope}&limit=12`,
      );
      setLeaderboard(res.entries ?? []);
    } catch {
      setLeaderboard([]);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, account?.user.id]);

  useEffect(() => {
    void loadLeaderboard(lbScope);
  }, [lbScope, loadLeaderboard]);

  const openCountryDossier = useCallback(async (code: string) => {
    const upper = code.toUpperCase();
    setSelectedCode(upper);
    setLoadingDossier(true);
    try {
      const res = await apiRequest<CountryDossierResponse>(`/v1/atlas/country/${upper}`);
      setDossier(res);
    } catch {
      setDossier(null);
    } finally {
      setLoadingDossier(false);
    }
  }, []);

  const handleStampNext = async () => {
    setStamping(true);
    try {
      const exclude = seenStampCodes.slice(-15).join(",");
      const res = await apiRequest<{ recommendation: StampNextRecommendation | null }>(
        `/v1/atlas/stamp-next?continent=${continentFilter}${exclude ? `&exclude=${encodeURIComponent(exclude)}` : ""}`,
      );
      if (!res.recommendation) {
        showToast("You've explored every available country in this region!");
        setStampRec(null);
        return;
      }
      setStampRec(res.recommendation);
      setSeenStampCodes((prev) => [...prev, res.recommendation!.countryCode]);
      void openCountryDossier(res.recommendation.countryCode);
    } catch {
      showToast("Could not spin the World Atlas right now.");
    } finally {
      setStamping(false);
    }
  };

  const handleAddToWatchlist = async (titleId: string, titleName: string) => {
    if (!account) {
      showToast("Sign in to add films to your Watchlist.");
      return;
    }
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setWatchlistedIds((prev) => new Set(prev).add(titleId));
      showToast(`Added "${titleName}" to your Watchlist!`);
    } catch {
      showToast("Could not update Watchlist.");
    }
  };

  const watchedByCode = useMemo(() => {
    const map = new Map<string, CountryStatDto>();
    for (const c of overview?.countries ?? []) {
      map.set(c.code.toUpperCase(), c);
    }
    return map;
  }, [overview]);

  const isCatalogMode = overview?.mode === "catalog";

  const exportAtlasPng = async () => {
    if (!overview) return;
    setExportingPng(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 960;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const bg = ctx.createLinearGradient(0, 0, 1600, 960);
      bg.addColorStop(0, "#0b1020");
      bg.addColorStop(0.55, "#070a12");
      bg.addColorStop(1, "#181108");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1600, 960);

      // Header
      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 28px system-ui, -apple-system, sans-serif";
      ctx.fillText("CINEBRIDGE · WORLD CINEMA ATLAS", 64, 78);

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 44px system-ui, -apple-system, sans-serif";
      const headline = overview.subject
        ? `${overview.subject.displayName}'s Cinema Map — ${overview.summary.countriesExplored} Countries`
        : `Global Cinema Map — ${overview.summary.totalCatalogCountries} Countries`;
      ctx.fillText(headline, 64, 134);

      // Render real Natural Earth paths using Path2D
      ctx.save();
      ctx.translate(80, 175);
      ctx.scale(1.44, 1.32);
      for (const shape of MAP_COUNTRIES) {
        const w = watchedByCode.get(shape.code)?.watchedCount ?? 0;
        const cat = overview.catalogCounts[shape.code] ?? 0;
        const p2d = new Path2D(shape.d);
        ctx.fillStyle = getCountryFill(w, cat, isCatalogMode, false, false);
        ctx.fill(p2d);
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 0.6;
        ctx.stroke(p2d);
      }
      ctx.restore();

      // Footer stats
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${overview.summary.continentsUnlocked}/6 Continents  ·  ${overview.summary.totalWatchedFilms} Watched Films  ·  ${overview.summary.tierLabel}`,
        64,
        908,
      );
      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 24px system-ui, -apple-system, sans-serif";
      ctx.fillText("cinebridge-delta.vercel.app/atlas", 1120, 908);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cinebridge-world-atlas-${overview.subject?.username ?? "global"}.png`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Saved World Cinema Atlas PNG (1600×960)!");
    } catch {
      showToast("Could not export map PNG.");
    } finally {
      setExportingPng(false);
    }
  };

  const quickSearchMatches = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return [];
    const all = [
      ...MAP_COUNTRIES.map((c) => ({ code: c.code, name: c.name })),
      ...MAP_PINS.map((p) => ({ code: p.code, name: p.name })),
    ];
    return all
      .filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q)
      .slice(0, 6);
  }, [countrySearch]);

  const hoveredInfo = hoveredCode
    ? {
        code: hoveredCode,
        name: getCountryName(hoveredCode),
        flag: codeToFlag(hoveredCode),
        watched: watchedByCode.get(hoveredCode)?.watchedCount ?? 0,
        avgRating: watchedByCode.get(hoveredCode)?.avgRating ?? null,
        catalog: overview?.catalogCounts[hoveredCode] ?? 0,
      }
    : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Hero Header */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#0f172a] via-[#0b0f1b] to-[#1d1408] p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                World Cinema Atlas
              </span>
              {overview && (
                <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                  {overview.summary.tierLabel}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              {overview?.mode === "user" && overview.subject
                ? `${overview.subject.displayName}'s Cinema Map`
                : "Your World Cinema Scratch-Off Map"}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {isCatalogMode
                ? "Exploring CineBridge's global cinema catalog. Sign in to light up your personal country map, track continents unlocked, and stamp new nations!"
                : "Click any glowing or dark country to inspect films you've watched and discover acclaimed unseen gems to stamp new nations onto your Cinema Passport."}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={stamping}
              onClick={() => void handleStampNext()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-50"
            >
              {stamping ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Shuffle className="h-4 w-4" aria-hidden="true" />
              )}
              Stamp a New Country Tonight
            </button>
            <button
              type="button"
              disabled={exportingPng || !overview}
              onClick={() => void exportAtlasPng()}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:border-amber-400/45 disabled:opacity-50"
            >
              <Download className="h-4 w-4 text-amber-300" aria-hidden="true" />
              {exportingPng ? "Rendering…" : "Export Map PNG"}
            </button>
          </div>
        </div>

        {/* Summary KPI Bar */}
        {overview && (
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {isCatalogMode ? "Catalog Countries" : "Countries Unlocked"}
              </p>
              <p className="mt-1 text-2xl font-black text-amber-300">
                {isCatalogMode
                  ? overview.summary.totalCatalogCountries
                  : overview.summary.countriesExplored}
                {!isCatalogMode && (
                  <span className="ml-1 text-xs font-semibold text-slate-400">
                    / {overview.summary.totalCatalogCountries}
                  </span>
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Continents
              </p>
              <p className="mt-1 text-2xl font-black text-white">
                {isCatalogMode ? 6 : overview.summary.continentsUnlocked}
                <span className="ml-1 text-xs font-semibold text-slate-400">/ 6</span>
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Top Nation
              </p>
              <p className="mt-1 truncate text-lg font-black text-white">
                {overview.summary.topCountry
                  ? `${codeToFlag(overview.summary.topCountry.code)} ${getCountryName(overview.summary.topCountry.code)}`
                  : "Start Exploring"}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Passport Milestone
              </p>
              <p className="mt-1 text-sm font-extrabold text-emerald-300">
                {overview.summary.nextTierGoal
                  ? `${overview.summary.nextTierGoal - overview.summary.countriesExplored} more to next tier`
                  : "Max Cartographer Tier!"}
              </p>
            </div>
          </div>
        )}
      </header>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-amber-400/40 bg-[#121725] px-4 py-2.5 text-xs font-bold text-amber-100 shadow-2xl sm:bottom-6"
        >
          {toast}
        </div>
      )}

      {/* Stamp-a-New-Country Spotlight Card */}
      {stampRec && (
        <div className="rounded-3xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-[#0d111b] to-[#0d111b] p-5">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <Link
              href={`/titles/${stampRec.title.id}`}
              className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-amber-400/40 bg-[#080b12]"
            >
              {stampRec.title.posterUrl ? (
                <img
                  src={optimizePosterUrl(stampRec.title.posterUrl, "w185") ?? ""}
                  alt={stampRec.title.canonicalTitle}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-600">
                  <Film className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
            </Link>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black uppercase text-slate-950">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  New Passport Stamp Pick
                </span>
                <span className="text-xs font-extrabold text-amber-200">
                  {codeToFlag(stampRec.countryCode)} {getCountryName(stampRec.countryCode)}
                </span>
              </div>
              <Link
                href={`/titles/${stampRec.title.id}`}
                className="block text-lg font-black text-white hover:text-amber-300"
              >
                {stampRec.title.canonicalTitle}
                {stampRec.title.releaseYear ? ` (${stampRec.title.releaseYear})` : ""}
              </Link>
              <p className="line-clamp-2 text-xs text-slate-300">
                {stampRec.title.director ? `Directed by ${stampRec.title.director} · ` : ""}
                {stampRec.title.overview ?? "Acclaimed international film ready to watch."}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                disabled={watchlistedIds.has(stampRec.title.id)}
                onClick={() =>
                  void handleAddToWatchlist(stampRec.title.id, stampRec.title.canonicalTitle)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
              >
                {watchlistedIds.has(stampRec.title.id) ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {watchlistedIds.has(stampRec.title.id) ? "In Watchlist" : "Add to Watchlist"}
              </button>
              <button
                type="button"
                onClick={() => void handleStampNext()}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400/45"
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                Spin Again
              </button>
              <button
                type="button"
                onClick={() => setStampRec(null)}
                aria-label="Dismiss stamp pick"
                className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive World Map + Country Dossier Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Map Canvas Column */}
        <section className="space-y-4 lg:col-span-8">
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#090d17] p-4 sm:p-5">
            {/* Map Controls: Search + Heatmap Legend */}
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Jump to country (e.g. Georgia, Japan)…"
                  className="w-full rounded-xl border border-white/10 bg-[#0d1220] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                {quickSearchMatches.length > 0 && (
                  <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-white/15 bg-[#0e1424] p-1 shadow-2xl">
                    {quickSearchMatches.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => {
                          setCountrySearch("");
                          void openCountryDossier(c.code);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-amber-400/20 hover:text-amber-100"
                      >
                        <span>
                          {codeToFlag(c.code)} {c.name}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{c.code}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1b2436] ring-1 ring-white/15" />
                  Unexplored
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#9a3412]" />
                  1–2 films
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#d97706]" />
                  3–9 films
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#fbbf24]" />
                  10+ films
                </span>
              </div>
            </div>

            {/* Interactive SVG World Map */}
            <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-b from-[#070b15] to-[#0a1020]">
              {loading ? (
                <div className="flex aspect-[1000/520] items-center justify-center text-xs text-slate-400">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
                  Drawing your World Cinema Atlas…
                </div>
              ) : (
                <svg
                  viewBox={`0 0 ${worldMapData.width} ${worldMapData.height}`}
                  className="h-auto w-full select-none"
                  role="img"
                  aria-label="Interactive World Cinema Map"
                >
                  {/* Subtle ocean latitude grid lines */}
                  {[130, 260, 390].map((y) => (
                    <line
                      key={y}
                      x1="0"
                      y1={y}
                      x2="1000"
                      y2={y}
                      stroke="rgba(255,255,255,0.03)"
                      strokeDasharray="4 6"
                    />
                  ))}

                  {MAP_COUNTRIES.map((c) => {
                    const watched = watchedByCode.get(c.code)?.watchedCount ?? 0;
                    const catalog = overview?.catalogCounts[c.code] ?? 0;
                    const isSelected = selectedCode === c.code;
                    const isHovered = hoveredCode === c.code;
                    const fill = getCountryFill(
                      watched,
                      catalog,
                      Boolean(isCatalogMode),
                      isSelected,
                      isHovered,
                    );
                    return (
                      <path
                        key={c.code}
                        d={c.d}
                        fill={fill}
                        stroke={
                          isSelected
                            ? "#ffffff"
                            : isHovered
                              ? "#fde68a"
                              : "rgba(255,255,255,0.14)"
                        }
                        strokeWidth={isSelected ? 1.4 : isHovered ? 1 : 0.45}
                        className="cursor-pointer transition-colors duration-200"
                        onMouseEnter={() => setHoveredCode(c.code)}
                        onMouseLeave={() => setHoveredCode(null)}
                        onClick={() => void openCountryDossier(c.code)}
                      />
                    );
                  })}

                  {/* City-state cinema hotspots (Hong Kong, Singapore, Malta) */}
                  {MAP_PINS.map((pin) => {
                    const watched = watchedByCode.get(pin.code)?.watchedCount ?? 0;
                    const catalog = overview?.catalogCounts[pin.code] ?? 0;
                    const isSelected = selectedCode === pin.code;
                    const isHovered = hoveredCode === pin.code;
                    return (
                      <circle
                        key={pin.code}
                        cx={pin.cx}
                        cy={pin.cy}
                        r={isSelected || isHovered ? 5.5 : 3.8}
                        fill={getCountryFill(
                          watched,
                          catalog,
                          Boolean(isCatalogMode),
                          isSelected,
                          isHovered,
                        )}
                        stroke="#fef08a"
                        strokeWidth={1}
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => setHoveredCode(pin.code)}
                        onMouseLeave={() => setHoveredCode(null)}
                        onClick={() => void openCountryDossier(pin.code)}
                      />
                    );
                  })}
                </svg>
              )}

              {/* Live Hover Status Strip */}
              <div className="flex min-h-[38px] items-center justify-between border-t border-white/[0.06] bg-[#080c16]/95 px-3.5 py-2 text-xs">
                {hoveredInfo ? (
                  <>
                    <span className="font-extrabold text-white">
                      {hoveredInfo.flag} {hoveredInfo.name}
                    </span>
                    <span className="text-[11px] text-amber-200">
                      {!isCatalogMode
                        ? hoveredInfo.watched > 0
                          ? `${hoveredInfo.watched} watched${hoveredInfo.avgRating ? ` · avg ★${hoveredInfo.avgRating}` : ""} · ${hoveredInfo.catalog} in catalog`
                          : hoveredInfo.catalog > 0
                            ? `Unexplored · ${hoveredInfo.catalog} films waiting in catalog — click to explore`
                            : "Unexplored territory"
                        : `${hoveredInfo.catalog} films in CineBridge catalog`}
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Hover or click any country on the map to open its Cinema Dossier
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 6 Continent Progress Cards */}
          {overview && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {overview.continents.map((cont) => {
                const pct =
                  cont.availableCount > 0
                    ? Math.min(100, Math.round((cont.exploredCount / cont.availableCount) * 100))
                    : 0;
                const active = continentFilter === cont.key;
                return (
                  <button
                    key={cont.key}
                    type="button"
                    onClick={() =>
                      setContinentFilter((prev) => (prev === cont.key ? "ALL" : cont.key))
                    }
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? "border-amber-400 bg-amber-400/10"
                        : "border-white/10 bg-[#0d111b] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white">{cont.label}</span>
                      <span className="font-mono text-[11px] font-bold text-amber-300">
                        {isCatalogMode
                          ? `${cont.availableCount} nations`
                          : `${cont.exploredCount}/${cont.availableCount}`}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                        style={{ width: `${isCatalogMode ? 100 : Math.max(4, pct)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[10px] text-slate-400">
                      {isCatalogMode
                        ? "Click to filter Stamp Roulette"
                        : `${cont.watchedFilms} films watched`}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Country Dossier OR World Explorers Leaderboard */}
        <aside className="space-y-5 lg:col-span-4">
          {/* Selected Country Cinema Dossier */}
          <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            {selectedCode ? (
              loadingDossier ? (
                <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
                  Opening {getCountryName(selectedCode)} dossier…
                </div>
              ) : dossier ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-2xl font-black text-white">
                        {codeToFlag(dossier.code)} {getCountryName(dossier.code)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {dossier.watchedCount} watched · {dossier.totalCatalogFilms} catalog films
                        {dossier.avgRating ? ` · avg ★${dossier.avgRating}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCode(null);
                        setDossier(null);
                      }}
                      aria-label="Close country dossier"
                      className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {dossier.watchedFilms.length > 0 && (
                    <div>
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        Your Watched Films ({dossier.watchedFilms.length})
                      </p>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                        {dossier.watchedFilms.map((f) => (
                          <Link
                            key={f.id}
                            href={`/titles/${f.id}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/20 bg-emerald-950/20 px-3 py-2 text-xs hover:border-emerald-400/45"
                          >
                            <span className="truncate font-bold text-white">
                              {f.canonicalTitle}
                              {f.releaseYear ? ` (${f.releaseYear})` : ""}
                            </span>
                            {f.userRating && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 font-bold text-amber-300">
                                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                                {f.userRating}
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Unseen Gems to Unlock ({dossier.unseenGems.length})
                    </p>
                    {dossier.unseenGems.length > 0 ? (
                      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                        {dossier.unseenGems.map((film) => {
                          const poster = optimizePosterUrl(film.posterUrl, "w185");
                          const isSaved = film.inWatchlist || watchlistedIds.has(film.id);
                          return (
                            <div
                              key={film.id}
                              className="flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#080b12] p-2"
                            >
                              <Link
                                href={`/titles/${film.id}`}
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
                                  className="block truncate text-xs font-extrabold text-white hover:text-amber-300"
                                >
                                  {film.canonicalTitle}
                                </Link>
                                <p className="truncate text-[10px] text-slate-400">
                                  {film.releaseYear ?? ""}
                                  {film.director ? ` · ${film.director}` : ""}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={isSaved}
                                onClick={() =>
                                  void handleAddToWatchlist(film.id, film.canonicalTitle)
                                }
                                className="shrink-0 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-extrabold text-amber-200 hover:bg-amber-400 hover:text-slate-950 disabled:opacity-55"
                              >
                                {isSaved ? "Saved ✓" : "+ Watchlist"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-400">
                        No catalog titles listed for {getCountryName(dossier.code)} yet.
                      </p>
                    )}
                  </div>
                </div>
              ) : null
            ) : (
              <div className="space-y-3 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
                  <MapPin className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="text-sm font-extrabold text-white">Click Any Country to Inspect</h2>
                <p className="text-xs text-slate-400">
                  Tap a glowing country to revisit films you&apos;ve seen, or tap a dark country to
                  discover acclaimed cinema from that nation!
                </p>
                {/* Quick Cinema Powerhouse Shortcuts */}
                <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                  {["GE", "KR", "JP", "FR", "IT", "IR", "GB", "US", "MX", "IN"].map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => void openCountryDossier(code)}
                      className="rounded-xl border border-white/10 bg-[#080b12] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400/45 hover:text-amber-200"
                    >
                      {codeToFlag(code)} {code}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* World Explorers Leaderboard */}
          <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-white">Top World Explorers</h2>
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
                    href={`/atlas?user=${entry.username}`}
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
                        <p className="mt-0.5 truncate text-[11px]">
                          {entry.sampleCodes.map((c) => codeToFlag(c)).join(" ")}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-black text-amber-300">
                        {entry.countriesCount} {entry.countriesCount === 1 ? "nation" : "nations"}
                      </p>
                      <p className="text-[10px] text-slate-500">{entry.continentsCount}/6 cont.</p>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                  <Compass className="mx-auto mb-2 h-6 w-6 text-amber-300/70" aria-hidden="true" />
                  Log watched films to climb the World Cinema Explorers leaderboard!
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function WorldAtlasPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center text-xs text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
          Loading World Cinema Atlas…
        </div>
      }
    >
      <WorldAtlasContent />
    </Suspense>
  );
}
