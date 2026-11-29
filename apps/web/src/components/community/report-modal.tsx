"use client";

import React, { useEffect, useState } from "react";
import { Flag, Loader2, ShieldAlert, X } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { REPORT_REASON_OPTIONS, type ReportReason } from "./types";

interface ReportModalProps {
  open: boolean;
  targetType: "POST" | "COMMENT" | "USER" | "REVIEW";
  targetId: string | null;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

export function ReportModal({
  open,
  targetType,
  targetId,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>("UNMARKED_SPOILER");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason("UNMARKED_SPOILER");
    setDetails("");
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !targetId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest("/v1/social/reports", {
        method: "POST",
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          details: details.trim() || null,
        }),
      });
      onSubmitted("Report submitted to Trust & Safety. Thank you for keeping CineBridge safe.");
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-[#0d111b] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-300" aria-hidden="true" />
            <h2 id="report-modal-title" className="text-sm font-extrabold text-white">
              Report {targetType === "POST" ? "Post" : "Comment"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-lg p-1 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 p-5">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            {REPORT_REASON_OPTIONS.map((opt) => {
              const active = reason === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setReason(opt.value)}
                  className={`block w-full rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-rose-400/55 bg-rose-500/15"
                      : "border-white/10 bg-[#080b12] hover:border-white/25"
                  }`}
                >
                  <div className="text-xs font-bold text-white">{opt.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{opt.hint}</div>
                </button>
              );
            })}
          </div>

          <div>
            <label htmlFor="report-details" className="block text-xs font-semibold text-slate-300">
              Additional details (optional)
            </label>
            <textarea
              id="report-details"
              rows={2}
              maxLength={2000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Helpful context for our moderators…"
              className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] p-2.5 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-white/10 bg-[#090c14] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-400 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Submit Report
          </button>
        </div>
      </form>
    </div>
  );
}
