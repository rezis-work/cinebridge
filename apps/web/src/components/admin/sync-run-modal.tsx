"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Film,
  Loader2,
  Play,
  Tv,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  describeJobType,
  formatDurationMs,
  parseCheckpointStats,
  SYNC_PLAYBOOK,
  type SyncJobDto,
} from "./types";

interface SyncRunDetailModalProps {
  job: SyncJobDto | null;
  onClose: () => void;
}

export function SyncRunDetailModal({ job, onClose }: SyncRunDetailModalProps) {
  if (!job) return null;

  const meta = describeJobType(job.providerId, job.jobType);
  const parsed = parseCheckpointStats(job.checkpoint);
  const duration = formatDurationMs(job.startedAt, job.finishedAt);
  const isOk = job.status === "COMPLETED";
  const isFail = job.status === "FAILED";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sync Run Details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/15 bg-[#0d111b] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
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
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                {meta.triggerLabel}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-white">{meta.title}</h2>
            <p className="font-mono text-[11px] text-slate-400">
              {job.providerId} · {job.jobType}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Plain-English What This Job Does */}
          <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5 text-xs leading-relaxed text-slate-300">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              What This Job Does
            </p>
            <p className="mt-1">{meta.summary}</p>
          </div>

          {/* Core Counters */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
              <p className="text-[10px] uppercase text-slate-500">Processed</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-white">
                {job.itemsProcessed}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-400/25 bg-[#080b12] p-3">
              <p className="text-[10px] uppercase text-emerald-300">Created</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-emerald-300">
                +{job.itemsCreated}
              </p>
            </div>
            <div className="rounded-2xl border border-sky-400/25 bg-[#080b12] p-3">
              <p className="text-[10px] uppercase text-sky-300">Updated</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-sky-300">
                {job.itemsUpdated}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-400/25 bg-[#080b12] p-3">
              <p className="text-[10px] uppercase text-amber-300">Duration</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-amber-300">
                {duration ?? parsed?.duration ?? "—"}
              </p>
            </div>
          </div>

          {/* Parsed Breakdown Pills */}
          {parsed && (
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {parsed.movies && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
                  <Film className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>
                    Movies: <strong className="font-mono text-white">{parsed.movies}</strong>
                  </span>
                </div>
              )}
              {parsed.series && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
                  <Tv className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                  <span>
                    Series: <strong className="font-mono text-white">{parsed.series}</strong>
                  </span>
                </div>
              )}
              {parsed.credits !== undefined && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
                  <Users className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                  <span>
                    Actors Backfill:{" "}
                    <strong className="font-mono text-white">{parsed.credits}</strong>
                  </span>
                </div>
              )}
              {parsed.episodes !== undefined && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
                  <Clock className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  <span>
                    Episodes: <strong className="font-mono text-white">{parsed.episodes}</strong>
                  </span>
                </div>
              )}
              {parsed.vectors !== undefined && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
                  <Database className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                  <span>
                    Vectors: <strong className="font-mono text-white">{parsed.vectors}</strong>
                  </span>
                </div>
              )}
              {parsed.catalogTotal !== undefined && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5">
                  <Cpu className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>
                    Catalog: <strong className="font-mono text-white">{parsed.catalogTotal}</strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Timestamps & Raw Checkpoint */}
          <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#080b12] p-3.5 text-[11px] text-slate-400">
            <p>
              <strong>Job ID:</strong> <code className="text-slate-200">{job.id}</code>
            </p>
            {job.startedAt && (
              <p>
                <strong>Started:</strong> {new Date(job.startedAt).toLocaleString()}
              </p>
            )}
            {job.finishedAt && (
              <p>
                <strong>Finished:</strong> {new Date(job.finishedAt).toLocaleString()}
              </p>
            )}
            {job.checkpoint && (
              <p className="pt-1 font-mono text-slate-300">Checkpoint: {job.checkpoint}</p>
            )}
          </div>

          {job.errorMessage && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/45 bg-rose-950/45 p-4 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-extrabold text-rose-300">Failure Diagnostics</p>
                <p className="mt-1 break-all font-mono text-[11px]">{job.errorMessage}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface LaunchSyncModalProps {
  mode: "freshness" | "deep" | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (mode: "freshness" | "deep") => Promise<void>;
}

export function LaunchSyncModal({ mode, busy, onCancel, onConfirm }: LaunchSyncModalProps) {
  if (!mode) return null;
  const spec = SYNC_PLAYBOOK[mode];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Confirm ${spec.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-lg rounded-3xl border border-amber-400/35 bg-[#0d111b] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-amber-200">
              {spec.cadence}
            </span>
            <h2 className="mt-1.5 text-lg font-extrabold text-white">Run {spec.name} Now?</h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onCancel}
            className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-lg border border-white/10 bg-[#080b12] px-2.5 py-1 text-slate-300">
            Estimated time: <strong className="text-amber-300">{spec.eta}</strong>
          </span>
          <span className="rounded-lg border border-emerald-400/25 bg-[#080b12] px-2.5 py-1 text-emerald-200">
            DB Impact: <strong>{spec.dbImpact}</strong>
          </span>
        </div>

        <div className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-[#080b12] p-4">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Exactly what this run will execute:
          </p>
          <ul className="space-y-2 text-xs text-slate-200">
            {spec.whatItDoes.map((step) => (
              <li key={step} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm(mode)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Start {spec.name}
          </button>
        </div>
      </div>
    </div>
  );
}
