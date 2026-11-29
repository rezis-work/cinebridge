"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Film,
  Flame,
  Heart,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Tv,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import {
  saveStoredGuestToken,
  type MatchmakerSessionStateDto,
  type RecentMatchmakerSessionDto,
} from "@/components/matchmaker/types";
import { AvatarDisplay } from "@/components/profile/profile-theme";
import type { MemberSearchItemDto, TasteTwinsResponseDto } from "@/components/search/types";
import { apiRequest } from "@/lib/api-client";
import { useDebouncedSearchQuery } from "@/lib/search-utils";

const GENRE_MOODS = [
  { slug: "science-fiction", label: "Sci-Fi" },
  { slug: "thriller", label: "Thriller" },
  { slug: "comedy", label: "Comedy" },
  { slug: "drama", label: "Drama" },
  { slug: "action", label: "Action" },
  { slug: "horror", label: "Horror" },
  { slug: "romance", label: "Romance" },
  { slug: "animation", label: "Animation" },
  { slug: "mystery", label: "Mystery" },
  { slug: "adventure", label: "Adventure" },
] as const;

const RUNTIME_PRESETS = [
  { label: "Any length", value: null },
  { label: "Quick (≤ 95m)", value: 95 },
  { label: "Under 2h", value: 120 },
  { label: "Under 2.5h", value: 150 },
] as const;

function MatchmakerLobbyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { account } = useAuth();

  const prefillPartner = searchParams.get("with") ?? "";

  // Room builder state
  const [roomTitle, setRoomTitle] = useState("");
  const [guestName, setGuestName] = useState("");
  const [partnerMode, setPartnerMode] = useState<"link" | "friend">(
    prefillPartner ? "friend" : "link",
  );
  const [selectedPartner, setSelectedPartner] = useState<string>(prefillPartner);
  const [partnerSearch, setPartnerSearch] = useState(prefillPartner);
  const [partnerResults, setPartnerResults] = useState<MemberSearchItemDto[]>([]);
  const [tasteTwins, setTasteTwins] = useState<MemberSearchItemDto[]>([]);
  const [mediaType, setMediaType] = useState<"MOVIE" | "SERIES" | "ALL">("MOVIE");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [maxRuntimeMin, setMaxRuntimeMin] = useState<number | null>(null);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Join by code + recent rooms
  const [joinCode, setJoinCode] = useState("");
  const [recentSessions, setRecentSessions] = useState<RecentMatchmakerSessionDto[]>([]);

  const { debouncedQuery: debouncedPartner } = useDebouncedSearchQuery(partnerSearch, {
    delayMs: 250,
    minLength: 1,
  });

  // Load recent rooms + Taste Twins suggestions
  useEffect(() => {
    let active = true;
    void Promise.all([
      account
        ? apiRequest<{ items?: RecentMatchmakerSessionDto[] }>("/v1/matchmaker/sessions").catch(
            () => ({ items: [] }),
          )
        : Promise.resolve({ items: [] }),
      apiRequest<TasteTwinsResponseDto>("/v1/search/taste-twins?limit=5").catch(() => ({
        twins: [],
      })),
    ]).then(([sessionsRes, twinsRes]) => {
      if (!active) return;
      setRecentSessions(sessionsRes.items ?? []);
      setTasteTwins(twinsRes.twins ?? []);
    });
    return () => {
      active = false;
    };
  }, [account]);

  // Search friends by @username
  useEffect(() => {
    if (partnerMode !== "friend" || !debouncedPartner) {
      setPartnerResults([]);
      return;
    }
    let active = true;
    void apiRequest<{ items?: MemberSearchItemDto[] }>(
      `/v1/search/members?q=${encodeURIComponent(debouncedPartner)}&limit=5`,
    )
      .then((res) => {
        if (active) setPartnerResults((res.items ?? []).filter((m) => !m.isSelf));
      })
      .catch(() => {
        if (active) setPartnerResults([]);
      });
    return () => {
      active = false;
    };
  }, [partnerMode, debouncedPartner]);

  const toggleGenre = (slug: string) => {
    setSelectedGenres((prev) =>
      prev.includes(slug) ? prev.filter((g) => g !== slug) : prev.length < 4 ? [...prev, slug] : prev,
    );
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setError(null);

    if (!account && !guestName.trim()) {
      setError("Enter your name (or sign in) to host a Movie Night room.");
      return;
    }

    setCreating(true);
    try {
      const partnerClean =
        partnerMode === "friend" ? selectedPartner.replace(/^@+/, "").trim() : "";

      const res = await apiRequest<MatchmakerSessionStateDto>("/v1/matchmaker/sessions", {
        method: "POST",
        body: JSON.stringify({
          title: roomTitle.trim() || undefined,
          partnerUsername: partnerClean || undefined,
          mediaType,
          genres: selectedGenres,
          maxRuntimeMin,
          deckSize: 18,
          guestDisplayName: !account ? guestName.trim() : undefined,
        }),
      });

      if (res.guestToken) {
        saveStoredGuestToken(res.session.code, res.guestToken);
      }

      router.push(`/matchmaker/${encodeURIComponent(res.session.code)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Movie Night session");
      setCreating(false);
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length < 4) return;
    router.push(`/matchmaker/${encodeURIComponent(clean)}`);
  };

  return (
    <div className="space-y-7 pb-14">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-rose-400/20 bg-gradient-to-br from-[#1d1122] via-[#111422] to-[#080a10] p-6 shadow-2xl sm:p-8">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_75%_at_90%_0%,rgba(251,113,133,0.18),transparent_65%),radial-gradient(ellipse_55%_70%_at_10%_100%,rgba(245,184,65,0.14),transparent_65%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-200">
              <Flame className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Movie Night Swipe Matchmaker
            </span>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Decide What to Watch in 60 Seconds
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">
              CineBridge blends your watchlists + Taste Vectors into a shared swipe deck. Both swipe{" "}
              <span className="font-bold text-rose-300">Pass</span>,{" "}
              <span className="font-bold text-emerald-300">Watch</span>, or{" "}
              <span className="font-bold text-amber-300">Super-Like</span> — the moment you both
              swipe right, it pops <span className="font-bold text-white">It&apos;s a Match!</span>{" "}
              with trailer, runtime, and where to watch.
            </p>
          </div>

          {/* Join by Code Box */}
          <form
            onSubmit={handleJoinByCode}
            className="flex shrink-0 items-center gap-2 rounded-2xl border border-white/12 bg-[#090d16]/90 p-2"
          >
            <input
              type="text"
              maxLength={10}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Room code (e.g. K7M9P2)"
              className="w-44 bg-transparent px-2.5 py-1.5 font-mono text-xs font-bold uppercase tracking-wider text-white placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={joinCode.trim().length < 4}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-amber-400 hover:text-slate-950 disabled:opacity-40"
            >
              Join
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Left: Create a Movie Night Swipe Room */}
        <form
          onSubmit={(e) => void handleCreateSession(e)}
          className="space-y-6 rounded-3xl border border-white/[0.09] bg-[#0d111b] p-5 shadow-xl sm:p-7"
        >
          {/* Step 1: Who are you watching with? */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Step 1 · Watching With
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPartnerMode("link")}
                className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                  partnerMode === "link"
                    ? "border-amber-400/55 bg-amber-400/12 ring-1 ring-amber-400/30"
                    : "border-white/10 bg-[#080b12] hover:border-white/25"
                }`}
              >
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
                  <Link2 className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-white">Quick Shareable Link</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Send a link to anyone — guests can join &amp; swipe in 2 seconds without signing up.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPartnerMode("friend")}
                className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                  partnerMode === "friend"
                    ? "border-emerald-400/55 bg-emerald-400/12 ring-1 ring-emerald-400/30"
                    : "border-white/10 bg-[#080b12] hover:border-white/25"
                }`}
              >
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-300">
                  <Users className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-white">Blend with a CineBridge Friend</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Pre-blends both of your Watchlists &amp; Upstash Taste Vectors before card #1.
                  </p>
                </div>
              </button>
            </div>

            {/* Friend Picker */}
            {partnerMode === "friend" && (
              <div className="mt-3 space-y-3 rounded-2xl border border-emerald-400/20 bg-[#080b12] p-3.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    autoComplete="off"
                    spellCheck={false}
                    value={partnerSearch}
                    onChange={(e) => {
                      setPartnerSearch(e.target.value);
                      setSelectedPartner(e.target.value);
                    }}
                    placeholder="Search friend by @username (e.g. @rezis-moview)..."
                    className="w-full rounded-xl border border-white/12 bg-[#111623] py-2 pl-9 pr-9 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/60"
                  />
                  {partnerSearch && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setPartnerSearch("");
                        setSelectedPartner("");
                        setPartnerResults([]);
                      }}
                      className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Search hits or Taste Twins quick chips */}
                {(partnerResults.length > 0 ? partnerResults : tasteTwins).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(partnerResults.length > 0 ? partnerResults : tasteTwins).map((m) => {
                      const active =
                        selectedPartner.replace(/^@+/, "").toLowerCase() ===
                        m.username.toLowerCase();
                      return (
                        <button
                          key={m.userId}
                          type="button"
                          onClick={() => {
                            setSelectedPartner(m.username);
                            setPartnerSearch(`@${m.username}`);
                          }}
                          className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                            active
                              ? "border-emerald-400/60 bg-emerald-400/20 text-emerald-100"
                              : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/25"
                          }`}
                        >
                          <AvatarDisplay
                            avatarAssetKey={m.avatarAssetKey}
                            displayName={m.displayName}
                            username={m.username}
                            size="xs"
                            className="!h-5 !w-5 !rounded-full"
                          />
                          <span>@{m.username}</span>
                          {m.tasteMatchPct !== null && (
                            <span className="text-[10px] font-extrabold text-emerald-300">
                              {m.tasteMatchPct}%
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Tonight's Vibe */}
          <div className="space-y-4 border-t border-white/[0.07] pt-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Step 2 · Tonight&apos;s Vibe (Optional)
            </p>

            {/* Guest Name if signed out + optional Room Title */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!account && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Your Display Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="e.g. Rezi"
                    className="w-full rounded-xl border border-white/12 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60"
                  />
                </div>
              )}
              <div className={account ? "sm:col-span-2" : ""}>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Room Title (Optional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={roomTitle}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  placeholder="e.g. Friday Date Night, Late-Night Sci-Fi Marathon…"
                  className="w-full rounded-xl border border-white/12 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60"
                />
              </div>
            </div>

            {/* Format + Runtime */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex rounded-2xl border border-white/10 bg-[#080b12] p-1">
                {(
                  [
                    { id: "MOVIE" as const, label: "Movies", icon: Film },
                    { id: "SERIES" as const, label: "TV Series", icon: Tv },
                    { id: "ALL" as const, label: "Both", icon: Sparkles },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMediaType(id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      mediaType === id
                        ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {RUNTIME_PRESETS.map((preset) => {
                  const active = maxRuntimeMin === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setMaxRuntimeMin(preset.value)}
                      className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                        active
                          ? "border-amber-400/55 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Genre Mood Chips */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-400">
                Focus Genres (pick up to 4, or leave blank for full Taste Blend):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {GENRE_MOODS.map((g) => {
                  const active = selectedGenres.includes(g.slug);
                  return (
                    <button
                      key={g.slug}
                      type="button"
                      onClick={() => toggleGenre(g.slug)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                          : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-400 via-amber-300 to-orange-400 px-5 py-3.5 text-sm font-black text-slate-950 shadow-xl shadow-rose-500/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Building Your Blended Deck…
              </>
            ) : (
              <>
                <Heart className="h-4 w-4 fill-slate-950" />
                Create Movie Night Swipe Room
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Right Column: How It Works + Active Rooms */}
        <aside className="space-y-4">
          {/* Active Rooms */}
          {recentSessions.length > 0 && (
            <div className="rounded-3xl border border-white/[0.09] bg-[#0d111b] p-5">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
                <Flame className="h-4 w-4 text-amber-300" />
                Your Active Rooms
              </h2>
              <div className="mt-3 space-y-2.5">
                {recentSessions.map((s) => (
                  <Link
                    key={s.id}
                    href={`/matchmaker/${encodeURIComponent(s.code)}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#080b12] p-3 transition hover:border-amber-400/45"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">{s.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Code <span className="font-mono font-bold text-amber-300">{s.code}</span> ·{" "}
                        {s.participants.length} {s.participants.length === 1 ? "swiper" : "swipers"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                        s.matchCount > 0
                          ? "border border-emerald-400/40 bg-emerald-400/15 text-emerald-200"
                          : "border border-white/10 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      {s.matchCount > 0 ? `${s.matchCount} match${s.matchCount === 1 ? "" : "es"}` : "Resume →"}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* How It Works */}
          <div className="rounded-3xl border border-white/[0.09] bg-[#0d111b] p-5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
              How Swipe Matchmaker Works
            </h2>
            <ol className="mt-3.5 space-y-3 text-xs text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400/20 font-mono text-[11px] font-extrabold text-amber-300">
                  1
                </span>
                <span>
                  <strong className="text-white">Smart Blended Deck:</strong> Overlapping
                  watchlists go first, followed by Upstash Taste Vector midpoint picks (already-seen
                  films filtered out!).
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-400/20 font-mono text-[11px] font-extrabold text-rose-300">
                  2
                </span>
                <span>
                  <strong className="text-white">Swipe Together:</strong> Share your room link or
                  6-letter code. Swipe right to Watch, left to Pass, or up to Super-Like.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 font-mono text-[11px] font-extrabold text-emerald-300">
                  3
                </span>
                <span>
                  <strong className="text-white">Instant Match Screen:</strong> The moment you both
                  swipe right, CineBridge pops the trailer, runtime, and Where to Watch!
                </span>
              </li>
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function MatchmakerLobbyPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 py-8">
          <div className="cb-shimmer h-44 rounded-3xl" />
          <div className="cb-shimmer h-96 rounded-3xl" />
        </div>
      }
    >
      <MatchmakerLobbyContent />
    </Suspense>
  );
}
