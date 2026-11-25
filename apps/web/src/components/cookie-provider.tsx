"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Cookie, Lock, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import {
  CONSENT_VERSION,
  listActiveDocumentCookies,
  purgeCategoryCookies,
  readStoredConsent,
  recordAnalyticsSessionCookies,
  syncPreferenceCookiesFromStorage,
  writeStoredConsent,
  type CookieConsentState,
} from "@/lib/cookies";

interface CookieContextValue {
  consent: CookieConsentState | null;
  hasResponded: boolean;
  openManager: () => void;
  acceptAll: () => void;
  rejectOptional: () => void;
  savePreferences: (prefs: { preferences: boolean; analytics: boolean }) => void;
}

const CookieContext = createContext<CookieContextValue>({
  consent: null,
  hasResponded: false,
  openManager: () => undefined,
  acceptAll: () => undefined,
  rejectOptional: () => undefined,
  savePreferences: () => undefined,
});

export function CookieProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [consent, setConsent] = useState<CookieConsentState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [draftPreferences, setDraftPreferences] = useState(true);
  const [draftAnalytics, setDraftAnalytics] = useState(true);
  const [activeCookies, setActiveCookies] = useState<Array<{ name: string; value: string }>>([]);

  useEffect(() => {
    const stored = readStoredConsent();
    if (stored) {
      setConsent(stored);
      setDraftPreferences(stored.preferences);
      setDraftAnalytics(stored.analytics);
      if (stored.preferences) {
        syncPreferenceCookiesFromStorage();
      }
    }
    setHydrated(true);
  }, []);

  // Update first-party analytics cookies on route navigation when opted in
  useEffect(() => {
    if (consent?.analytics) {
      recordAnalyticsSessionCookies(pathname);
    }
  }, [consent?.analytics, pathname]);

  // Refresh live active cookie inspector whenever modal opens
  useEffect(() => {
    if (!modalOpen) return;
    setActiveCookies(listActiveDocumentCookies());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const applyConsent = useCallback(
    (preferences: boolean, analytics: boolean) => {
      const next: CookieConsentState = {
        version: CONSENT_VERSION,
        necessary: true,
        preferences,
        analytics,
        updatedAt: new Date().toISOString(),
      };
      writeStoredConsent(next);
      setConsent(next);
      setDraftPreferences(preferences);
      setDraftAnalytics(analytics);

      if (preferences) {
        syncPreferenceCookiesFromStorage();
      } else {
        purgeCategoryCookies("preferences");
      }

      if (analytics) {
        recordAnalyticsSessionCookies(pathname);
      } else {
        purgeCategoryCookies("analytics");
      }

      setActiveCookies(listActiveDocumentCookies());
      setModalOpen(false);
    },
    [pathname],
  );

  const acceptAll = useCallback(() => {
    applyConsent(true, true);
  }, [applyConsent]);

  const rejectOptional = useCallback(() => {
    applyConsent(false, false);
  }, [applyConsent]);

  const savePreferences = useCallback(
    (prefs: { preferences: boolean; analytics: boolean }) => {
      applyConsent(prefs.preferences, prefs.analytics);
    },
    [applyConsent],
  );

  const openManager = useCallback(() => {
    const stored = readStoredConsent();
    setDraftPreferences(stored ? stored.preferences : true);
    setDraftAnalytics(stored ? stored.analytics : true);
    setActiveCookies(listActiveDocumentCookies());
    setModalOpen(true);
  }, []);

  const hasResponded = consent !== null;
  const showBanner = hydrated && !hasResponded && !modalOpen;

  return (
    <CookieContext.Provider
      value={{
        consent,
        hasResponded,
        openManager,
        acceptAll,
        rejectOptional,
        savePreferences,
      }}
    >
      {children}

      {/* First-Visit Cookie Consent Banner */}
      {showBanner && (
        <div
          role="dialog"
          aria-label="Cookie consent"
          className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-2xl rounded-2xl border border-amber-400/30 bg-[#0e121c] p-4 shadow-2xl shadow-black/85 sm:inset-x-6 sm:bottom-5 sm:p-5"
          style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
                <Cookie className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">We use cookies to personalize CineBridge</p>
                <p className="text-xs leading-relaxed text-slate-400">
                  Essential cookies keep you signed in securely. Optional first-party cookies
                  remember your language, streaming region, library layout, and session insights.{" "}
                  <Link href="/cookies" className="font-medium text-amber-300 hover:underline">
                    Cookie Policy
                  </Link>{" "}
                  ·{" "}
                  <Link href="/privacy" className="font-medium text-amber-300 hover:underline">
                    Privacy
                  </Link>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-col sm:items-stretch">
              <button
                type="button"
                onClick={acceptAll}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Accept All
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={rejectOptional}
                  className="flex-1 rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:text-white"
                >
                  Essential Only
                </button>
                <button
                  type="button"
                  onClick={openManager}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/45 hover:text-amber-200"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  Manage
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cookie Preferences Manager Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-manager-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e121c] shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="cookie-manager-title" className="text-base font-bold text-white">
                    Cookie Preferences
                  </h2>
                  <p className="text-xs text-slate-400">
                    Control which first-party cookies CineBridge stores on your device.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close cookie preferences"
                className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 hover:border-white/25 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Categories */}
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {/* Strictly Necessary */}
              <div className="rounded-xl border border-white/10 bg-[#080b12] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    <span className="text-sm font-bold text-white">Strictly Necessary</span>
                  </div>
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                    Always Active
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Required for authentication sessions, security protections, and remembering your
                  cookie choices. These cannot be disabled.
                </p>
              </div>

              {/* Preferences & Personalization */}
              <div className="rounded-xl border border-white/10 bg-[#080b12] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-sm font-bold text-white">
                      Preferences &amp; Personalization
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      <code>cb_locale</code>, <code>cb_country</code>, <code>cb_currency</code>,{" "}
                      <code>cb_library_view</code>, <code>cb_library_sort</code>
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftPreferences}
                    aria-label="Toggle preferences cookies"
                    onClick={() => setDraftPreferences((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
                      draftPreferences
                        ? "border-amber-400 bg-amber-400"
                        : "border-white/15 bg-[#1a2133]"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-slate-950 transition-transform ${
                        draftPreferences ? "translate-x-5" : "translate-x-1 bg-slate-300"
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Stores your language, streaming country, currency, and Library view/sort settings
                  in first-party cookies so your setup stays consistent across visits.
                </p>
              </div>

              {/* Analytics & Performance */}
              <div className="rounded-xl border border-white/10 bg-[#080b12] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-sm font-bold text-white">
                      Analytics &amp; Experience Continuity
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      <code>cb_first_seen</code>, <code>cb_last_visit</code>,{" "}
                      <code>cb_visit_count</code>, <code>cb_last_route</code>
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftAnalytics}
                    aria-label="Toggle analytics cookies"
                    onClick={() => setDraftAnalytics((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
                      draftAnalytics
                        ? "border-amber-400 bg-amber-400"
                        : "border-white/15 bg-[#1a2133]"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-slate-950 transition-transform ${
                        draftAnalytics ? "translate-x-5" : "translate-x-1 bg-slate-300"
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Stores lightweight, strictly first-party visit timestamps and session counters —
                  zero third-party ad trackers or cross-site profiling.
                </p>
              </div>

              {/* Live Stored Cookies Preview */}
              <details className="rounded-xl border border-white/10 bg-[#080b12] p-3.5 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-200 hover:text-amber-300">
                  Currently stored cookies on this browser ({activeCookies.length})
                </summary>
                {activeCookies.length === 0 ? (
                  <p className="mt-2 text-[11px] text-slate-400">
                    No client-readable cookies stored yet. (HttpOnly session cookies are managed
                    securely by the API.)
                  </p>
                ) : (
                  <div className="mt-2.5 max-h-36 space-y-1.5 overflow-y-auto">
                    {activeCookies.map((c) => (
                      <div
                        key={c.name}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-[#111623] px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <span className="font-semibold text-amber-200">{c.name}</span>
                        <span className="max-w-[240px] truncate text-slate-400">{c.value}</span>
                      </div>
                    ))}
                  </div>
                )}
              </details>

              <p className="text-[11px] text-slate-400">
                Read full details in our{" "}
                <Link
                  href="/cookies"
                  onClick={() => setModalOpen(false)}
                  className="font-semibold text-amber-300 hover:underline"
                >
                  Cookie Policy
                </Link>
                ,{" "}
                <Link
                  href="/privacy"
                  onClick={() => setModalOpen(false)}
                  className="font-semibold text-amber-300 hover:underline"
                >
                  Privacy Policy
                </Link>
                , and{" "}
                <Link
                  href="/terms"
                  onClick={() => setModalOpen(false)}
                  className="font-semibold text-amber-300 hover:underline"
                >
                  Terms of Service
                </Link>
                .
              </p>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#090c14] px-5 py-3.5">
              <button
                type="button"
                onClick={rejectOptional}
                className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-white/25 hover:text-white"
              >
                Essential Only
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    savePreferences({
                      preferences: draftPreferences,
                      analytics: draftAnalytics,
                    })
                  }
                  className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                >
                  Save Choices
                </button>
                <button
                  type="button"
                  onClick={acceptAll}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                >
                  Accept All
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </CookieContext.Provider>
  );
}

export function useCookieConsent(): CookieContextValue {
  return useContext(CookieContext);
}
