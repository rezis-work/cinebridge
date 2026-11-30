"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, Sparkles, Tv, X } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { STREAMING_SERVICES } from "@/lib/streaming-services";

interface MySubscriptionsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (services: string[]) => void;
}

export function MySubscriptionsModal({ open, onClose, onSaved }: MySubscriptionsModalProps) {
  const { selectedStreamingServices, setSelectedStreamingServices, country, account } = useAuth();
  const [draft, setDraft] = useState<string[]>(selectedStreamingServices);
  const [saving, setSaving] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) {
      setDraft(selectedStreamingServices);
    }
  }, [open, selectedStreamingServices]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const toggleService = (key: string) => {
    setDraft((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await setSelectedStreamingServices(draft);
      onSaved?.(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pick your streaming subscriptions"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
      />

      <div className="relative z-10 max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-[#0c101a] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
              <Tv className="h-3 w-3" aria-hidden="true" />
              My Streaming Apps · {country}
            </span>
            <h2 className="mt-2 text-lg font-extrabold text-white">
              Pick Your Subscriptions Once
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Highlight movies you already pay for and unlock the 1-click{" "}
              <strong className="text-emerald-200">Streamable Tonight on My Apps</strong> filter on
              Discover &amp; Library.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl border border-white/10 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Service Tile Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          {STREAMING_SERVICES.map((svc) => {
            const active = draft.includes(svc.key);
            return (
              <button
                key={svc.key}
                type="button"
                aria-pressed={active}
                onClick={() => toggleService(svc.key)}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.98] ${
                  active
                    ? svc.activeCard
                    : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${svc.dotColor}`} />
                  <span className="truncate text-xs font-bold text-white">{svc.name}</span>
                </span>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                    active
                      ? "border-emerald-300 bg-emerald-400 text-slate-950"
                      : "border-white/20 bg-white/[0.03]"
                  }`}
                >
                  {active && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>
              <strong className="text-white">{draft.length}</strong> selected
              {account ? " · Syncs to your account" : " · Saved on this device"}
            </span>
            {draft.length > 0 && (
              <button
                type="button"
                onClick={() => setDraft([])}
                className="font-semibold text-rose-300 hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-300 to-teal-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md transition hover:brightness-105 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Save My Apps
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
