"use client";

import React, { useMemo } from "react";
import {
  BarChart3,
  Building2,
  Calendar,
  Eye,
  EyeOff,
  Flame,
  Lock,
  Sparkles,
  Star,
  Ticket,
} from "lucide-react";
import { formatMinorCurrency } from "@/lib/api-client";
import {
  FORMAT_META,
  getCityLabel,
  getVenueLabel,
  SCREENING_FORMAT_ORDER,
  type DiaryStatsDto,
  type PrivateVisitDto,
  type ScreeningFormat,
} from "./types";

interface DiaryPassportProps {
  visits: PrivateVisitDto[];
  stats: DiaryStatsDto | null;
  hideSpending: boolean;
  onToggleHideSpending: () => void;
  activeVenueFilter: string;
  onSelectVenueFilter: (venueName: string) => void;
  activeFormatFilter: string;
  onSelectFormatFilter: (format: string) => void;
}

export function DiaryPassport({
  visits,
  stats,
  hideSpending,
  onToggleHideSpending,
  activeVenueFilter,
  onSelectVenueFilter,
  activeFormatFilter,
  onSelectFormatFilter,
}: DiaryPassportProps) {
  const analytics = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();

    // Visits this year
    const visitsThisYear = visits.filter(
      (v) => new Date(v.visitedAt).getFullYear() === currentYear,
    ).length;

    // Average rating
    const rated = visits.filter((v) => typeof v.personalRating === "number");
    const avgRating =
      rated.length > 0
        ? rated.reduce((sum, v) => sum + (v.personalRating ?? 0), 0) / rated.length
        : null;

    // Consecutive active months streak
    const monthKeys = new Set<string>();
    for (const v of visits) {
      const d = new Date(v.visitedAt);
      if (!Number.isNaN(d.getTime())) {
        monthKeys.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
      }
    }
    let streakMonths = 0;
    const cursor = new Date(now.getFullYear(), now.getMonth(), 1);
    // Allow streak to start from current month OR previous month
    const curKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    if (!monthKeys.has(curKey)) {
      cursor.setMonth(cursor.getMonth() - 1);
    }
    for (let i = 0; i < 36; i++) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
      if (monthKeys.has(key)) {
        streakMonths += 1;
        cursor.setMonth(cursor.getMonth() - 1);
      } else {
        break;
      }
    }

    // Last 12 months bar chart
    const monthlySeries: Array<{ key: string; label: string; count: number }> = [];
    for (let offset = 11; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = new Intl.DateTimeFormat("en-US", { month: "short" }).format(d);
      monthlySeries.push({ key, label, count: 0 });
    }
    const monthLookup = new Map(monthlySeries.map((m) => [m.key, m]));
    for (const v of visits) {
      const d = new Date(v.visitedAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = monthLookup.get(key);
      if (bucket) bucket.count += 1;
    }

    // Format breakdown
    const formatCounts = new Map<ScreeningFormat, number>();
    for (const v of visits) {
      formatCounts.set(v.format, (formatCounts.get(v.format) ?? 0) + 1);
    }
    const formats = SCREENING_FORMAT_ORDER.map((fmt) => ({
      format: fmt,
      count: formatCounts.get(fmt) ?? 0,
    })).filter((f) => f.count > 0);

    // Top venues & cities
    const venueMap = new Map<string, { name: string; city: string | null; count: number }>();
    const citiesSet = new Set<string>();
    for (const v of visits) {
      const venueName = getVenueLabel(v);
      const city = getCityLabel(v);
      if (city) citiesSet.add(city.toLowerCase());
      const prev = venueMap.get(venueName);
      if (prev) prev.count += 1;
      else venueMap.set(venueName, { name: venueName, city, count: 1 });
    }
    const topVenues = [...venueMap.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);

    // Average ticket price per currency
    const avgByCurrency = (stats?.spendingByCurrency ?? []).map((s) => ({
      currencyCode: s.currencyCode,
      avgMinor: s.visitCount > 0 ? Math.round(s.totalMinor / s.visitCount) : 0,
      totalMinor: s.totalMinor,
      visitCount: s.visitCount,
    }));

    return {
      visitsThisYear,
      currentYear,
      avgRating,
      streakMonths,
      monthlySeries,
      formats,
      topVenues,
      distinctCities: citiesSet.size,
      avgByCurrency,
    };
  }, [visits, stats]);

  const maxMonthly = Math.max(1, ...analytics.monthlySeries.map((m) => m.count));
  const maxVenueCount = Math.max(1, ...analytics.topVenues.map((v) => v.count));
  const totalFormatVisits = Math.max(1, visits.length);

  return (
    <section aria-label="Cinema Passport & Spending Insights" className="space-y-4">
      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Screenings */}
        <div className="rounded-2xl border border-amber-400/25 bg-[#080b12] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
            <span className="inline-flex items-center gap-1.5">
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              Screenings
            </span>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
              {analytics.visitsThisYear} in {analytics.currentYear}
            </span>
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-white">
            {stats?.totalVisits ?? visits.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {stats?.distinctFilms ?? visits.length} unique films logged
          </p>
        </div>

        {/* Venues & Cities */}
        <div className="rounded-2xl border border-sky-400/25 bg-[#080b12] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-sky-300">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              Cinema Passport
            </span>
            <span className="text-[10px] text-slate-400">
              {analytics.distinctCities} {analytics.distinctCities === 1 ? "city" : "cities"}
            </span>
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-white">
            {stats?.distinctCinemas ?? analytics.topVenues.length}
          </p>
          <p className="mt-1 truncate text-xs text-slate-400">
            {stats?.mostVisitedVenue
              ? `Top: ${stats.mostVisitedVenue.name}`
              : "Log screenings to stamp venues"}
          </p>
        </div>

        {/* Streak & Rating */}
        <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-300">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              Streak &amp; Score
            </span>
            {analytics.avgRating !== null && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-amber-300">
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                {analytics.avgRating.toFixed(1)}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold tracking-tight text-white">
              {analytics.streakMonths}
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {analytics.streakMonths === 1 ? "mo streak" : "mos streak"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Consecutive months at the cinema
          </p>
        </div>

        {/* Ticket Spending with Privacy Eye Toggle */}
        <div className="rounded-2xl border border-emerald-400/25 bg-[#080b12] p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-300">
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Ticket Spend
            </span>
            <button
              type="button"
              onClick={onToggleHideSpending}
              aria-label={hideSpending ? "Reveal ticket spending" : "Hide ticket spending"}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300 transition hover:border-emerald-400/40 hover:text-white"
            >
              {hideSpending ? (
                <>
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  Show
                </>
              ) : (
                <>
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                  Hide
                </>
              )}
            </button>
          </div>
          <p className="mt-2 truncate text-2xl font-extrabold tracking-tight text-emerald-300 sm:text-3xl">
            {hideSpending
              ? "••••••"
              : analytics.avgByCurrency.length > 0
                ? analytics.avgByCurrency
                    .map((s) => formatMinorCurrency(s.totalMinor, s.currencyCode))
                    .join(" · ")
                : "—"}
          </p>
          <p className="mt-1 truncate text-xs text-slate-400">
            {hideSpending
              ? "Hidden for privacy"
              : analytics.avgByCurrency.length > 0
                ? `Avg ${formatMinorCurrency(
                    analytics.avgByCurrency[0]!.avgMinor,
                    analytics.avgByCurrency[0]!.currencyCode,
                  )} / ticket`
                : "Private — only visible to you"}
          </p>
        </div>
      </div>

      {/* Visual Breakdown Grid */}
      {visits.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* 1. Visits by Month (Last 12 Months) */}
          <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-500/10 text-amber-300">
                <Calendar className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Visits by Month</h3>
                <p className="text-[11px] text-slate-400">Rolling 12-month cinema cadence</p>
              </div>
            </div>

            <div className="mt-5">
              <div className="grid h-28 grid-cols-12 items-end gap-1">
                {analytics.monthlySeries.map((m) => {
                  const pct = m.count > 0 ? Math.max(14, Math.round((m.count / maxMonthly) * 100)) : 5;
                  return (
                    <div
                      key={m.key}
                      className="flex h-full flex-col items-center justify-end gap-1"
                      title={`${m.label}: ${m.count} ${m.count === 1 ? "visit" : "visits"}`}
                    >
                      <span className="text-[9px] font-bold text-slate-300">
                        {m.count > 0 ? m.count : ""}
                      </span>
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t ${
                          m.count > 0
                            ? "bg-gradient-to-t from-amber-500/80 to-amber-300"
                            : "bg-white/5"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 grid grid-cols-12 gap-1 text-center text-[9px] font-medium text-slate-500">
                {analytics.monthlySeries.map((m, idx) => (
                  <span key={m.key}>{idx % 2 === 0 ? m.label.slice(0, 1) : ""}</span>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Format Breakdown */}
          <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10 text-violet-300">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Screening Formats</h3>
                  <p className="text-[11px] text-slate-400">Tap any format to filter</p>
                </div>
              </div>
              {activeFormatFilter && (
                <button
                  type="button"
                  onClick={() => onSelectFormatFilter("")}
                  className="text-[11px] font-semibold text-amber-300 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {analytics.formats.map(({ format, count }) => {
                const meta = FORMAT_META[format];
                const pct = Math.max(8, Math.round((count / totalFormatVisits) * 100));
                const active = activeFormatFilter === format;
                return (
                  <button
                    key={format}
                    type="button"
                    onClick={() => onSelectFormatFilter(active ? "" : format)}
                    className={`block w-full rounded-lg p-1.5 text-left transition ${
                      active ? "bg-amber-400/15 ring-1 ring-amber-400/40" : "hover:bg-white/5"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">{meta.label}</span>
                      <span className="text-[11px] text-slate-400">
                        {count} ({Math.round((count / totalFormatVisits) * 100)}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/5">
                      <div
                        style={{ width: `${pct}%`, backgroundColor: meta.accentHex }}
                        className="h-full rounded-full"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Top Venues Leaderboard */}
          <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-400/25 bg-teal-500/10 text-teal-300">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Top Venues</h3>
                  <p className="text-[11px] text-slate-400">Your favorite movie theaters</p>
                </div>
              </div>
              {activeVenueFilter && (
                <button
                  type="button"
                  onClick={() => onSelectVenueFilter("")}
                  className="text-[11px] font-semibold text-amber-300 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {analytics.topVenues.map((venue, idx) => {
                const pct = Math.max(10, Math.round((venue.count / maxVenueCount) * 100));
                const active = activeVenueFilter === venue.name;
                return (
                  <button
                    key={venue.name}
                    type="button"
                    onClick={() => onSelectVenueFilter(active ? "" : venue.name)}
                    className={`block w-full rounded-lg p-1.5 text-left transition ${
                      active ? "bg-teal-400/15 ring-1 ring-teal-400/40" : "hover:bg-white/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-200">
                        <span className="mr-1.5 text-[10px] text-slate-500">#{idx + 1}</span>
                        {venue.name}
                        {venue.city && (
                          <span className="ml-1 text-[10px] font-normal text-slate-400">
                            · {venue.city}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-teal-300">
                        {venue.count}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-300"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
