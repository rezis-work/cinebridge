"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Film,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest, ApiClientError } from "@/lib/api-client";

interface SyncJobDto {
  id: string;
  providerId: string;
  jobType: string;
  status: "RUNNING" | "COMPLETED" | "FAILED" | string;
  checkpoint?: string | null;
  itemsProcessed: number;
  itemsCreated: number;
  itemsUpdated: number;
  startedAt?: string;
  finishedAt?: string | null;
  errorMessage?: string | null;
  createdAt?: string;
}

interface ProviderOverviewDto {
  health: Array<{
    providerId: string;
    displayName: string;
    capability: string;
    circuitState: string;
    commercialAllowed: boolean;
    licensePolicy: string;
    dailyRequests: number;
    dailyQuotaLimit: number;
  }>;
  recentJobs: SyncJobDto[];
}

interface CatalogStatsDto {
  totalTitles: number;
  moviesCount: number;
  seriesCount: number;
  titlesWithCredits: number;
  peopleCount: number;
  vectorsIndexed: number;
}

interface MergeReviewDto {
  id: string;
  provider: string;
  externalId: string;
  incomingTitle: string;
  incomingYear: number | null;
  confidenceScore: number;
  reason: string;
}

interface ModerationReportDto {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: string;
  appealNote: string | null;
  createdAt: string;
}

interface CommercialReadinessDto {
  commercialModeActive: boolean;
  readyForCommercialLaunch: boolean;
  blockedProviderIds: string[];
  providers: Array<{
    providerId: string;
    displayName: string;
    licensePolicy: string;
    commercialAllowed: boolean;
  }>;
}

