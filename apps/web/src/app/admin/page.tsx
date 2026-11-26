"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  Eye,
  Film,
  GitMerge,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Sparkles,
  Tv,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AdminChartsPanel } from "@/components/admin/charts-panel";
import { HowItWorksModal, InfoTooltip } from "@/components/admin/info-help";
import { LaunchSyncModal, SyncRunDetailModal } from "@/components/admin/sync-run-modal";
import {
  describeJobType,
  formatDurationMs,
  parseCheckpointStats,
  type CatalogStatsDto,
  type CommercialReadinessDto,
  type MergeReviewDto,
  type ModerationReportDto,
  type ProviderOverviewDto,
  type SyncJobDto,
} from "@/components/admin/types";
import { apiRequest, ApiClientError } from "@/lib/api-client";

type AdminTab = "overview" | "runs" | "providers" | "moderation";

export default function AdminPage() {
  const { account, loading: authLoading } = useAuth();
  const isAdmin = account?.user.role === "ADMIN";
  const isModerator = account?.user.role === "MODERATOR" || isAdmin;

  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<ProviderOverviewDto | null>(null);
  const [catalogStats, setCatalogStats] = useState<CatalogStatsDto | null>(null);
  const [reviews, setReviews] = useState<MergeReviewDto[]>([]);
  const [reports, setReports] = useState<ModerationReportDto[]>([]);
  const [readiness, setReadiness] = useState<CommercialReadinessDto | null>(null);

  // Filters & Modals
  const [jobFilter, setJobFilter] = useState<"ALL" | "COMPLETED" | "FAILED" | "RUNNING">("ALL");
  const [showGuide, setShowGuide] = useState(false);
  const [launchMode, setLaunchMode] = useState<"freshness" | "deep" | null>(null);
  const [inspectJob, setInspectJob] = useState<SyncJobDto | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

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
      } else {
        setTab("moderation");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load admin console");
    }
  }, [account, isAdmin, isModerator]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const allJobs = useMemo(() => overview?.recentJobs ?? [], [overview?.recentJobs]);
  const completedCount = allJobs.filter((j) => j.status === "COMPLETED").length;
  const failedCount = allJobs.filter((j) => j.status === "FAILED").length;
  const runningCount = allJobs.filter((j) => j.status === "RUNNING").length;
  const hasRunningJob = runningCount > 0;

  // Auto-poll every 5s while any sync job is RUNNING
  useEffect(() => {
    if (!hasRunningJob) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [hasRunningJob, load]);

  const handleConfirmLaunchAutoSync = async (mode: "freshness" | "deep") => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string }>("/v1/admin/auto-sync", {
        method: "POST",
        body: JSON.stringify({ mode }),
      });
      setLaunchMode(null);
      setNotice(res.message);
      setTab("runs");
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
      setNotice(`Quick ${providerId.toUpperCase()} sync completed.`);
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

  const handleResolveMerge = async (id: string, decision: "MERGED" | "KEPT_SEPARATE") => {
    setError(null);
    try {
      await apiRequest(`/v1/admin/merge-reviews/${id}/resolve`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      setNotice(
        decision === "MERGED"
          ? "Merge review approved and merged."
          : "Titles kept as separate canonical entries.",
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not resolve merge review");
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
      setNotice("Moderation decision recorded.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Moderation action failed");
    }
  };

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
          Sign in with an administrator account to inspect worker sync jobs, catalog analytics, and
          moderation queues.
        </p>
      </div>
    );
  }

  const creditsPct =
    catalogStats && catalogStats.totalTitles > 0
      ? Math.round((catalogStats.titlesWithCredits / catalogStats.totalTitles) * 100)
      : 0;
  const successRate =
    completedCount + failedCount > 0
      ? Math.round((completedCount / (completedCount + failedCount)) * 100)
      : 100;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Mission Control Hero */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.16),transparent_60%),radial-gradient(ellipse_55%_90%_at_0%_100%,rgba(45,212,191,0.08),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                CineBridge Mission Control
              </span>
              {hasRunningJob ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Sync Active (Auto-Polling)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  All Systems Healthy
                </span>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {isAdmin ? "Operations, Analytics & Worker Console" : "Trust & Safety Moderation"}
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-slate-400">
              Visual catalog analytics, scheduled worker run diagnostics, Upstash Vector AI health,
              and moderation tools — hover or tap any <strong>(?)</strong> icon for plain-English
              explanations.
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/20"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                How Automation Works
              </button>

              <button
                type="button"
                disabled={syncing || hasRunningJob}
                onClick={() => setLaunchMode("freshness")}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Run Freshness Sync
              </button>

              <button
                type="button"
                disabled={syncing || hasRunningJob}
                onClick={() => setLaunchMode("deep")}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-teal-400/40 bg-teal-500/15 px-3.5 py-2.5 text-xs font-extrabold text-teal-200 transition hover:bg-teal-500/25 disabled:opacity-50"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Deep Expansion
              </button>

              <button
                type="button"
                aria-label="Refresh admin data"
                onClick={() => void load()}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] p-2.5 text-slate-300 transition hover:border-amber-400/50 hover:text-white"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Top KPI Cards With Plain-English Hover/Tap Tooltips */}
        {isAdmin && catalogStats && (
          <div className="relative mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                  <Film className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  Catalog Titles
                </p>
                <InfoTooltip
                  title="Canonical Catalog Titles"
                  body="Total deduplicated Movies and TV Series in Postgres. Grows via 12h Freshness Sync, 7d Deep Expansion, and real-time Live Search-Through."
                />
              </div>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {catalogStats.totalTitles.toLocaleString()}
              </p>
              <p className="text-[10px] text-slate-500">
                {catalogStats.moviesCount} movies · {catalogStats.seriesCount} series
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                  <Users className="h-3 w-3 text-teal-300" aria-hidden="true" />
                  Actors &amp; Crew
                </p>
                <InfoTooltip
                  title="Indexed Actors & Directors"
                  body="Total unique actors, directors, and writers linked to titles (powering /people pages). Worker automatically backfills +15 older titles every 12 hours."
                />
              </div>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {catalogStats.peopleCount.toLocaleString()}
              </p>
              <p className="text-[10px] text-teal-300">
                {creditsPct}% of titles have full cast ({catalogStats.titlesWithCredits})
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                  <Database className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  Upstash Vectors
                </p>
                <InfoTooltip
                  title="Upstash Vector Semantic Index"
                  body="1536-dimensional OpenAI embeddings stored in Upstash Vector (catalog-titles namespace). Powers semantic movie search in your LangGraph AI Companion."
                />
              </div>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {catalogStats.vectorsIndexed.toLocaleString()}
              </p>
              <p className="text-[10px] text-emerald-300">1536d text-embedding-3-small</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                  <Activity className="h-3 w-3 text-violet-300" aria-hidden="true" />
                  Sync Reliability
                </p>
                <InfoTooltip
                  title="Worker Sync Reliability"
                  body="Percentage of recent background & manual sync jobs that finished cleanly without errors. Click the Sync Runs tab to inspect any failed job's exact error message."
                />
              </div>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">{successRate}%</p>
              <p className="text-[10px] text-slate-500">
                <span className="text-emerald-300">{completedCount} ok</span> ·{" "}
                <span className={failedCount > 0 ? "text-rose-400" : "text-slate-400"}>
                  {failedCount} failed
                </span>
              </p>
            </div>
          </div>
        )}
      </header>

      {/* Alerts */}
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

      {/* Navigation Tabs */}
      {isAdmin && (
        <nav aria-label="Admin sections" className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ["overview", "Overview & Charts", BarChart3],
              ["runs", `Sync Runs & Worker (${allJobs.length})`, Activity],
              ["providers", `Providers & Rights (${reviews.length})`, Server],
              ["moderation", `Moderation (${reports.length})`, ShieldAlert],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition ${
                tab === id
                  ? "bg-amber-400 text-slate-950"
                  : "border border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/40 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
      )}

      {/* ================================================================
          TAB 1: OVERVIEW, CHARTS & ACTIVE AUTOMATION SCHEDULE
         ================================================================ */}
      {isAdmin && tab === "overview" && (
        <div className="space-y-6">
          <AdminChartsPanel
            stats={catalogStats}
            jobs={allJobs}
            providers={overview?.health ?? []}
            onInspectJob={setInspectJob}
          />

          {/* Active Automation Pipelines Explained */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-teal-300">
                  Always-On Background Engines
                </p>
                <h2 className="text-lg font-extrabold text-white">
                  What Runs Automatically on Fly.io
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="text-xs font-bold text-amber-300 hover:underline"
              >
                Open Full Architecture Guide →
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="flex flex-col justify-between rounded-2xl border border-amber-400/25 bg-[#080b12] p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      Freshness Sync
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                      Every 12h
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    Pulls TMDB Now Playing, Upcoming, Trending movies &amp; TV On-the-Air, syncs
                    5-day TVmaze episode drops, backfills 15 titles with actors, and embeds up to 60
                    new vectors.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncing || hasRunningJob}
                  onClick={() => setLaunchMode("freshness")}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview &amp; Run Now
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-teal-400/25 bg-[#080b12] p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-300">
                      <Layers className="h-4 w-4" aria-hidden="true" />
                      Deep Expansion
                    </span>
                    <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-extrabold text-teal-200">
                      Every 7d
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    Rotates across 8 curated catalog slices (2020s–1970s classics, Georgian{" "}
                    <code>ka</code> cinema, world arthouse, animation &amp; docs) adding 40+
                    full-cast titles weekly.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncing || hasRunningJob}
                  onClick={() => setLaunchMode("deep")}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-400/40 bg-teal-500/15 px-3 py-2 text-xs font-extrabold text-teal-200 transition hover:bg-teal-500/25 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview &amp; Run Now
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-violet-400/25 bg-[#080b12] p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-violet-300">
                      <Search className="h-4 w-4" aria-hidden="true" />
                      Live Search-Through
                    </span>
                    <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-extrabold text-violet-200">
                      Real-Time
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    When any user searches for a title missing from Postgres (&lt;4 matches), the
                    API queries TMDB &amp; TVmaze live, caches matches permanently, and hydrates top
                    cast &amp; directors.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#0d111b] px-3 py-2 text-xs font-bold text-slate-300">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Always Active on Search
                </span>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================
          TAB 2: SYNC RUNS AUDIT LOG & TARGETED MANUAL TOOLS
         ================================================================ */}
      {isAdmin && tab === "runs" && overview && (
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1.5">
              <h2 className="text-lg font-extrabold text-white">
                Worker &amp; Provider Sync History ({allJobs.length})
              </h2>
              <InfoTooltip
                title="Sync History Audit Log"
                body="Every scheduled worker job and manual admin sync writes a permanent row to Postgres sync_jobs. Click Inspect on any row to see parsed metrics, timestamps, and failure diagnostics."
              />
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
              No sync runs match this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {visibleJobs.map((job) => {
                const isOk = job.status === "COMPLETED";
                const isFail = job.status === "FAILED";
                const meta = describeJobType(job.providerId, job.jobType);
                const parsed = parseCheckpointStats(job.checkpoint);
                const duration = formatDurationMs(job.startedAt, job.finishedAt);

                return (
                  <div
                    key={job.id}
                    className={`rounded-2xl border bg-[#080b12] p-4 text-xs transition hover:border-amber-400/40 ${
                      isFail
                        ? "border-rose-500/45"
                        : job.status === "RUNNING"
                          ? "border-amber-400/50"
                          : "border-white/10"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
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
                          <span className="font-extrabold text-white">{meta.title}</span>
                          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-400">
                            {meta.triggerLabel}
                          </span>
                          {(duration || parsed?.duration) && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {duration ?? parsed?.duration}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {job.startedAt ? new Date(job.startedAt).toLocaleString() : ""} ·{" "}
                          <code className="text-slate-500">
                            {job.providerId}/{job.jobType}
                          </code>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setInspectJob(job)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0d111b] px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect
                      </button>
                    </div>

                    {/* Visual Parsed Metric Pills */}
                    {parsed ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {parsed.movies && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                            <Film className="h-3 w-3" aria-hidden="true" />
                            Movies {parsed.movies}
                          </span>
                        )}
                        {parsed.series && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-teal-400/25 bg-teal-500/10 px-2 py-0.5 font-mono text-[10px] text-teal-200">
                            <Tv className="h-3 w-3" aria-hidden="true" />
                            Series {parsed.series}
                          </span>
                        )}
                        {parsed.credits !== undefined && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            Actors +{parsed.credits}
                          </span>
                        )}
                        {parsed.episodes !== undefined && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-200">
                            Episodes {parsed.episodes}
                          </span>
                        )}
                        {parsed.vectors !== undefined && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-200">
                            <Database className="h-3 w-3" aria-hidden="true" />
                            Vectors +{parsed.vectors}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-slate-400">
                        <span>+{job.itemsCreated} created</span>
                        <span>{job.itemsUpdated} updated</span>
                        {job.checkpoint && <span className="text-slate-300">{job.checkpoint}</span>}
                      </div>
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

          {/* Targeted Single-Provider Tools */}
          <div className="space-y-2 border-t border-white/10 pt-4">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-extrabold text-white">Targeted Single-Step Tools</p>
              <InfoTooltip
                title="Targeted Manual Tools"
                body="Lightweight single-provider syncs if you only want to refresh one specific feed without running the full Freshness or Deep workflow."
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSyncProvider("tmdb")}
                className="rounded-2xl border border-white/10 bg-[#080b12] p-3 text-left transition hover:border-amber-400/50 disabled:opacity-50"
              >
                <p className="text-xs font-extrabold text-white">Quick TMDB Trending</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Pull top 10 trending movies from TMDB (~2s).
                </p>
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSyncProvider("tvmaze")}
                className="rounded-2xl border border-white/10 bg-[#080b12] p-3 text-left transition hover:border-teal-400/50 disabled:opacity-50"
              >
                <p className="text-xs font-extrabold text-white">Quick TVmaze Schedule</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Refresh upcoming episode air dates (~2s).
                </p>
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleReindexVectors()}
                className="rounded-2xl border border-amber-400/30 bg-[#080b12] p-3 text-left transition hover:border-amber-400 disabled:opacity-50"
              >
                <p className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Index Upstash Vector
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Embed up to 150 un-indexed catalog titles for AI RAG.
                </p>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ================================================================
          TAB 3: PROVIDERS, RIGHTS GATE & CANONICAL MERGE REVIEWS
         ================================================================ */}
      {isAdmin && tab === "providers" && (
        <div className="space-y-5">
          {overview && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {overview.health.map((p) => {
                const quotaPct = Math.min(
                  100,
                  Math.round((p.dailyRequests / Math.max(1, p.dailyQuotaLimit)) * 100),
                );
                return (
                  <div
                    key={p.providerId}
                    className="rounded-3xl border border-white/10 bg-[#0d111b] p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-sm font-extrabold text-white">
                          {p.displayName} ({p.capability})
                        </h2>
                        <InfoTooltip
                          title={`${p.displayName} Circuit Breaker`}
                          body="CLOSED means the provider is responding normally. OPEN means repeated failures tripped protection so CineBridge serves Postgres cache instead."
                        />
                      </div>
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
                      License: <strong className="text-slate-200">{p.licensePolicy}</strong> ·
                      Commercial:{" "}
                      {p.commercialAllowed ? "Cleared" : "Blocked (Attribution Mode)"}
                    </p>
                    <div className="mt-3">
                      <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                        <span>Daily API Usage</span>
                        <span>
                          {p.dailyRequests.toLocaleString()} / {p.dailyQuotaLimit.toLocaleString()}{" "}
                          ({quotaPct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${Math.max(2, quotaPct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {readiness && (
            <section className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-extrabold text-white">
                    Commercial Rights Gate Readiness
                  </h2>
                  <InfoTooltip
                    title="Commercial Rights Gate"
                    body="Compliance safeguard that ensures unlicensed attribution-only metadata providers are blocked if you flip COMMERCIAL_MODE=true in production."
                  />
                </div>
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
                COMMERCIAL_MODE is currently{" "}
                <strong className="text-white">
                  {readiness.commercialModeActive ? "ENABLED" : "DISABLED"}
                </strong>
                .
                {readiness.blockedProviderIds.length > 0 &&
                  ` Sign commercial licenses before enabling for: ${readiness.blockedProviderIds.join(", ")}.`}
              </p>
            </section>
          )}

          {/* Interactive Canonical Merge Reviews */}
          <section className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            <div className="flex items-center gap-1.5">
              <GitMerge className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <h2 className="text-base font-extrabold text-white">
                Pending Canonical Merge Reviews ({reviews.length})
              </h2>
              <InfoTooltip
                title="Canonical Merge Reviews"
                body="When an imported title closely resembles an existing movie (such as a remake or alternate release year), CineBridge pauses deduplication so you can approve merging or keep them separate."
              />
            </div>

            {reviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-6 text-center text-xs text-slate-400">
                No ambiguous title collisions queued — deduplication is 100% clean.
              </div>
            ) : (
              <ul className="space-y-2.5 text-xs">
                {reviews.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-4"
                  >
                    <div>
                      <p className="font-extrabold text-white">
                        {r.incomingTitle} ({r.incomingYear ?? "?"}){" "}
                        <span className="font-mono text-[10px] text-amber-300">
                          {Math.round(r.confidenceScore * 100)}% match · {r.provider}
                        </span>
                      </p>
                      <p className="mt-0.5 text-slate-400">{r.reason}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolveMerge(r.id, "MERGED")}
                        className="rounded-xl bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-500/30"
                      >
                        Merge
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveMerge(r.id, "KEPT_SEPARATE")}
                        className="rounded-xl border border-white/15 px-3 py-1.5 font-bold text-slate-300 hover:text-white"
                      >
                        Keep Separate
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ================================================================
          TAB 4: TRUST & SAFETY MODERATION QUEUE
         ================================================================ */}
      {(tab === "moderation" || !isAdmin) && (
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-white">
              Trust &amp; Safety Moderation Queue ({reports.length})
            </h2>
            <InfoTooltip
              title="Moderation Queue"
              body="Community reports on reviews, comments, or profiles appear here. Moderators can remove violating content, restore appealed posts, or dismiss false reports."
            />
          </div>

          {reports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-8 text-center text-xs text-slate-400">
              All clear — no open or appealed moderation reports right now.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {reports.map((report) => (
                <li
                  key={report.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-4 text-xs"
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
      )}

      {/* Interactive Modals */}
      <HowItWorksModal open={showGuide} onClose={() => setShowGuide(false)} />
      <SyncRunDetailModal job={inspectJob} onClose={() => setInspectJob(null)} />
      <LaunchSyncModal
        mode={launchMode}
        busy={syncing}
        onCancel={() => setLaunchMode(null)}
        onConfirm={handleConfirmLaunchAutoSync}
      />
    </div>
  );
}
