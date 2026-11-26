"use client";

import React, { useState } from "react";
import { BarChart3, CheckCircle2, Cpu, Database, Film, XCircle } from "lucide-react";
import { InfoTooltip } from "./info-help";
import {
  formatDurationMs,
  type CatalogStatsDto,
  type ProviderHealthDto,
  type SyncJobDto,
} from "./types";

interface AdminChartsPanelProps {
  stats: CatalogStatsDto | null;
  jobs: SyncJobDto[];
  providers: ProviderHealthDto[];
  onInspectJob: (job: SyncJobDto) => void;
}

function RadialGauge({
  label,
  pct,
  valueText,
  subtext,
  strokeClass,
  tooltipTitle,
  tooltipBody,
}: {
  label: string;
  pct: number;
  valueText: string;
  subtext: string;
  strokeClass: string;
  tooltipTitle: string;
  tooltipBody: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 34;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#080b12] p-4">
      <div className="relative h-20 w-20 shrink-0">
        <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            className={strokeClass}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-mono text-sm font-extrabold text-white">
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1">
          <p className="text-xs font-extrabold text-white">{label}</p>
          <InfoTooltip title={tooltipTitle} body={tooltipBody} />
        </div>
        <p className="mt-0.5 font-mono text-base font-extrabold text-amber-300">{valueText}</p>
        <p className="mt-0.5 text-[11px] text-slate-400">{subtext}</p>
      </div>
    </div>
  );
}