function formatDuration(startedAt?: string, finishedAt?: string | null): string | null {
  if (!startedAt || !finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export default function AdminPage() {
  const { account, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState<ProviderOverviewDto | null>(null);
  const [catalogStats, setCatalogStats] = useState<CatalogStatsDto | null>(null);
  const [reviews, setReviews] = useState<MergeReviewDto[]>([]);
  const [reports, setReports] = useState<ModerationReportDto[]>([]);
  const [readiness, setReadiness] = useState<CommercialReadinessDto | null>(null);

  const [jobFilter, setJobFilter] = useState<"ALL" | "COMPLETED" | "FAILED" | "RUNNING">("ALL");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const isAdmin = account?.user.role === "ADMIN";
  const isModerator = account?.user.role === "MODERATOR" || isAdmin;

  const load = useCallback(async () => {
    if (!account || !isModerator) return;
    setError(null);
    try {
      const modQueue = await apiRequest<{ items: ModerationReportDto[] }>(
        "/v1/admin/moderation/reports",
      );
      setReports(modQueue.items ?? []);

      if (isAdmin) {
        const [ov, stats, rev, ready] = await Promise.all([
          apiRequest<ProviderOverviewDto>("/v1/admin/providers"),
          apiRequest<CatalogStatsDto>("/v1/admin/catalog-stats").catch(() => null),
          apiRequest<{ items: MergeReviewDto[] }>("/v1/admin/merge-reviews"),
          apiRequest<CommercialReadinessDto>("/v1/admin/commercial-readiness"),
        ]);
        setOverview(ov);
        setCatalogStats(stats);
        setReviews(rev.items ?? []);
        setReadiness(ready);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load admin console");
    }
  }, [account, isAdmin, isModerator]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const hasRunningJob = useMemo(
    () => (overview?.recentJobs ?? []).some((j) => j.status === "RUNNING"),
    [overview?.recentJobs],
  );

  // Auto-poll every 5s while any sync job is RUNNING
  useEffect(() => {
    if (!hasRunningJob) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [hasRunningJob, load]);

  const handleRunAutoSync = async (mode: "freshness" | "deep") => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string }>("/v1/admin/auto-sync", {
        method: "POST",
        body: JSON.stringify({ mode }),
      });
      setNotice(res.message);
      setTimeout(() => void load(), 1200);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to start auto-sync");
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncProvider = async (providerId: "tmdb" | "tvmaze") => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest("/v1/admin/sync", {
        method: "POST",
        body: JSON.stringify({
          providerId,
          mode: providerId === "tmdb" ? "trending" : "schedule",
          limit: 10,
        }),
      });
      setNotice(`Manual ${providerId.toUpperCase()} sync finished.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleReindexVectors = async () => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest("/v1/admin/ai/reindex", {
        method: "POST",
        body: JSON.stringify({ limit: 150 }),
      });
      setNotice("Upstash Vector incremental reindex completed.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Upstash Vector reindex failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    action: "REMOVE_CONTENT" | "DISMISS_REPORT" | "RESTORE_CONTENT",
  ) => {
    setError(null);
    try {
      await apiRequest(`/v1/admin/moderation/reports/${reportId}/resolve`, {
        method: "POST",
        body: JSON.stringify({
          action,
          reason:
            action === "REMOVE_CONTENT"
              ? "Violated community guidelines (reviewed by Trust & Safety)."
              : action === "RESTORE_CONTENT"
                ? "Appeal approved after moderator review."
                : "No policy violation found.",
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Moderation action failed");
    }
  };

  const allJobs = useMemo(() => overview?.recentJobs ?? [], [overview?.recentJobs]);
  const completedCount = allJobs.filter((j) => j.status === "COMPLETED").length;
  const failedCount = allJobs.filter((j) => j.status === "FAILED").length;
  const runningCount = allJobs.filter((j) => j.status === "RUNNING").length;

  const visibleJobs = useMemo(() => {
    if (jobFilter === "ALL") return allJobs;
    return allJobs.filter((j) => j.status === jobFilter);
  }, [allJobs, jobFilter]);

  if (!authLoading && (!account || !isModerator)) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-xl rounded-3xl border border-rose-500/40 bg-rose-950/40 p-8 text-center text-sm text-rose-200"
      >
        <Shield className="mx-auto h-9 w-9 text-rose-400" aria-hidden="true" />
        <p className="mt-3 text-base font-extrabold text-white">
          Admin or Moderator access required
        </p>
        <p className="mt-1 text-xs text-rose-200/80">
          Sign in with an administrator account to inspect worker sync jobs, catalog health, and
          moderation queues.
        </p>
      </div>
    );
  }

  const creditsPct =
    catalogStats && catalogStats.totalTitles > 0
      ? Math.round((catalogStats.titlesWithCredits / catalogStats.totalTitles) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Hero Header */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.14),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              CineBridge Mission Control
            </div>
            <h1 className="mt-0.5 text-2xl font-extrabold text-white sm:text-3xl">
              {isAdmin ? "Operations, Worker Syncs & Moderation" : "Trust & Safety Moderation"}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Monitor scheduled 12h freshness &amp; 7d deep worker runs, cast backfill progress,
              Upstash Vector indexing, and community reports.
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncing || hasRunningJob}
                onClick={() => void handleRunAutoSync("freshness")}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {hasRunningJob ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Run Freshness Sync
              </button>

              <button
                type="button"
                disabled={syncing || hasRunningJob}
                onClick={() => void handleRunAutoSync("deep")}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-teal-400/40 bg-teal-500/15 px-3.5 py-2.5 text-xs font-extrabold text-teal-200 transition hover:bg-teal-500/25 disabled:opacity-50"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Run Deep Expansion
              </button>

              <button
                type="button"
                disabled={syncing}
                onClick={() => void load()}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] px-3 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400/50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          )}
        </div>

        {/* Live Catalog & Vector Telemetry */}
        {isAdmin && catalogStats && (
          <div className="relative mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                <Film className="h-3 w-3 text-amber-300" aria-hidden="true" />
                Canonical Catalog
              </p>
              <p className="mt-1 text-xl font-extrabold text-white">
                {catalogStats.totalTitles.toLocaleString()}
              </p>
              <p className="text-[10px] text-slate-500">
                {catalogStats.moviesCount} movies · {catalogStats.seriesCount} series
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                <Users className="h-3 w-3 text-teal-300" aria-hidden="true" />
                Cast &amp; Crew Coverage
              </p>
              <p className="mt-1 text-xl font-extrabold text-white">
                {creditsPct}%{" "}
                <span className="text-xs font-semibold text-teal-300">
                  ({catalogStats.titlesWithCredits})
                </span>
              </p>
              <p className="text-[10px] text-slate-500">
                {catalogStats.peopleCount.toLocaleString()} indexed actors &amp; crew
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                <Database className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                Upstash Vectors
              </p>
              <p className="mt-1 text-xl font-extrabold text-white">
                {catalogStats.vectorsIndexed.toLocaleString()}
              </p>
              <p className="text-[10px] text-slate-500">1536d text-embedding-3-small</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                <Activity className="h-3 w-3 text-violet-300" aria-hidden="true" />
                Recent Sync Health
              </p>
              <p className="mt-1 text-xl font-extrabold text-white">
                <span className="text-emerald-300">{completedCount}</span>{" "}
                <span className="text-xs text-slate-500">ok</span> ·{" "}
                <span className={failedCount > 0 ? "text-rose-400" : "text-slate-400"}>
                  {failedCount}
                </span>{" "}
                <span className="text-xs text-slate-500">fail</span>
              </p>
              <p className="text-[10px] text-slate-500">
                {runningCount > 0 ? `${runningCount} currently running` : "Auto-sync idle"}
              </p>
            </div>
          </div>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* ================================================================
          WORKER AUTO-SYNC & SYNC RUNS HISTORY (SUCCESS / FAILED / RUNNING)
         ================================================================ */}
      {isAdmin && overview && (
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-teal-300">
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Sync Runs Audit Log
              </div>
              <h2 className="mt-0.5 text-lg font-extrabold text-white">
                Worker Auto-Sync &amp; Provider Runs ({allJobs.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["ALL", `All (${allJobs.length})`],
                  ["COMPLETED", `Succeeded (${completedCount})`],
                  ["FAILED", `Failed (${failedCount})`],
                  ["RUNNING", `Running (${runningCount})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setJobFilter(id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    jobFilter === id
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/10 bg-[#080b12] text-slate-300 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {visibleJobs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-8 text-center text-xs text-slate-400">
              No sync runs match this filter yet. Click <strong>Run Freshness Sync</strong> above to
              trigger one now.
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleJobs.map((job) => {
                const isOk = job.status === "COMPLETED";
                const isFail = job.status === "FAILED";
                const isRunning = job.status === "RUNNING";
                const duration = formatDuration(job.startedAt, job.finishedAt);

                return (
                  <div
                    key={job.id}
                    className={`rounded-2xl border bg-[#080b12] p-4 text-xs ${
                      isFail
                        ? "border-rose-500/45"
                        : isRunning
                          ? "border-amber-400/50"
                          : "border-white/10"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            isOk
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                              : isFail
                                ? "border-rose-400/45 bg-rose-500/15 text-rose-200"
                                : "border-amber-400/45 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {isOk ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : isFail ? (
                            <XCircle className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          )}
                          {job.status}
                        </span>

                        <span className="font-mono font-extrabold text-white">
                          {job.providerId} · {job.jobType}
                        </span>

                        {duration && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                            <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                            {duration}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
                        <span>
                          +<strong className="text-emerald-300">{job.itemsCreated}</strong> created
                        </span>
                        <span>
                          <strong className="text-sky-300">{job.itemsUpdated}</strong> updated
                        </span>
                        {job.startedAt && (
                          <span className="text-slate-500">
                            {new Date(job.startedAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {job.checkpoint && (
                      <p className="mt-2 font-mono text-[11px] text-slate-300">{job.checkpoint}</p>
                    )}

                    {job.errorMessage && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-2.5 text-[11px] text-rose-200">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="break-all font-mono">{job.errorMessage}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Individual Tools */}
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            <span className="text-[11px] font-bold text-slate-500">Targeted Tools:</span>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncProvider("tmdb")}
              className="rounded-xl border border-white/10 bg-[#080b12] px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:border-amber-400/50 hover:text-white"
            >
              Quick TMDB Trending
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncProvider("tvmaze")}
              className="rounded-xl border border-white/10 bg-[#080b12] px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:border-amber-400/50 hover:text-white"
            >
              Quick TVmaze Schedule
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleReindexVectors()}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Index Upstash Vector
            </button>
          </div>
        </section>
      )}

      {/* Provider Circuit Breakers & Commercial Rights Gate */}
      {isAdmin && overview && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {overview.health.map((p) => (
            <div key={p.providerId} className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-white">
                  {p.displayName} ({p.capability})
                </h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                    p.circuitState === "CLOSED"
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                      : "border-rose-400/40 bg-rose-500/15 text-rose-200"
                  }`}
                >
                  Circuit: {p.circuitState}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                License: <strong className="text-slate-200">{p.licensePolicy}</strong> · Commercial:{" "}
                {p.commercialAllowed ? "Cleared" : "Blocked (Rights Gate)"}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Quota today: {p.dailyRequests} / {p.dailyQuotaLimit}
              </p>
            </div>
          ))}
        </div>
      )}

      {isAdmin && readiness && (
        <section className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-white">Commercial Rights Gate Readiness</h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                readiness.readyForCommercialLaunch
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/15 text-amber-200"
              }`}
            >
              {readiness.readyForCommercialLaunch
                ? "Commercial Launch Cleared"
                : `Non-Commercial Mode (${readiness.blockedProviderIds.length} attribution provider(s))`}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            COMMERCIAL_MODE is currently {readiness.commercialModeActive ? "ENABLED" : "DISABLED"}.
            {readiness.blockedProviderIds.length > 0 &&
              ` Sign commercial agreements before enabling: ${readiness.blockedProviderIds.join(", ")}.`}
          </p>
        </section>
      )}

      {/* Moderation Queue */}
      <section className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-400" aria-hidden="true" />
          <h2 className="text-base font-extrabold text-white">
            Moderation Queue ({reports.length})
          </h2>
        </div>

        {reports.length === 0 ? (
          <p className="text-xs text-slate-400">
            No open or appealed reports in the moderation queue.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {reports.map((report) => (
              <li
                key={report.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3.5 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                        report.status === "APPEALED"
                          ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                          : "border-rose-400/40 bg-rose-500/15 text-rose-200"
                      }`}
                    >
                      {report.status}
                    </span>
                    <span className="font-bold text-white">
                      {report.targetType} · {report.reason}
                    </span>
                  </div>
                  {report.details && <p className="text-slate-400">{report.details}</p>}
                  {report.appealNote && (
                    <p className="text-amber-300">Appeal: {report.appealNote}</p>
                  )}
                </div>

                <div className="flex gap-2">
                  {report.status === "APPEALED" ? (
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(report.id, "RESTORE_CONTENT")}
                      className="rounded-xl bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-300 hover:bg-emerald-500/30"
                    >
                      Restore Content
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(report.id, "REMOVE_CONTENT")}
                      className="rounded-xl bg-rose-500/20 px-3 py-1.5 font-bold text-rose-300 hover:bg-rose-500/30"
                    >
                      Remove Content
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleResolveReport(report.id, "DISMISS_REPORT")}
                    className="rounded-xl border border-white/15 px-3 py-1.5 font-bold text-slate-300 hover:bg-white/5"
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Pending Canonical Merge Reviews */}
      {isAdmin && (
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
          <h2 className="text-base font-extrabold text-white">
            Pending Canonical Merge Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <p className="text-xs text-slate-400">No ambiguous merge collisions queued.</p>
          ) : (
            <ul className="space-y-2 text-xs text-slate-300">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
                  <strong className="text-white">{r.incomingTitle}</strong> ({r.incomingYear ?? "?"})
                  via {r.provider} — {r.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
