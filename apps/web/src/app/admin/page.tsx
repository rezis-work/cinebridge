"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Shield, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";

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
  recentJobs: Array<{
    id: string;
    providerId: string;
    jobType: string;
    status: string;
    itemsProcessed: number;
    itemsCreated: number;
    itemsUpdated: number;
  }>;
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

export default function AdminPage() {
  const { account, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState<ProviderOverviewDto | null>(null);
  const [reviews, setReviews] = useState<MergeReviewDto[]>([]);
  const [reports, setReports] = useState<ModerationReportDto[]>([]);
  const [readiness, setReadiness] = useState<CommercialReadinessDto | null>(null);
  const [error, setError] = useState<string | null>(null);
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
      setReports(modQueue.items);

      if (isAdmin) {
        const [ov, rev, ready] = await Promise.all([
          apiRequest<ProviderOverviewDto>("/v1/admin/providers"),
          apiRequest<{ items: MergeReviewDto[] }>("/v1/admin/merge-reviews"),
          apiRequest<CommercialReadinessDto>("/v1/admin/commercial-readiness"),
        ]);
        setOverview(ov);
        setReviews(rev.items);
        setReadiness(ready);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load admin console");
    }
  }, [account, isAdmin, isModerator]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const handleSync = async (providerId: "tmdb" | "tvmaze") => {
    setSyncing(true);
    setError(null);
    try {
      await apiRequest("/v1/admin/sync", {
        method: "POST",
        body: JSON.stringify({
          providerId,
          mode: providerId === "tmdb" ? "trending" : "schedule",
          limit: 10,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Sync failed");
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

  const handleReindexVectors = async () => {
    setSyncing(true);
    setError(null);
    try {
      await apiRequest("/v1/admin/ai/reindex", {
        method: "POST",
        body: JSON.stringify({ limit: 100 }),
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Upstash Vector reindex failed");
    } finally {
      setSyncing(false);
    }
  };

  if (!authLoading && (!account || !isModerator)) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-rose-200"
      >
        Admin or Moderator access required.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Shield className="h-6 w-6 text-amber-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-white">
            {isAdmin ? "Operations, Providers & Moderation" : "Trust & Safety Moderation"}
          </h1>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync("tmdb")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync TMDB
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync("tvmaze")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync TVmaze
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleReindexVectors()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-200 hover:border-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Index Upstash Vector
            </button>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">
            Moderation Queue ({reports.length})
          </h2>
        </div>

        {reports.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            No open or appealed reports in the moderation queue.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {reports.map((report) => (
              <li
                key={report.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant={report.status === "APPEALED" ? "gold" : "rose"}>
                      {report.status}
                    </Badge>
                    <span className="font-semibold text-white">
                      {report.targetType} • {report.reason}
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
                      className="rounded-lg bg-emerald-500/20 px-3 py-1.5 font-medium text-emerald-300 hover:bg-emerald-500/30"
                    >
                      Restore Content
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(report.id, "REMOVE_CONTENT")}
                      className="rounded-lg bg-rose-500/20 px-3 py-1.5 font-medium text-rose-300 hover:bg-rose-500/30"
                    >
                      Remove Content
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleResolveReport(report.id, "DISMISS_REPORT")}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 font-medium text-slate-300 hover:bg-slate-800"
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isAdmin && readiness && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">Commercial Rights Gate Readiness</h2>
            <Badge variant={readiness.readyForCommercialLaunch ? "emerald" : "rose"}>
              {readiness.readyForCommercialLaunch
                ? "Commercial Launch Cleared"
                : `Blocked (${readiness.blockedProviderIds.length} unlicensed provider(s))`}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            COMMERCIAL_MODE is currently {readiness.commercialModeActive ? "ENABLED" : "DISABLED"}.
            {readiness.blockedProviderIds.length > 0 &&
              ` Sign commercial agreements before enabling: ${readiness.blockedProviderIds.join(", ")}.`}
          </p>
        </section>
      )}

      {isAdmin && overview && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {overview.health.map((p) => (
            <div key={p.providerId} className="rounded-xl border border-slate-800 bg-[#111521] p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-white">
                  {p.displayName} ({p.capability})
                </h2>
                <Badge variant={p.circuitState === "CLOSED" ? "emerald" : "rose"}>
                  {p.circuitState}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                License: {p.licensePolicy} • Commercial:{" "}
                {p.commercialAllowed ? "Cleared" : "Blocked (Rights Gate)"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Quota today: {p.dailyRequests} / {p.dailyQuotaLimit}
              </p>
            </div>
          ))}
        </div>
      )}

      {isAdmin && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-base font-semibold text-white">
            Pending Canonical Merge Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">No ambiguous merge collisions queued.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs text-slate-300">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                  {r.incomingTitle} ({r.incomingYear ?? "?"}) via {r.provider} — {r.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
