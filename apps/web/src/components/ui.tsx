"use client";

import React from "react";
import { AlertTriangle, Info, Star } from "lucide-react";
import type { DegradedSourceDto } from "@/lib/types";

export function Badge({
  children,
  variant = "default",
}: {
  children: React.ReactNode;
  variant?: "default" | "gold" | "emerald" | "rose" | "slate";
}) {
  const styles: Record<string, string> = {
    default: "bg-slate-800/90 text-slate-200 border-slate-700",
    gold: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    rose: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    slate: "bg-slate-900 text-slate-300 border-slate-700/80",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[variant]}`}
    >
      {children}
    </span>
  );
}

export function DegradedBanner({ sources }: { sources: DegradedSourceDto[] }) {
  if (!sources || sources.length === 0) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-950/35 px-4 py-3 text-sm text-amber-100"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      <div>
        <p className="font-semibold text-amber-200">
          Showing cached catalog data — external provider temporarily degraded
        </p>
        <ul className="mt-1 space-y-0.5 text-xs text-amber-200/85">
          {sources.map((s) => (
            <li key={`${s.providerId}-${s.reason}`}>
              <span className="font-mono uppercase">{s.providerId}</span>: {s.reason}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function AttributionBar({ attributions }: { attributions: string[] }) {
  if (!attributions || attributions.length === 0) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-400">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <p>{attributions.join(" • ")}</p>
    </div>
  );
}

const RATING_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

export function StarRatingPicker({
  value,
  onChange,
  label = "Personal rating",
}: {
  value: number | null;
  onChange: (score: number) => void;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {RATING_STEPS.map((step) => {
        const selected = value === step;
        const active = value !== null && step <= value;
        return (
          <button
            key={step}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Rate ${step} out of 5 stars`}
            onClick={() => onChange(step)}
            className={`inline-flex items-center gap-0.5 rounded-md border px-2 py-1 text-xs font-medium transition ${
              selected
                ? "border-amber-400 bg-amber-500 text-slate-950"
                : active
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            <Star className="h-3 w-3 fill-current" aria-hidden="true" />
            {step}
          </button>
        );
      })}
    </div>
  );
}
