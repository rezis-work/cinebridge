"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CheckCheck,
  Film,
  Loader2,
  Radar,
  Send,
  Settings2,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "../auth-provider";

interface AlertSettings {
  releaseRadar: boolean;
  friendFiveStar: boolean;
  clubOuting: boolean;
  tasteTwin: boolean;
  pushEnabled: boolean;
}

interface RadarItem {
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  releaseDate: string | null;
  posterUrl: string | null;
  badge: string;
}

interface AlertItem {
  id: string;
  category: "RELEASE_RADAR" | "FIVE_STAR" | "CLUB_OUTING" | "TASTE_TWIN" | "SOCIAL";
  title: string;
  message: string;
  href: string;
  createdAt: string;
  unread: boolean;
}

interface AlertsCenterResponse {
  settings: AlertSettings;
  pushSubscribed: boolean;
  subscriptionCount: number;
  countryCode: string;
  releaseRadar: RadarItem[];
  alerts: AlertItem[];
  unreadCount: number;
}

export function AlertsBell() {
  const { account } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"feed" | "settings">("feed");
  const [data, setData] = useState<AlertsCenterResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyPush, setBusyPush] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<NotificationPermission | "unsupported">(
    "default",
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermissionState(Notification.permission);
    } else {
      setPermissionState("unsupported");
    }
  }, []);

  const loadCenter = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    try {
      const res = await apiRequest<AlertsCenterResponse>("/v1/alerts/center");
      setData(res);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    if (account) {
      void loadCenter();
    } else {
      setData(null);
    }
  }, [account, loadCenter]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!account) return null;

  const badgeCount = data?.unreadCount ?? 0;

  const toggleSetting = async (key: keyof AlertSettings) => {
    if (!data) return;
    const nextVal = !data.settings[key];
    setData({
      ...data,
      settings: { ...data.settings, [key]: nextVal },
    });
    try {
      await apiRequest("/v1/alerts/settings", {
        method: "PATCH",
        body: JSON.stringify({ [key]: nextVal }),
      });
    } catch {
      void loadCenter();
    }
  };

  const handleTogglePush = async () => {
    setBusyPush(true);
    setStatusMsg(null);
    try {
      if (data?.pushSubscribed) {
        await apiRequest("/v1/alerts/push/subscribe", { method: "DELETE" });
        setStatusMsg("PWA push notifications paused on this device.");
        await loadCenter();
        return;
      }

      if (typeof window === "undefined" || !("Notification" in window)) {
        setStatusMsg("This browser does not support desktop/PWA notifications.");
        return;
      }

      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== "granted") {
        setStatusMsg("Notification permission was not granted. Enable it in browser site settings.");
        return;
      }

      let endpoint = `pwa-local://${window.location.origin}/${account.user.id}`;
      let p256dh = "sw-local-notification";
      let auth = "sw-local-notification";

      if ("serviceWorker" in navigator) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const existing = await reg.pushManager.getSubscription();
          if (existing) {
            const json = existing.toJSON();
            endpoint = existing.endpoint;
            p256dh = json.keys?.p256dh ?? p256dh;
            auth = json.keys?.auth ?? auth;
          }
        } catch {
          // Fallback to local service worker notification registration
        }
      }

      await apiRequest("/v1/alerts/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ endpoint, keys: { p256dh, auth } }),
      });
      setStatusMsg("PWA Push enabled! Tap 'Send Test Alert' below to see it live.");
      await loadCenter();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not update push settings.");
    } finally {
      setBusyPush(false);
    }
  };

  const handleSendTestPush = async () => {
    setSendingTest(true);
    setStatusMsg(null);
    try {
      const payload = await apiRequest<{
        title: string;
        body: string;
        url: string;
        tag: string;
      }>("/v1/alerts/test-notification", { method: "POST" });

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification(payload.title, {
            body: payload.body,
            icon: "/icons/icon-192.png",
            badge: "/icons/icon-192.png",
            tag: payload.tag,
            data: { url: payload.url },
          });
        } else {
          new Notification(payload.title, {
            body: payload.body,
            icon: "/icons/icon-192.png",
          });
        }
        setStatusMsg("Live PWA notification fired!");
      } else {
        setStatusMsg("Saved to your alert feed! Enable PWA Push above to also receive OS banners.");
      }
      await loadCenter();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not send test alert.");
    } finally {
      setSendingTest(false);
    }
  };

  const handleMarkAllRead = async () => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            unreadCount: 0,
            alerts: prev.alerts.map((a) => ({ ...a, unread: false })),
          }
        : prev,
    );
    try {
      await apiRequest("/v1/alerts/mark-read", { method: "POST" });
      await loadCenter();
    } catch {
      // Non-fatal
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void loadCenter();
        }}
        aria-label="Release Radar & Push Alerts"
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.11] bg-white/[0.04] text-slate-300 transition hover:border-amber-400/45 hover:bg-white/[0.08] hover:text-amber-300 sm:h-8 sm:w-8"
      >
        {data?.pushSubscribed ? (
          <BellRing className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
        ) : (
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {badgeCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white ring-2 ring-[#06070b]">
            {badgeCount > 9 ? "9+" : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[82vh] overflow-hidden rounded-3xl border border-white/15 bg-[#0c101a] shadow-2xl shadow-black/80 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[400px]">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h3 className="text-xs font-extrabold tracking-tight text-white">
                Release Radar &amp; Alerts
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTab("feed")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  tab === "feed"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                Radar
              </button>
              <button
                type="button"
                onClick={() => setTab("settings")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  tab === "settings"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Settings2 className="h-3 w-3" aria-hidden="true" />
                Push
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close alerts"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="max-h-[68vh] overflow-y-auto p-3.5 space-y-4">
            {loading && !data ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
                Scanning your Release Radar…
              </div>
            ) : tab === "feed" ? (
              <>
                {/* Push Opt-in Banner if not yet enabled */}
                {data && !data.pushSubscribed && (
                  <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-amber-200">
                          Enable Real PWA Push Alerts
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Get pinged when watchlisted movies hit theaters or friends post 5★ reviews.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyPush}
                        onClick={() => void handleTogglePush()}
                        className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                      >
                        {busyPush ? "Enabling…" : "Turn On"}
                      </button>
                    </div>
                  </div>
                )}

                {statusMsg && (
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                    {statusMsg}
                  </div>
                )}

                {/* Release Radar Section */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      On Your Release Radar ({data?.countryCode ?? "US"})
                    </p>
                    <Link
                      href="/calendar"
                      onClick={() => setOpen(false)}
                      className="text-[10px] font-bold text-slate-400 hover:text-amber-300"
                    >
                      Full Calendar →
                    </Link>
                  </div>
                  {data && data.releaseRadar.length > 0 ? (
                    <div className="space-y-2">
                      {data.releaseRadar.slice(0, 4).map((item) => {
                        const poster = optimizePosterUrl(item.posterUrl, "w185");
                        return (
                          <Link
                            key={item.titleId}
                            href={`/titles/${item.titleId}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#121725] p-2 transition hover:border-amber-400/40"
                          >
                            <div className="h-12 w-8 shrink-0 overflow-hidden rounded-lg bg-[#080b12]">
                              {poster ? (
                                <img
                                  src={poster}
                                  alt={item.canonicalTitle}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-600">
                                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-white">
                                {item.canonicalTitle}
                              </p>
                              <div className="mt-1 flex items-center gap-1.5">
                                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                  {item.badge}
                                </span>
                                {item.releaseYear && (
                                  <span className="text-[10px] text-slate-500">
                                    {item.releaseYear}
                                  </span>
                                )}
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-2xl border border-dashed border-white/10 p-3 text-center text-[11px] text-slate-400">
                      Add upcoming releases to your Watchlist to light up your Release Radar.
                    </p>
                  )}
                </div>

                {/* Live Activity Alerts */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Recent Activity Alerts
                    </p>
                    {(data?.unreadCount ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 hover:underline"
                      >
                        <CheckCheck className="h-3 w-3" aria-hidden="true" />
                        Mark read
                      </button>
                    )}
                  </div>
                  {data && data.alerts.length > 0 ? (
                    <div className="space-y-1.5">
                      {data.alerts.map((a) => (
                        <Link
                          key={a.id}
                          href={a.href}
                          onClick={() => setOpen(false)}
                          className={`block rounded-2xl border p-2.5 transition ${
                            a.unread
                              ? "border-amber-400/35 bg-amber-500/10"
                              : "border-white/[0.08] bg-[#121725]/70 hover:border-white/20"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white">
                              {a.category === "FIVE_STAR" ? (
                                <Star className="h-3 w-3 text-amber-300" aria-hidden="true" />
                              ) : a.category === "CLUB_OUTING" ? (
                                <Users className="h-3 w-3 text-teal-300" aria-hidden="true" />
                              ) : a.category === "RELEASE_RADAR" ? (
                                <Radar className="h-3 w-3 text-rose-300" aria-hidden="true" />
                              ) : (
                                <Sparkles className="h-3 w-3 text-violet-300" aria-hidden="true" />
                              )}
                              {a.title}
                            </span>
                            {a.unread && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                            {a.message}
                          </p>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-[11px] text-slate-500">
                      You&apos;re all caught up! Follow cinephiles or add upcoming releases to receive alerts.
                    </p>
                  )}
                </div>
              </>
            ) : (
              /* Push Settings Tab */
              <div className="space-y-3">
                <div className="rounded-2xl border border-white/10 bg-[#121725] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-white">Device Push Notifications</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Browser permission:{" "}
                        <span className="font-semibold text-amber-300">{permissionState}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyPush}
                      onClick={() => void handleTogglePush()}
                      className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                        data?.pushSubscribed
                          ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                          : "bg-amber-400 text-slate-950 hover:bg-amber-300"
                      }`}
                    >
                      {busyPush ? "…" : data?.pushSubscribed ? "Active" : "Enable Push"}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={sendingTest}
                    onClick={() => void handleSendTestPush()}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    {sendingTest ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Send Test Push Alert Now
                  </button>
                </div>

                {statusMsg && (
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                    {statusMsg}
                  </div>
                )}

                {data && (
                  <div className="space-y-2">
                    {(
                      [
                        {
                          key: "releaseRadar",
                          label: "Watchlist Release Radar",
                          desc: "When a watchlisted movie hits theaters this week",
                        },
                        {
                          key: "friendFiveStar",
                          label: "Friend 5★ Reviews & Mentions",
                          desc: "When someone you follow drops a 5-star rave",
                        },
                        {
                          key: "clubOuting",
                          label: "Watch-Along & Club Outings",
                          desc: "When friends join or schedule a Watch-Along",
                        },
                        {
                          key: "tasteTwin",
                          label: "90%+ Taste Twin Alerts",
                          desc: "When a new high-match cinephile joins CineBridge",
                        },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121725]/80 p-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-white">{item.label}</p>
                          <p className="text-[11px] text-slate-400">{item.desc}</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={data.settings[item.key]}
                          onChange={() => void toggleSetting(item.key)}
                          className="h-4 w-4 accent-amber-400"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
