"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar } from "lucide-react";
import { Badge } from "@/components/ui";
import { apiRequest, formatShortDate } from "@/lib/api-client";

interface UpcomingEpisodeItemDto {
  seasonNumber: number;
  episode: {
    id: string;
    episodeNumber: number;
    name: string;
    airDate: string | null;
    runtimeMinutes: number | null;
  };
  series: {
    id: string;
    canonicalTitle: string;
    networkName: string | null;
  };
}

export default function CalendarPage() {
  const [items, setItems] = useState<UpcomingEpisodeItemDto[]>([]);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void apiRequest<{ items: UpcomingEpisodeItemDto[] }>(
      `/v1/series/upcoming-episodes?days=${days}&limit=50`,
    )
      .then((res) => setItems(res.items))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [days]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Episode Release Calendar</h1>
          <p className="mt-1 text-sm text-slate-400">
            Upcoming TV episodes from normalized catalog schedules.
          </p>
        </div>
        <select
          aria-label="Calendar window"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value={14}>Next 14 days</option>
          <option value={30}>Next 30 days</option>
          <option value={90}>Next 90 days</option>
        </select>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-8 text-center text-sm text-slate-400">
          No upcoming episodes scheduled in the next {days} days.
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((row) => (
            <li
              key={row.episode.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111521] p-4"
            >
              <div>
                <Link
                  href={`/titles/${row.series.id}`}
                  className="font-semibold text-white hover:text-amber-300"
                >
                  {row.series.canonicalTitle}
                </Link>
                <p className="mt-0.5 text-sm text-slate-300">
                  S{row.seasonNumber}E{row.episode.episodeNumber} — {row.episode.name}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {row.series.networkName && <Badge variant="slate">{row.series.networkName}</Badge>}
                <Badge variant="gold">
                  <Calendar className="h-3 w-3" aria-hidden="true" />
                  {formatShortDate(row.episode.airDate)}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