export function AdminChartsPanel({
  stats,
  jobs,
  providers,
  onInspectJob,
}: AdminChartsPanelProps) {
  const [hoveredJobId, setHoveredJobId] = useState<string | null>(null);

  const totalTitles = stats?.totalTitles ?? 0;
  const moviesCount = stats?.moviesCount ?? 0;
  const seriesCount = stats?.seriesCount ?? 0;
  const moviesPct = totalTitles > 0 ? Math.round((moviesCount / totalTitles) * 100) : 0;
  const seriesPct = totalTitles > 0 ? 100 - moviesPct : 0;

  const vectorPct =
    totalTitles > 0 ? Math.min(100, Math.round(((stats?.vectorsIndexed ?? 0) / totalTitles) * 100)) : 0;
  const creditsPct =
    totalTitles > 0
      ? Math.min(100, Math.round(((stats?.titlesWithCredits ?? 0) / totalTitles) * 100))
      : 0;

  // Donut geometry for Movies vs Series
  const donutR = 40;
  const donutCirc = 2 * Math.PI * donutR;
  const movieStroke = (moviesPct / 100) * donutCirc;

  // Recent 12 jobs chronological (oldest -> newest left-to-right)
  const chartJobs = [...jobs].slice(0, 12).reverse();
  const maxProcessed = Math.max(10, ...chartJobs.map((j) => Math.max(j.itemsProcessed, 1)));
  const hoveredJob = chartJobs.find((j) => j.id === hoveredJobId) ?? null;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Chart 1: Catalog Composition Donut (Movies vs Series) */}
      <section className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#0d111b] p-5 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Film className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-white">Catalog Composition</h2>
            <InfoTooltip
              title="Catalog Composition"
              body="Breakdown of all active canonical Movies vs. TV Series stored in your Postgres catalog. Grows automatically via Worker Syncs and Live Search-Through."
            />
          </div>
          <span className="font-mono text-[11px] font-bold text-slate-400">
            {totalTitles.toLocaleString()} total
          </span>
        </div>

        <div className="my-5 flex flex-col items-center gap-5 sm:flex-row">
          <div className="relative h-32 w-32 shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="50" cy="50" r={donutR} fill="none" stroke="#14b8a6" strokeWidth="12" />
              <circle
                cx="50"
                cy="50"
                r={donutR}
                fill="none"
                stroke="#f5b841"
                strokeWidth="12"
                strokeDasharray={`${movieStroke} ${donutCirc}`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-lg font-extrabold text-white">
                {totalTitles.toLocaleString()}
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Titles
              </span>
            </div>
          </div>

          <div className="w-full flex-1 space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-amber-400/25 bg-[#080b12] px-3 py-2">
              <span className="inline-flex items-center gap-2 font-bold text-white">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
                Movies
              </span>
              <span className="font-mono font-extrabold text-amber-300">
                {moviesCount.toLocaleString()} ({moviesPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-teal-400/25 bg-[#080b12] px-3 py-2">
              <span className="inline-flex items-center gap-2 font-bold text-white">
                <span className="h-2.5 w-2.5 rounded-full bg-teal-400" aria-hidden="true" />
                TV Series
              </span>
              <span className="font-mono font-extrabold text-teal-300">
                {seriesCount.toLocaleString()} ({seriesPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#080b12] px-3 py-2">
              <span className="inline-flex items-center gap-2 font-bold text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-400" aria-hidden="true" />
                Actors &amp; Crew
              </span>
              <span className="font-mono font-extrabold text-violet-200">
                {(stats?.peopleCount ?? 0).toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          Every new movie &amp; series synced by the worker includes lead actors, directors &amp;
          posters.
        </p>
      </section>

      {/* Chart 2: Enrichment & AI Vector Coverage Gauges */}
      <section className="flex flex-col justify-between space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5 lg:col-span-7">
        <div className="flex items-center gap-1.5">
          <Database className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-white">AI Vector &amp; Actor Coverage</h2>
          <InfoTooltip
            title="Enrichment Coverage"
            body="Tracks how much of your catalog is embedded in Upstash Vector (for semantic AI recommendations) and how many titles have full actor & director cast lists backfilled."
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <RadialGauge
            label="Upstash Vector RAG"
            pct={vectorPct}
            valueText={`${(stats?.vectorsIndexed ?? 0).toLocaleString()} / ${totalTitles.toLocaleString()}`}
            subtext="1536d OpenAI embeddings ready for AI Companion"
            strokeClass="stroke-emerald-400"
            tooltipTitle="Upstash Vector Coverage"
            tooltipBody="Percentage of catalog titles embedded in Upstash Vector (catalog-titles namespace). Auto-syncs incrementally after every worker run."
          />
          <RadialGauge
            label="Cast & Actors Backfill"
            pct={creditsPct}
            valueText={`${(stats?.titlesWithCredits ?? 0).toLocaleString()} / ${totalTitles.toLocaleString()}`}
            subtext="Climbs automatically every 12h + on title views"
            strokeClass="stroke-teal-400"
            tooltipTitle="Cast & Actors Coverage"
            tooltipBody="Titles with full actors, character names, portraits & directors stored in Postgres. Worker backfills +15 older movies every 12h and live views enrich instantly."
          />
        </div>

        {/* Provider Daily API Quota Mini-Bars */}
        <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
          {providers.map((p) => {
            const pct = Math.min(
              100,
              Math.round((p.dailyRequests / Math.max(1, p.dailyQuotaLimit)) * 100),
            );
            return (
              <div
                key={p.providerId}
                className="rounded-2xl border border-white/10 bg-[#080b12] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{p.displayName} Quota</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                      p.circuitState === "CLOSED"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {p.circuitState}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
                  <span>
                    {p.dailyRequests.toLocaleString()} / {p.dailyQuotaLimit.toLocaleString()} req
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-amber-400"
                    style={{ width: `${Math.max(2, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Chart 3: Recent Sync Runs Throughput Bar Chart */}
      <section className="rounded-3xl border border-white/10 bg-[#0d111b] p-5 lg:col-span-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-white">
              Sync Runs Throughput &amp; Reliability (Last {chartJobs.length} Runs)
            </h2>
            <InfoTooltip
              title="Sync Throughput Chart"
              body="Each bar represents one background worker or manual sync job. Hover any bar for quick stats, or click a bar to inspect its full details and error logs."
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" aria-hidden="true" />
              Succeeded
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" aria-hidden="true" />
              Failed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" aria-hidden="true" />
              Running
            </span>
          </div>
        </div>

        {chartJobs.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 bg-[#080b12] py-10 text-center text-xs text-slate-400">
            No sync jobs recorded yet — click <strong>Run Freshness Sync</strong> to launch your
            first tracked run!
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {/* Hover Readout Strip */}
            <div className="flex min-h-[36px] flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#080b12] px-3.5 py-2 text-xs">
              {hoveredJob ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {hoveredJob.status === "FAILED" ? (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    )}
                    <span className="font-mono font-bold text-white">
                      {hoveredJob.providerId} · {hoveredJob.jobType}
                    </span>
                    <span className="text-slate-400">
                      (+{hoveredJob.itemsCreated} new, {hoveredJob.itemsUpdated} updated)
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-amber-300">
                    {formatDurationMs(hoveredJob.startedAt, hoveredJob.finishedAt) ?? hoveredJob.status}{" "}
                    · Click bar to inspect
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <Cpu className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  Hover or click any bar below to inspect run throughput, duration, and errors.
                </span>
              )}
            </div>

            {/* Interactive Bar Plot */}
            <div className="flex h-40 items-end gap-2 rounded-2xl border border-white/10 bg-[#080b12] px-4 pb-3 pt-6">
              {chartJobs.map((job) => {
                const heightPct = Math.max(
                  12,
                  Math.round((Math.max(job.itemsProcessed, 1) / maxProcessed) * 100),
                );
                const barColor =
                  job.status === "FAILED"
                    ? "bg-rose-400 hover:bg-rose-300"
                    : job.status === "RUNNING"
                      ? "bg-amber-400 animate-pulse"
                      : "bg-emerald-400 hover:bg-emerald-300";

                return (
                  <button
                    key={job.id}
                    type="button"
                    onMouseEnter={() => setHoveredJobId(job.id)}
                    onFocus={() => setHoveredJobId(job.id)}
                    onClick={() => onInspectJob(job)}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5 focus:outline-none"
                  >
                    <span className="font-mono text-[10px] font-bold text-slate-400 group-hover:text-white">
                      {job.itemsProcessed}
                    </span>
                    <div className="flex w-full flex-1 items-end justify-center">
                      <div
                        className={`w-full max-w-[38px] rounded-t-lg transition-all ${barColor}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="max-w-[54px] truncate font-mono text-[9px] text-slate-500">
                      {job.jobType.replace(/^(worker|admin):/, "")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
