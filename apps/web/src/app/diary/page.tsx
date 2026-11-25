"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, Lock, MapPin, Plus, Star, Ticket } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, formatMinorCurrency, formatShortDate } from "@/lib/api-client";

interface PrivateVisitSummaryDto {
  id: string;
  titleId: string;
  title: { canonicalTitle: string; releaseYear: number | null; posterUrl: string | null } | null;
  manualCinemaName: string | null;
  cinema: { name: string; city: string } | null;
  city: string | null;
  visitedAt: string;
  format: string;
  seat: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  personalRating: number | null;
  story: string | null;
  visibility: string;
  media: Array<{ id: string; kind: string; thumbnailUrl: string | null }>;
}

interface DiaryStatsDto {
  totalVisits: number;
  distinctFilms: number;
  distinctCinemas: number;
  mostVisitedVenue: { name: string; city: string | null; visits: number } | null;
  spendingByCurrency: Array<{ currencyCode: string; totalMinor: number; visitCount: number }>;
}

export default function DiaryPage() {
  const { account, loading: authLoading } = useAuth();
  const [visits, setVisits] = useState<PrivateVisitSummaryDto[]>([]);
  const [stats, setStats] = useState<DiaryStatsDto | null>(null);
  const [formatFilter, setFormatFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!account) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = formatFilter ? `?format=${formatFilter}` : "";
      const [vRes, sRes] = await Promise.all([
        apiRequest<{ items: PrivateVisitSummaryDto[] }>(`/v1/cinema-visits${qs}`),
        apiRequest<DiaryStatsDto>("/v1/cinema-visits/stats"),
      ]);
      setVisits(vRes.items);
      setStats(sRes);
    } finally {
      setLoading(false);
    }
  }, [account, formatFilter]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  if (!authLoading && !account) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#111521] p-8 text-center">
        <Ticket className="mx-auto h-10 w-10 text-amber-400" aria-hidden="true" />
        <h1 className="mt-3 text-2xl font-bold text-white">Personal Cinema Visit Diary</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
          Record every theatrical screening, keep ticket photos private with automatic EXIF removal,
          and build your permanent cinema timeline.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Link
            href="/signup"
            className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950"
          >
            Start your diary
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-slate-700 px-5 py-2.5 text-sm text-slate-200"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Cinema Visit Diary</h1>
          <p className="mt-1 text-sm text-slate-400">
            Your private timeline of real cinema screenings, seats, spending, and photo memories.
          </p>
        </div>
        <Link
          href="/diary/new"
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Log Cinema Visit
        </Link>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Total Visits</p>
            <p className="mt-1 text-2xl font-bold text-white">{stats.totalVisits}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Distinct Venues</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{stats.distinctCinemas}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Most Visited Venue</p>
            <p className="mt-1 truncate text-sm font-semibold text-white">
              {stats.mostVisitedVenue ? stats.mostVisitedVenue.name : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-400">Ticket Spending</p>
              <Badge variant="slate">
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                Private
              </Badge>
            </div>
            <p className="mt-1 text-sm font-semibold text-emerald-300">
              {stats.spendingByCurrency.length > 0
                ? stats.spendingByCurrency
                    .map((s) => formatMinorCurrency(s.totalMinor, s.currencyCode))
                    .join(" • ")
                : "—"}
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <label htmlFor="format-filter" className="text-xs text-slate-400">
          Format:
        </label>
        <select
          id="format-filter"
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
        >
          <option value="">All Formats</option>
          <option value="TWO_D">2D</option>
          <option value="THREE_D">3D</option>
          <option value="IMAX">IMAX</option>
          <option value="DOLBY">Dolby</option>
          <option value="FOUR_DX">4DX</option>
          <option value="OTHER">Other</option>
        </select>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : visits.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-10 text-center text-sm text-slate-400">
          No cinema visits logged yet.{" "}
          <Link href="/diary/new" className="text-amber-400 hover:underline">
            Log your first cinema memory
          </Link>
          .
        </div>
      ) : (
        <div className="space-y-3">
          {visits.map((v) => (
            <Link
              key={v.id}
              href={`/diary/${v.id}`}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#111521] p-5 transition hover:border-amber-500/50"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-white">
                    {v.title?.canonicalTitle ?? "Canonical Film"}
                  </h2>
                  <Badge variant="gold">{v.format.replace("_", " ")}</Badge>
                  <Badge variant="slate">{v.visibility}</Badge>
                  {v.personalRating !== null && (
                    <Badge variant="emerald">
                      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                      {v.personalRating}/5
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatShortDate(v.visitedAt)}
                  </span>
                  {(v.cinema?.name ?? v.manualCinemaName) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {v.cinema?.name ?? v.manualCinemaName}
                      {v.cinema?.city ?? v.city ? `, ${v.cinema?.city ?? v.city}` : ""}
                    </span>
                  )}
                  {v.seat && <span>Seat: {v.seat}</span>}
                  {v.ticketPriceMinor !== null && (
                    <span>{formatMinorCurrency(v.ticketPriceMinor, v.currencyCode)}</span>
                  )}
                </div>

                {v.story && <p className="line-clamp-2 text-sm text-slate-300">{v.story}</p>}
              </div>

              <span className="text-xs font-medium text-amber-400">View memory →</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
