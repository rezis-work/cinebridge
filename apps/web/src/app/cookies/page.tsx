"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Cookie, Lock, SlidersHorizontal, XCircle } from "lucide-react";
import { useCookieConsent } from "@/components/cookie-provider";
import { CINEBRIDGE_COOKIES, type CookieCategory } from "@/lib/cookies";

const LAST_UPDATED = "November 25, 2026";

const CATEGORY_META: Record<
  CookieCategory,
  { title: string; badgeClass: string; description: string }
> = {
  necessary: {
    title: "Strictly Necessary",
    badgeClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    description: "Required for login security, CSRF/session handling, and storing your consent choice.",
  },
  preferences: {
    title: "Preferences & Personalization",
    badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    description:
      "Remembers your language, streaming country, currency, and Personal Library view & sort settings.",
  },
  analytics: {
    title: "First-Party Analytics",
    badgeClass: "border-sky-400/35 bg-sky-500/15 text-sky-200",
    description:
      "Stores lightweight first-party visit timestamps and session counts — zero third-party ad trackers.",
  },
};

export default function CookiePolicyPage() {
  const { consent, openManager, acceptAll, rejectOptional } = useCookieConsent();

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Discover
        </Link>
        <div className="flex items-center gap-3 text-xs">
          <Link href="/privacy" className="text-slate-400 hover:text-amber-300">
            Privacy Policy
          </Link>
          <span className="text-slate-600">·</span>
          <Link href="/terms" className="text-slate-400 hover:text-amber-300">
            Terms of Service
          </Link>
        </div>
      </div>

      {/* Hero Header */}
      <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-6 sm:p-8">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(245,184,65,0.13),transparent_60%)]"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Cookie className="h-3 w-3" aria-hidden="true" />
              Transparency &amp; Control
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Cookie Policy
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-400">
              Here is every cookie CineBridge uses, why we store it, how long it stays, and instant
              controls to manage or clear optional cookies on your browser.
            </p>
            <p className="text-xs text-slate-500">Last updated: {LAST_UPDATED}</p>
          </div>

          <button
            type="button"
            onClick={openManager}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Manage Cookie Preferences
          </button>
        </div>
      </header>

      {/* Current Consent Status Card */}
      <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Your Current Cookie Settings</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {consent
                ? `Last saved on ${new Date(consent.updatedAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}.`
                : "You haven't saved custom preferences yet."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={acceptAll}
              className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={rejectOptional}
              className="rounded-xl border border-white/10 bg-[#141926] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-white/25 hover:text-white"
            >
              Essential Only
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-[#080b12] p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-white">
              <span>Strictly Necessary</span>
              <Lock className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            </div>
            <p className="mt-1 text-[11px] font-semibold text-emerald-300">Always Active</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#080b12] p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-white">
              <span>Preferences</span>
              {consent?.preferences ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              )}
            </div>
            <p
              className={`mt-1 text-[11px] font-semibold ${
                consent?.preferences ? "text-amber-300" : "text-slate-400"
              }`}
            >
              {consent ? (consent.preferences ? "Enabled" : "Disabled") : "Pending choice"}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#080b12] p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-white">
              <span>First-Party Analytics</span>
              {consent?.analytics ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              )}
            </div>
            <p
              className={`mt-1 text-[11px] font-semibold ${
                consent?.analytics ? "text-sky-300" : "text-slate-400"
              }`}
            >
              {consent ? (consent.analytics ? "Enabled" : "Disabled") : "Pending choice"}
            </p>
          </div>
        </div>
      </section>

      {/* Complete Cookie Inventory Table */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-white">Complete Cookie Inventory</h2>
          <p className="mt-1 text-xs text-slate-400">
            All cookies listed below are first-party CineBridge cookies. Disabling a category
            immediately deletes its non-essential cookies from your browser.
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0d111b]">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-white/10 bg-[#111623] text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Cookie Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Purpose</th>
                <th className="px-4 py-3">Retention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {CINEBRIDGE_COOKIES.map((cookie) => {
                const meta = CATEGORY_META[cookie.category];
                return (
                  <tr key={cookie.name} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono font-semibold text-white">
                      {cookie.name}
                      {cookie.httpOnly && (
                        <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-sans uppercase text-slate-300">
                          HttpOnly
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.title}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">{cookie.purpose}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-400">
                      {cookie.duration}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
