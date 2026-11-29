"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Cpu,
  Flame,
  Heart,
  Loader2,
  MapPin,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AvatarDisplay } from "@/components/profile/profile-theme";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import type { MemberSearchItemDto, SharedFavoriteTitleDto, TasteTwinsResponseDto } from "./types";

export function formatSharedTitlesLine(shared: SharedFavoriteTitleDto[]): string {
  const names = shared.map((s) => s.canonicalTitle).filter(Boolean);
  if (names.length === 0) return "";
  if (names.length === 1) return `You both love ${names[0]}`;
  if (names.length === 2) return `You both love ${names[0]} & ${names[1]}`;
  return `You both love ${names[0]}, ${names[1]} & ${names[2]}`;
}

function MatchRadialRing({ pct }: { pct: number }) {
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const dashOffset = circumference * (1 - clamped / 100);
  const strokeColor =
    clamped >= 80 ? "#34d399" : clamped >= 60 ? "#fbbf24" : "#a78bfa";

  return (
    <div className="relative flex h-13 w-13 shrink-0 items-center justify-center">
      <svg className="h-13 w-13 -rotate-90" viewBox="0 0 52 52" aria-hidden="true">
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="4"
        />
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs font-black leading-none text-white">{clamped}%</span>
        <span className="mt-0.5 text-[8px] font-bold uppercase tracking-wider text-slate-400">
          match
        </span>
      </div>
    </div>
  );
}

interface TasteTwinsSpotlightProps {
  variant?: "spotlight" | "sidebar";
  limit?: number;
  onSelectTwinsLens?: () => void;
}

