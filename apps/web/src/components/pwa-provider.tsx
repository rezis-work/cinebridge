"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Clapperboard, Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PwaContextValue {
  canInstall: boolean;
  isInstalled: boolean;
  isIosSafari: boolean;
  promptInstall: () => Promise<void>;
}

const PwaContext = createContext<PwaContextValue>({
  canInstall: false,
  isInstalled: false,
  isIosSafari: false,
  promptInstall: async () => undefined,
});

const DISMISS_STORAGE_KEY = "cb_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  // Register Service Worker & detect installed standalone / iOS Safari state
  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalled(standalone);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Ignore SW registration failures in unsupported/private contexts
      });
    }

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    const iosSafari = isIos && isSafari && !standalone;
    setIsIosSafari(iosSafari);

    // Check whether user recently dismissed the install prompt
    let recentlyDismissed = false;
    try {
      const ts = Number(window.localStorage.getItem(DISMISS_STORAGE_KEY) || "0");
      recentlyDismissed = ts > 0 && Date.now() - ts < DISMISS_TTL_MS;
    } catch {
      recentlyDismissed = false;
    }

    if (iosSafari && !recentlyDismissed) {
      const timer = setTimeout(() => setShowBanner(true), 2500);
      return () => clearTimeout(timer);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!recentlyDismissed && !standalone) {
        setShowBanner(true);
      }
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowBanner(false);
      setShowIosGuide(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const dismissBanner = useCallback(() => {
    setShowBanner(false);
    setShowIosGuide(false);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures
    }
  }, []);

  const promptInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      setShowBanner(false);
      return;
    }
    if (isIosSafari) {
      setShowIosGuide(true);
      setShowBanner(true);
    }
  }, [deferredPrompt, isIosSafari]);

  const canInstall = !isInstalled && (Boolean(deferredPrompt) || isIosSafari);

  return (
    <PwaContext.Provider value={{ canInstall, isInstalled, isIosSafari, promptInstall }}>
      {children}

      {/* Sleek Dismissible Mobile/Desktop PWA Install Banner */}
      {showBanner && canInstall && (
        <div
          role="dialog"
          aria-label="Install CineBridge app"
          className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-2xl border border-amber-400/35 bg-[#0e121c] p-4 shadow-2xl shadow-black/80 sm:inset-x-auto sm:bottom-5 sm:right-5"
          style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-md shadow-amber-500/20">
              <Clapperboard className="h-5 w-5" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-white">Install CineBridge App</p>
                  <p className="mt-0.5 text-xs leading-snug text-slate-400">
                    {isIosSafari || showIosGuide
                      ? "Add to your Home Screen for full-screen cinema discovery & fast launch."
                      : "Install on your phone for instant full-screen access & offline support."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={dismissBanner}
                  aria-label="Dismiss install banner"
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isIosSafari || showIosGuide ? (
                <div className="mt-3 rounded-xl border border-white/10 bg-[#07090f] px-3 py-2 text-xs text-slate-200">
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    1. Tap <Share className="inline h-3.5 w-3.5" /> Share
                  </span>{" "}
                  in Safari, then tap{" "}
                  <strong className="text-white">&ldquo;Add to Home Screen&rdquo;</strong>.
                </div>
              ) : (
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void promptInstall()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Install App
                  </button>
                  <button
                    type="button"
                    onClick={dismissBanner}
                    className="rounded-xl px-3 py-2 text-xs font-medium text-slate-400 hover:text-white"
                  >
                    Not now
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}

export function usePwaInstall(): PwaContextValue {
  return useContext(PwaContext);
}
