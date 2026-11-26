"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Check,
  Clock,
  Film,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import {
  downloadCalendarIcs,
  EVENT_KIND_STYLE,
  getCountdownParts,
  type CalendarEvent,
} from "./types";

interface CountdownSpotlightProps {
  event: CalendarEvent | null;
  inWatchlist: boolean;
  canHostNight: boolean;
  onAddToWatchlist: (titleId: string, titleName: string) => Promise<void>;
  onHostMovieNight: (ev: CalendarEvent) => Promise<void>;
}

export function CountdownSpotlight({
  event,
  inWatchlist,
  canHostNight,
  onAddToWatchlist,
  onHostMovieNight,
}: CountdownSpotlightProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  if (!event) return null;

  const parts = getCountdownParts(event.isoDate);
  const poster = optimizePosterUrl(event.posterUrl, "w342");
  const style = EVENT_KIND_STYLE[event.kind];

  return (
    <section
      aria-label="Next up countdown"
      className="relative overflow-hidden rounded-3xl border border-amber-400/30 bg-[#0d111b] p-5 sm:p-6"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_95%_at_95%_0%,rgba(245,184,65,0.18),transparent_60%),radial-gradient(ellipse_55%_90%_at_0%_100%,rgba(45,212,191,0.09),transparent_60%)]"
        aria-hidden="true"
      />

      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Poster + Event Details */}
        <div className="flex items-start gap-4">
          <Link
            href={event.href}
            className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-[#141926] sm:w-24"
          >
            {poster ? (
              <img
                src={poster}
                alt={event.title}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-600">
                <Film className="h-7 w-7" aria-hidden="true" />
              </div>
            )}
          </Link>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Next Up on Your Radar
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${style.pill}`}
              >
                {event.badge}
              </span>
            </div>

            <Link
              href={event.href}
              className="block text-xl font-extrabold tracking-tight text-white transition hover:text-amber-300 sm:text-2xl"
            >
              {event.title}
            </Link>

            <p className="text-xs text-slate-300">{event.subtitle}</p>

            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-400">
              <span>
                {new Date(event.isoDate).toLocaleDateString(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
              {event.venueOrNetwork && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-amber-200">{event.venueOrNetwork}</span>
                </>
              )}
              {event.runtimeMinutes && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-teal-300" aria-hidden="true" />
                    {event.runtimeMinutes}m
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Digital Countdown + Quick Actions */}
        <div className="flex flex-col items-start gap-3 lg:items-end">
          {!parts.isPast ? (
            <div className="flex items-center gap-2">
              {(
                [
                  [parts.days, "DAYS"],
                  [parts.hours, "HRS"],
                  [parts.mins, "MIN"],
                ] as const
              ).map(([val, label]) => (
                <div
                  key={label}
                  className="min-w-[60px] rounded-2xl border border-amber-400/30 bg-[#080b12] px-3 py-2 text-center"
                >
                  <p className="font-mono text-xl font-extrabold text-amber-300">
                    {String(val).padStart(2, "0")}
                  </p>
                  <p className="text-[9px] font-bold tracking-widest text-slate-500">{label}</p>
                </div>
              ))}
            </div>
          ) : (
            <span className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold text-emerald-200">
              Now Playing / Out Now
            </span>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {event.titleId && (
              <button
                type="button"
                disabled={inWatchlist}
                onClick={() => void onAddToWatchlist(event.titleId!, event.title)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                  inWatchlist
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-amber-400 bg-amber-400 text-slate-950 hover:bg-amber-300"
                }`}
              >
                {inWatchlist ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    In Watchlist
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Watchlist
                  </>
                )}
              </button>
            )}

            {canHostNight && event.titleId && event.kind !== "OUTING" && (
              <button
                type="button"
                onClick={() => void onHostMovieNight(event)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/25"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Host Movie Night
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                downloadCalendarIcs(
                  [event],
                  `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <CalendarPlus className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
              .ics
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