export function TasteTwinsSpotlight({
  variant = "spotlight",
  limit = variant === "sidebar" ? 3 : 3,
  onSelectTwinsLens,
}: TasteTwinsSpotlightProps) {
  const router = useRouter();
  const { account, country } = useAuth();

  const [res, setRes] = useState<TasteTwinsResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [followOverrides, setFollowOverrides] = useState<Record<string, boolean>>({});
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const countryParam = country && country.length === 2 ? `&country=${encodeURIComponent(country)}` : "";
    void apiRequest<TasteTwinsResponseDto>(
      `/v1/search/taste-twins?limit=${limit}${countryParam}`,
    )
      .then((data) => {
        if (active) setRes(data);
      })
      .catch(() => {
        if (active) setRes(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [account?.user.id, country, limit]);

  const handleToggleFollow = useCallback(
    async (e: React.MouseEvent, member: MemberSearchItemDto) => {
      e.preventDefault();
      e.stopPropagation();

      if (!account) {
        router.push("/login");
        return;
      }
      if (member.isSelf || followBusyId === member.userId) return;

      const cur = followOverrides[member.userId] ?? member.viewerIsFollowing;
      const next = !cur;
      setFollowOverrides((prev) => ({ ...prev, [member.userId]: next }));
      setFollowBusyId(member.userId);
      try {
        await apiRequest(`/v1/social/follow/${member.userId}`, {
          method: next ? "POST" : "DELETE",
        });
      } catch {
        setFollowOverrides((prev) => ({ ...prev, [member.userId]: cur }));
      } finally {
        setFollowBusyId(null);
      }
    },
    [account, followBusyId, followOverrides, router],
  );

  // ============================================================
  // COMPACT SIDEBAR MODE (for Community Feed /feed)
  // ============================================================
  if (variant === "sidebar") {
    const twins = res?.twins ?? [];
    return (
      <div className="relative overflow-hidden rounded-2xl border border-emerald-400/20 bg-[#0d111b] p-4">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_80%_at_95%_0%,rgba(52,211,153,0.12),transparent_65%)]"
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                {account ? "Your Taste Twins" : "Top Cinephiles"}
              </h2>
            </div>
            <Link
              href="/members?lens=twins"
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-300 hover:underline"
            >
              See all
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="mt-3 space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="cb-shimmer h-14 rounded-xl" />
              ))}
            </div>
          ) : twins.length === 0 ? (
            <div className="mt-3 rounded-xl border border-white/10 bg-[#080b12] p-3 text-center">
              <p className="text-xs font-semibold text-slate-200">
                Rate 3+ titles to unlock your Taste Twins
              </p>
              <Link
                href="/members"
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline"
              >
                Explore Members Directory
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {twins.slice(0, 3).map((twin) => {
                const isFollowing = followOverrides[twin.userId] ?? twin.viewerIsFollowing;
                const isBusy = followBusyId === twin.userId;
                const sharedLine = formatSharedTitlesLine(twin.sharedFavorites);
                return (
                  <div
                    key={twin.userId}
                    className="rounded-xl border border-white/[0.07] bg-[#080b12] p-2.5 transition hover:border-emerald-400/35"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/u/${encodeURIComponent(twin.username)}`}
                        className="flex min-w-0 items-center gap-2.5"
                      >
                        <AvatarDisplay
                          avatarAssetKey={twin.avatarAssetKey}
                          displayName={twin.displayName}
                          username={twin.username}
                          size="xs"
                          className="shrink-0 !rounded-full"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-white hover:text-amber-300">
                              {twin.displayName}
                            </p>
                            {twin.tasteMatchPct !== null && (
                              <span className="shrink-0 rounded-full border border-emerald-400/40 bg-emerald-400/15 px-1.5 py-0.2 text-[10px] font-extrabold text-emerald-200">
                                {twin.tasteMatchPct}%
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[10px] text-slate-400">
                            {twin.archetype}
                          </p>
                        </div>
                      </Link>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => void handleToggleFollow(e, twin)}
                        aria-label={isFollowing ? `Unfollow ${twin.displayName}` : `Follow ${twin.displayName}`}
                        className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold transition active:scale-95 ${
                          isFollowing
                            ? "border border-white/15 bg-white/[0.06] text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
                            : "bg-amber-400 text-slate-950 hover:bg-amber-300"
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : isFollowing ? (
                          "Following"
                        ) : (
                          "Follow"
                        )}
                      </button>
                    </div>
                    {sharedLine && (
                      <p className="mt-1.5 line-clamp-1 text-[10px] font-medium text-emerald-200/85">
                        <Heart
                          className="mr-1 inline h-2.5 w-2.5 text-rose-300"
                          aria-hidden="true"
                        />
                        {sharedLine}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================
  // FULL HERO SPOTLIGHT MODE (for /members)
  // ============================================================
  if (loading) {
    return (
      <section className="rounded-3xl border border-emerald-400/20 bg-gradient-to-br from-[#0e1b1c] via-[#0e121c] to-[#0a0d16] p-6">
        <div className="cb-shimmer h-6 w-56 rounded-xl" />
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="cb-shimmer h-44 rounded-2xl border border-white/10" />
          ))}
        </div>
      </section>
    );
  }

  const twins = res?.twins ?? [];
  const ctx = res?.viewerContext;
  const needsMoreActivity = Boolean(account) && (ctx?.watchedCount ?? 0) === 0 && (ctx?.ratedCount ?? 0) === 0;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-[#0d1c1e] via-[#101422] to-[#0a0d15] p-5 shadow-2xl sm:p-6">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_80%_at_90%_0%,rgba(52,211,153,0.16),transparent_65%),radial-gradient(ellipse_50%_70%_at_10%_100%,rgba(245,184,65,0.1),transparent_65%)]"
        aria-hidden="true"
      />

      <div className="relative">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {account ? "Your Taste Twins" : "Taste Twins Matchmaker"}
              </span>
              {ctx?.vectorPowered && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-400/15 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  Taste Vector Cosine AI
                </span>
              )}
            </div>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              {account
                ? "Cinephiles Whose Taste Mirrors Yours"
                : "Discover Your Cinema Soulmates"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">
              {account
                ? "Ranked live by Upstash Taste Vector cosine similarity, shared 4★+ ratings, and favorite film overlap."
                : "Sign in and rate a few films to unlock real cosine-similarity Taste Match % with every CineBridge member."}
            </p>
          </div>

          {onSelectTwinsLens && twins.length > 0 && (
            <button
              type="button"
              onClick={onSelectTwinsLens}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-emerald-400/35 bg-emerald-400/12 px-3.5 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-400/20 sm:self-auto"
            >
              View All Matches
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Prompt if signed in with empty library */}
        {needsMoreActivity ? (
          <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-amber-100">
                Log or rate 3+ films to activate your Taste Vector
              </p>
              <p className="mt-0.5 text-xs text-amber-200/80">
                Once you mark a few favorites in Discover or Library, CineBridge computes live Taste
                Match % with every cinephile here.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
            >
              Rate Films on Discover
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : !account ? (
          <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#090d16]/85 p-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-300">
                <Users className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-white">
                  Sign in to see your live Taste Match % &amp; shared favorites
                </p>
                <p className="text-xs text-slate-400">
                  We compare your ratings &amp; Taste Vector against cinephiles across CineBridge.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/login"
                className="rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/[0.12]"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:brightness-105"
              >
                Join Free
              </Link>
            </div>
          </div>
        ) : null}

        {/* Taste Twins Cards */}
        {twins.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {twins.slice(0, 3).map((twin, idx) => {
              const isFollowing = followOverrides[twin.userId] ?? twin.viewerIsFollowing;
              const isBusy = followBusyId === twin.userId;
              const sharedLine = formatSharedTitlesLine(twin.sharedFavorites);

              return (
                <div
                  key={twin.userId}
                  className="flex flex-col justify-between rounded-2xl border border-white/[0.1] bg-[#090d16]/90 p-4 shadow-lg transition hover:border-emerald-400/40"
                >
                  <div>
                    {/* Top Row: Identity + Radial Match Ring */}
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        href={`/u/${encodeURIComponent(twin.username)}`}
                        className="flex min-w-0 items-center gap-2.5"
                      >
                        <AvatarDisplay
                          avatarAssetKey={twin.avatarAssetKey}
                          displayName={twin.displayName}
                          username={twin.username}
                          size="sm"
                          className="shrink-0 !rounded-full ring-2 ring-emerald-400/25"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-white/[0.08] px-1.5 py-0.2 font-mono text-[10px] font-bold text-emerald-300">
                              #{idx + 1}
                            </span>
                            <p className="truncate text-sm font-extrabold text-white hover:text-amber-300">
                              {twin.displayName}
                            </p>
                          </div>
                          <p className="truncate text-xs text-slate-400">@{twin.username}</p>
                        </div>
                      </Link>

                      {twin.tasteMatchPct !== null ? (
                        <MatchRadialRing pct={twin.tasteMatchPct} />
                      ) : (
                        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold text-slate-300">
                          {twin.watchedCount} films
                        </span>
                      )}
                    </div>

                    {/* Verdict + Archetype + Location */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {twin.matchVerdict && (
                        <span className="rounded-full border border-emerald-400/35 bg-emerald-400/12 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                          {twin.matchVerdict}
                        </span>
                      )}
                      <span className="truncate rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                        {twin.archetype}
                      </span>
                      {(twin.publicCity || twin.countryCode) && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                          <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                          {twin.publicCity
                            ? `${twin.publicCity}${twin.countryCode ? `, ${twin.countryCode}` : ""}`
                            : twin.countryCode}
                        </span>
                      )}
                    </div>

                    {/* Shared Loved Films ("You both love Interstellar, Dune & Loki") */}
                    {twin.sharedFavorites.length > 0 ? (
                      <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5">
                        <p className="text-[11px] font-semibold leading-snug text-emerald-100">
                          <Heart
                            className="mr-1 inline h-3 w-3 text-rose-400"
                            aria-hidden="true"
                          />
                          {sharedLine}
                        </p>
                        <div className="mt-2 flex items-center gap-1.5">
                          {twin.sharedFavorites.map((fav) => {
                            const poster = optimizePosterUrl(fav.posterUrl, "w185");
                            return (
                              <Link
                                key={fav.titleId}
                                href={`/titles/${fav.titleId}`}
                                title={fav.canonicalTitle}
                                className="h-11 w-7.5 overflow-hidden rounded border border-white/15 bg-[#141926] transition hover:scale-105 hover:border-amber-400/60"
                              >
                                {poster ? (
                                  <img
                                    src={poster}
                                    alt={fav.canonicalTitle}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-500">
                                    ★
                                  </div>
                                )}
                              </Link>
                            );
                          })}
                          {twin.sharedTitlesCount > twin.sharedFavorites.length && (
                            <span className="ml-1 text-[10px] font-semibold text-slate-400">
                              +{twin.sharedTitlesCount - twin.sharedFavorites.length} more shared
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 line-clamp-2 text-xs text-slate-400">
                        {twin.topGenres.length > 0
                          ? `Top genres: ${twin.topGenres.join(" · ")}`
                          : twin.archetypeSubline}
                      </p>
                    )}
                  </div>

                  {/* Action Row */}
                  <div className="mt-3.5 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => void handleToggleFollow(e, twin)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.98] ${
                        isFollowing
                          ? "border border-white/15 bg-white/[0.06] text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                          : "bg-gradient-to-r from-emerald-300 to-teal-400 text-slate-950 shadow-sm hover:brightness-105"
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : isFollowing ? (
                        <>
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Following
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          Follow Twin
                        </>
                      )}
                    </button>

                    <Link
                      href={`/matchmaker?with=${encodeURIComponent(twin.username)}`}
                      title={`Start Movie Night swipe session with @${twin.username}`}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                    >
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      Swipe
                    </Link>

                    <Link
                      href={`/companion?blend=${encodeURIComponent(twin.username)}`}
                      title={`Blend movie night with @${twin.username}`}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-400/35 bg-amber-400/12 px-2.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20"
                    >
                      <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
