"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Heart, Star } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, formatShortDate } from "@/lib/api-client";

interface WatchEntryDto {
  id: string;
  titleId: string;
  status: string;
  isFavorite: boolean;
  rewatchCount: number;
  watchedAt: string | null;
  rating: number | null;
  title: {
    id: string;
    type: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
}

interface WatchStatsDto {
  totalEntries: number;
  favoritesCount: number;
  ratedCount: number;
  averageRating: number | null;
  distinctCountries: string[];
  completedSeriesCount: number;
}

export default function LibraryPage() {
  const { account, loading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [entries, setEntries] = useState<WatchEntryDto[]>([]);
  const [stats, setStats] = useState<WatchStatsDto | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!account) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : "";
      const [listRes, statsRes] = await Promise.all([
        apiRequest<{ items: WatchEntryDto[] }>(`/v1/me/watch-history${qs}`),
        apiRequest<WatchStatsDto>("/v1/me/watch-history/stats"),
      ]);
      setEntries(listRes.items);
      setStats(statsRes);
    } finally {
      setLoading(false);
    }
  }, [account, statusFilter]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const handleExport = async () => {
    const data = await apiRequest<Record<string, unknown>>("/v1/me/watch-history/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cinebridge-watch-history.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authLoading && !account) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#111521] p-8 text-center">
        <h1 className="text-2xl font-bold text-white">Personal Viewing Library</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to track watchlists, ratings, episode progress, and annual stats.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Personal Library</h1>
          <p className="mt-1 text-sm text-slate-400">
            Watchlist, watched history, favorites, and first-party data export.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExport()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-amber-400"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export JSON
        </button>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Tracked Titles</p>
            <p className="mt-1 text-2xl font-bold text-white">{stats.totalEntries}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Favorites</p>
            <p className="mt-1 text-2xl font-bold text-rose-300">{stats.favoritesCount}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Average Rating</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">
              {stats.averageRating ? `${stats.averageRating}/5` : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-4">
            <p className="text-xs text-slate-400">Countries Explored</p>
            <p className="mt-1 text-2xl font-bold text-emerald-300">
              {stats.distinctCountries.length}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter library by status">
        {[
          { value: "", label: "All" },
          { value: "WATCH_LATER", label: "Watch Later" },
          { value: "WATCHING", label: "Watching" },
          { value: "WATCHED", label: "Watched" },
          { value: "REWATCH", label: "Rewatch" },
          { value: "DROPPED", label: "Dropped" },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.value}
            onClick={() => setStatusFilter(tab.value)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              statusFilter === tab.value
                ? "border-amber-400 bg-amber-500 text-slate-950"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-8 text-center text-sm text-slate-400">
          No titles tracked yet.{" "}
          <Link href="/" className="text-amber-400 hover:underline">
            Explore the catalog
          </Link>{" "}
          to start your library.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {entries.map((entry) => (
            <Link
              key={entry.id}
              href={`/titles/${entry.titleId}`}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111521] p-4 transition hover:border-amber-500/50"
            >
              <div>
                <h2 className="font-semibold text-white">
                  {entry.title?.canonicalTitle ?? "Canonical Title"}
                  {entry.title?.releaseYear ? ` (${entry.title.releaseYear})` : ""}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Badge variant="gold">{entry.status.replace("_", " ")}</Badge>
                  {entry.isFavorite && (
                    <Badge variant="rose">
                      <Heart className="h-3 w-3 fill-current" aria-hidden="true" />
                      Favorite
                    </Badge>
                  )}
                  {entry.rating !== null && (
                    <Badge variant="emerald">
                      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                      {entry.rating}/5
                    </Badge>
                  )}
                </div>
              </div>
              <span className="text-xs text-slate-400">{formatShortDate(entry.watchedAt)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
