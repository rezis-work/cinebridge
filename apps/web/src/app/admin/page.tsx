"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Shield } from "lucide-react";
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

export default function AdminPage() {
  const { account, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState<ProviderOverviewDto | null>(null);
  const [reviews, setReviews] = useState<MergeReviewDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    if (!account || account.user.role !== "ADMIN") return;
    setError(null);
    try {
      const [ov, rev] = await Promise.all([
        apiRequest<ProviderOverviewDto>("/v1/admin/providers"),
        apiRequest<{ items: MergeReviewDto[] }>("/v1/admin/merge-reviews"),
      ]);
      setOverview(ov);
      setReviews(rev.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load admin console");
    }
  }, [account]);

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

  if (!authLoading && (!account || account.user.role !== "ADMIN")) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-rose-200">
        Admin access required.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Shield className="h-6 w-6 text-amber-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-white">Operations &amp; Provider Health</h1>
        </div>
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
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {overview && (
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
    </div>
  );
}
