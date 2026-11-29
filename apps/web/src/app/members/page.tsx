"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Clapperboard,
  Film,
  Loader2,
  Lock,
  MessageSquare,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { PaginationBar } from "@/components/discover/pagination-bar";
import { AvatarDisplay, resolveProfileTheme } from "@/components/profile/profile-theme";
import type {
  ArchetypeCategorySlug,
  MemberSearchItemDto,
  MembersDirectoryResponseDto,
} from "@/components/search/types";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";

type SortMode = "match" | "popular" | "active" | "newest";

const DEFAULT_ARCHETYPES: Array<{ slug: ArchetypeCategorySlug; label: string }> = [
  { slug: "sci-fi", label: "Sci-Fi Architects" },
  { slug: "thriller", label: "Neo-Noir & Thriller" },
  { slug: "drama", label: "Prestige Drama" },
  { slug: "horror", label: "After-Hours Horror" },
  { slug: "comedy", label: "Comedy Curators" },
  { slug: "animation", label: "Animation & Visuals" },
  { slug: "action", label: "Big-Screen Spectacle" },
  { slug: "documentary", label: "Documentary Archivists" },
  { slug: "eclectic", label: "Eclectic Explorers" },
];

function getMatchStyle(pct: number): string {
  if (pct >= 80) {
    return "border-emerald-400/45 bg-emerald-400/15 text-emerald-200";
  }
  if (pct >= 60) {
    return "border-amber-400/45 bg-amber-400/15 text-amber-200";
  }
  return "border-violet-400/45 bg-violet-400/15 text-violet-200";
}

function MembersDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { account } = useAuth();

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [archetype, setArchetype] = useState<ArchetypeCategorySlug | "">(() => {
    const raw = searchParams.get("archetype") as ArchetypeCategorySlug | null;
    return DEFAULT_ARCHETYPES.some((a) => a.slug === raw) ? (raw as ArchetypeCategorySlug) : "";
  });
  const [sort, setSort] = useState<SortMode>(() => {
    const raw = searchParams.get("sort") as SortMode | null;
    if (raw === "match" || raw === "popular" || raw === "active" || raw === "newest") return raw;
    return "match";
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(18);

  const [data, setData] = useState<MembersDirectoryResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [followOverrides, setFollowOverrides] = useState<Record<string, boolean>>({});
  const [followerDelta, setFollowerDelta] = useState<Record<string, number>>({});
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const {
    debouncedQuery,
    isPending: isSearchPending,
    flushNow,
  } = useDebouncedSearchQuery(query, {
    delayMs: 300,
    minLength: 1,
  });

  const effectiveSort: SortMode = !account && sort === "match" ? "popular" : sort;

  const requestPath = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (archetype) params.set("archetype", archetype);
    params.set("sort", effectiveSort);
    params.set("page", String(page));
    params.set("limit", String(pageSize));
    return `/v1/search/members?${params.toString()}`;
  }, [debouncedQuery, archetype, effectiveSort, page, pageSize]);

  useEffect(() => {
    const cached = getCachedSearch<MembersDirectoryResponseDto>(requestPath);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    void cachedSearchRequest<MembersDirectoryResponseDto>(requestPath, controller.signal, 25_000)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
        }
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [requestPath]);

  const handleToggleFollow = useCallback(
    async (member: MemberSearchItemDto) => {
      if (!account) {
        router.push("/login");
        return;
      }
      if (member.isSelf || followBusyId === member.userId) return;

      const currentFollowing = followOverrides[member.userId] ?? member.viewerIsFollowing;
      const nextFollowing = !currentFollowing;
      const deltaStep = nextFollowing ? 1 : -1;

      setFollowOverrides((prev) => ({ ...prev, [member.userId]: nextFollowing }));
      setFollowerDelta((prev) => ({
        ...prev,
        [member.userId]: (prev[member.userId] ?? 0) + deltaStep,
      }));
      setFollowBusyId(member.userId);

      try {
        await apiRequest(`/v1/social/follow/${member.userId}`, {
          method: nextFollowing ? "POST" : "DELETE",
        });
      } catch {
        setFollowOverrides((prev) => ({ ...prev, [member.userId]: currentFollowing }));
        setFollowerDelta((prev) => ({
          ...prev,
          [member.userId]: (prev[member.userId] ?? 0) - deltaStep,
        }));
      } finally {
        setFollowBusyId(null);
      }
    },
    [account, followBusyId, followOverrides, router],
  );

  const archetypes = data?.availableArchetypes ?? DEFAULT_ARCHETYPES;

  return (
    <div className="space-y-6 pb-12">
      {/* Directory Switcher: CineBridge Members ↔ Actors & Directors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="People directories"
          className="inline-flex items-center rounded-2xl border border-white/10 bg-[#0b0f19] p-1"
        >
          <span
            role="tab"
            aria-selected="true"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            CineBridge Members
          </span>
          <Link
            href="/people"
            role="tab"
            aria-selected="false"
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:text-white"
          >
            <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
            Actors &amp; Directors
          </Link>
        </div>

        <p className="hidden text-xs text-slate-400 sm:block">
          Tip: Press{" "}
          <kbd className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
            ⌘K
          </kbd>{" "}
          and type <span className="font-mono text-emerald-300">@username</span> from anywhere
        </p>
      </div>

      {/* Hero Header & Search Studio */}
      <section className="rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#141929] via-[#0e121c] to-[#080a10] p-6 shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-200">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Cinephile Community &amp; Taste Twins
          </span>
          {data && (
            <span className="text-xs text-slate-400">
              {data.totalCount.toLocaleString()}{" "}
              {data.totalCount === 1 ? "member" : "members"} found
            </span>
          )}
        </div>

        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Discover CineBridge Members
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
          Search cinephiles by <span className="text-white">@username</span>, display name, bio, or
          taste archetype — compare live Taste Match %, browse All-Time 4 favorites, and blend movie
          nights together.
        </p>

        {/* Search + Sort Row */}
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              flushNow();
            }}
            role="search"
            aria-label="Search CineBridge members"
            className="relative flex-1"
          >
            {loading && data ? (
              <Loader2
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-400"
                aria-hidden="true"
              />
            ) : (
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400/80"
                aria-hidden="true"
              />
            )}
            <input
              ref={searchInputRef}
              type="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (query) {
                    e.preventDefault();
                    setQuery("");
                    flushNow("");
                    setPage(1);
                  } else {
                    searchInputRef.current?.blur();
                  }
                }
              }}
              placeholder="Search @username, name, bio, or archetype (e.g. @rezi, sci-fi, noir, thriller)..."
              className={`w-full rounded-2xl border border-white/10 bg-[#07090f] py-3 pl-11 text-sm text-white placeholder:text-slate-500 transition focus:border-amber-400/60 ${
                isSearchPending && query.trim().length >= 1 ? "pr-12 sm:pr-28" : "pr-12"
              }`}
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {isSearchPending && query.trim().length >= 1 && (
                <button
                  type="submit"
                  className="hidden rounded-lg border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25 sm:inline-block"
                >
                  Search ↵
                </button>
              )}
              {query && (
                <button
                  type="button"
                  aria-label="Clear member search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    flushNow("");
                    setPage(1);
                    requestAnimationFrame(() => searchInputRef.current?.focus());
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>

          {/* Sort Segmented Control */}
          <div className="no-scrollbar inline-flex shrink-0 items-center overflow-x-auto rounded-2xl border border-white/10 bg-[#07090f] p-1">
            {(
              [
                ...(account ? [{ id: "match" as SortMode, label: "Best Match" }] : []),
                { id: "popular" as SortMode, label: "Most Followed" },
                { id: "active" as SortMode, label: "Most Active" },
                { id: "newest" as SortMode, label: "Newest" },
              ] as Array<{ id: SortMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSort(opt.id);
                  setPage(1);
                }}
                className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  effectiveSort === opt.id
                    ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Archetype Filter Pills */}
        <div className="no-scrollbar mt-4 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => {
              setArchetype("");
              setPage(1);
            }}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              archetype === ""
                ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            All Archetypes
          </button>
          {archetypes.map((arch) => {
            const active = archetype === arch.slug;
            return (
              <button
                key={arch.slug}
                type="button"
                onClick={() => {
                  setArchetype(active ? "" : arch.slug);
                  setPage(1);
                }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                    : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {arch.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Member Cards Grid */}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="cb-shimmer h-64 rounded-3xl border border-white/[0.07]"
            />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.items.map((member) => {
              const theme = resolveProfileTheme(member.accentTheme);
              const isFollowing = followOverrides[member.userId] ?? member.viewerIsFollowing;
              const followersCount = Math.max(
                0,
                member.followersCount + (followerDelta[member.userId] ?? 0),
              );
              const isBusy = followBusyId === member.userId;

              return (
                <article
                  key={member.userId}
                  className="cb-card group flex flex-col overflow-hidden rounded-3xl border border-white/[0.09] bg-[#0d111b] shadow-lg transition hover:border-amber-400/35 hover:shadow-xl hover:shadow-black/50"
                >
                  {/* Accent Header Ribbon */}
                  <div className={`relative h-14 bg-gradient-to-r ${theme.barGradient}`}>
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d111b] via-[#0d111b]/35 to-transparent" />
                    <div className="absolute right-3.5 top-3 flex items-center gap-1.5">
                      {member.tasteMatchPct !== null && (
                        <span
                          title={
                            member.sharedTitlesCount > 0
                              ? `${member.tasteMatchPct}% taste match · ${member.sharedTitlesCount} shared films`
                              : `${member.tasteMatchPct}% genre taste match`
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold backdrop-blur-sm ${getMatchStyle(member.tasteMatchPct)}`}
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {member.tasteMatchPct}% Match
                        </span>
                      )}
                      {member.isSelf && (
                        <span className="rounded-full border border-white/20 bg-black/50 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 backdrop-blur-sm">
                          You
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="-mt-7 flex flex-1 flex-col px-5 pb-5">
                    <div className="flex items-end justify-between gap-3">
                      <Link
                        href={`/u/${encodeURIComponent(member.username)}`}
                        className="flex min-w-0 items-end gap-3"
                      >
                        <AvatarDisplay
                          avatarAssetKey={member.avatarAssetKey}
                          displayName={member.displayName}
                          username={member.username}
                          size="md"
                          className="shrink-0 ring-4 ring-[#0d111b]"
                        />
                        <div className="min-w-0 pb-0.5">
                          <div className="flex items-center gap-1.5">
                            <h2 className="truncate text-base font-extrabold text-white transition group-hover:text-amber-300">
                              {member.displayName}
                            </h2>
                            {member.isPrivate && (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-slate-500"
                                aria-label="Private account"
                              />
                            )}
                          </div>
                          <p className="truncate text-xs text-slate-400">@{member.username}</p>
                        </div>
                      </Link>
                    </div>

                    {/* Archetype & Top Genres */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${theme.accentBorder} ${theme.accentBg} ${theme.accentText}`}
                      >
                        {member.archetype}
                      </span>
                      {member.topGenres.slice(0, 2).map((genre) => (
                        <span
                          key={genre}
                          className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300"
                        >
                          {genre}
                        </span>
                      ))}
                    </div>

                    {/* Bio or Subline */}
                    <p className="mt-2.5 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-slate-300">
                      {member.bio?.trim() || member.archetypeSubline}
                    </p>

                    {/* Mini Pinned Favorites Poster Trio */}
                    {member.pinnedPosters.length > 0 && (
                      <div className="mt-3 flex items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          {member.pinnedPosters.map((url, idx) => {
                            const src = optimizePosterUrl(url, "w185") ?? url;
                            return (
                              <div
                                key={`${member.userId}-p-${idx}`}
                                className="h-12 w-8 overflow-hidden rounded-md border border-white/10 bg-[#141926]"
                              >
                                <img
                                  src={src}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            );
                          })}
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          All-Time Picks
                        </span>
                      </div>
                    )}

                    {/* Stats Strip */}
                    <div className="mt-auto pt-4">
                      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/[0.06] bg-[#080b12] px-3 py-2 text-center">
                        <div>
                          <p className="text-xs font-extrabold text-white">
                            {member.isPrivate && !member.isSelf ? "—" : member.watchedCount}
                          </p>
                          <p className="inline-flex items-center justify-center gap-1 text-[10px] text-slate-500">
                            <Film className="h-2.5 w-2.5" aria-hidden="true" />
                            Watched
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-white">{followersCount}</p>
                          <p className="inline-flex items-center justify-center gap-1 text-[10px] text-slate-500">
                            <Users className="h-2.5 w-2.5" aria-hidden="true" />
                            Followers
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-white">
                            {member.isPrivate && !member.isSelf ? "—" : member.reviewsCount}
                          </p>
                          <p className="inline-flex items-center justify-center gap-1 text-[10px] text-slate-500">
                            <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                            Reviews
                          </p>
                        </div>
                      </div>

                      {/* Action Footer */}
                      <div className="mt-3 flex items-center gap-2">
                        {!member.isSelf ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleFollow(member)}
                            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.98] ${
                              isFollowing
                                ? "border border-white/15 bg-white/[0.06] text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                                : "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm shadow-amber-500/20 hover:brightness-105"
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
                                Follow
                              </>
                            )}
                          </button>
                        ) : (
                          <Link
                            href="/profile"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/12 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20"
                          >
                            Edit Your Profile
                          </Link>
                        )}

                        {!member.isSelf && !member.isPrivate && (
                          <Link
                            href={`/companion?blend=${encodeURIComponent(member.username)}`}
                            title={`Blend taste with @${member.username}`}
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/45 hover:bg-amber-400/10 hover:text-amber-200"
                          >
                            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Blend</span>
                          </Link>
                        )}

                        <Link
                          href={`/u/${encodeURIComponent(member.username)}`}
                          className="inline-flex items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/[0.08] hover:text-white"
                        >
                          Profile
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {data.totalPages > 1 && (
            <PaginationBar
              page={data.page}
              totalPages={data.totalPages}
              totalCount={data.totalCount}
              pageSize={data.pageSize}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          )}
        </>
      ) : (
        <div className="rounded-3xl border border-white/10 bg-[#0d111b] px-6 py-16 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-slate-400">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-white">No CineBridge members matched</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            Try clearing your archetype filter or searching a different `@username`, name, or cinema
            genre.
          </p>
          {(query || archetype) && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                flushNow("");
                setArchetype("");
                setPage(1);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function MembersDirectoryPage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 gap-4 py-8 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="cb-shimmer h-64 rounded-3xl border border-white/[0.07]" />
          ))}
        </div>
      }
    >
      <MembersDirectoryContent />
    </Suspense>
  );
}
