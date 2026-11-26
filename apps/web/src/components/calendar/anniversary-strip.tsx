"use client";

import React from "react";
import Link from "next/link";
import { Check, Film, History, Plus, Users } from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import type { CalendarReleaseDto } from "./types";

interface AnniversaryStripProps {
  monthLabel: string;
  anniversaries: CalendarReleaseDto[];
  watchlistIds: Set<string>;
  signedIn: boolean;
  onAddToWatchlist: (titleId: string, titleName: string) => Promise<void>;
  onHostRewatch: (titleId: string, titleName: string, yearsAgo: number) => Promise<void>;
}

export function AnniversaryStrip({
  monthLabel,
  anniversaries,
  watchlistIds,
  signedIn,
  onAddToWatchlist,
  onHostRewatch,
}: AnniversaryStripProps) {
  if (anniversaries.length === 0) return null;

  return (
    <section className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Cinema Time Machine
          </div>
          <h2 className="mt-0.5 text-lg font-extrabold text-white">
            Iconic Anniversaries in {monthLabel}
          </h2>
        </div>
        <span className="text-xs text-slate-400">
          {anniversaries.length} classic release{anniversaries.length === 1 ? "" : "s"} from your
          catalog
        </span>
      </div>

      <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
        {anniversaries.slice(0, 14).map((item) => {
          const poster = optimizePosterUrl(item.posterUrl, "w342");
          const inWl = watchlistIds.has(item.id);
          const yrs = item.yearsAgo ?? 1;
          return (
            <article
              key={item.id}
              className="cb-card flex w-44 shrink-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080b12] transition hover:border-sky-400/45"
            >
              <Link
                href={`/titles/${item.id}`}
                className="relative aspect-[2/3] w-full bg-[#141926]"
              >
                {poster ? (
                  <img
                    src={poster}
                    alt={item.canonicalTitle}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-600">
                    <Film className="h-7 w-7" aria-hidden="true" />
                  </div>
                )}
                <span className="absolute left-2 top-2 rounded-md bg-sky-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                  {yrs} YR{yrs === 1 ? "" : "S"} AGO
                </span>
                <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {monthLabel.slice(0, 3)} {item.dayOfMonth}
                </span>
              </Link>

              <div className="flex flex-1 flex-col justify-between p-3">
                <div>
                  <Link
                    href={`/titles/${item.id}`}
                    className="line-clamp-1 text-xs font-extrabold text-white hover:text-amber-300"
                  >
                    {item.canonicalTitle}
                  </Link>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {item.releaseYear} {item.genres[0] ? `· ${item.genres[0]}` : ""}
                  </p>
                </div>

                {signedIn && (
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={inWl}
                      onClick={() => void onAddToWatchlist(item.id, item.canonicalTitle)}
                      className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-bold ${
                        inWl
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                          : "border-white/15 bg-[#111623] text-slate-200 hover:border-amber-400/50"
                      }`}
                    >
                      {inWl ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      )}
                      {inWl ? "Saved" : "List"}
                    </button>
                    <button
                      type="button"
                      title="Host Anniversary Rewatch Night"
                      onClick={() => void onHostRewatch(item.id, item.canonicalTitle, yrs)}
                      className="inline-flex items-center justify-center rounded-lg border border-violet-400/35 bg-violet-500/15 px-2 py-1 text-[10px] font-bold text-violet-200 hover:bg-violet-500/25"
                    >
                      <Users className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
