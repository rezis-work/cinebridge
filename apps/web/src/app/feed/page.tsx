"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Compass,
  Loader2,
  MessageSquare,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { CommunitySidebar } from "@/components/community/community-sidebar";
import { FeedComposer } from "@/components/community/feed-composer";
import { FeedPostCard } from "@/components/community/feed-post-card";
import { ReportModal } from "@/components/community/report-modal";
import {
  POST_KIND_META,
  type ClubLiteDto,
  type FeedPostDto,
  type PostKind,
  type PublicShelfLiteDto,
} from "@/components/community/types";
import { apiRequest, ApiClientError } from "@/lib/api-client";

type FeedTab = "discovery" | "following" | "saved";

const POST_FILTER_KINDS: Array<{ id: "" | PostKind; label: string }> = [
  { id: "", label: "All Posts" },
  { id: "RECOMMENDATION", label: "Recommendations" },
  { id: "REVIEW", label: "Reviews" },
  { id: "POLL", label: "Polls" },
  { id: "QUESTION", label: "Questions" },
  { id: "COLLECTION", label: "Collections" },
  { id: "VISIT_CARD", label: "Visit Cards" },
];

export default function CommunityFeedPage() {
  const { account } = useAuth();

  // Feed tabs & filters
  const [tab, setTab] = useState<FeedTab>("discovery");
  const [kindFilter, setKindFilter] = useState<"" | PostKind>("");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [safeMode, setSafeMode] = useState(true);
  const [titleFilter, setTitleFilter] = useState<{ id: string; canonicalTitle: string } | null>(
    null,
  );
  const [forcedComposerKind, setForcedComposerKind] = useState<PostKind | null>(null);

  // Feed data + cursor pagination
  const [posts, setPosts] = useState<FeedPostDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Sidebar live widgets
  const [clubs, setClubs] = useState<ClubLiteDto[]>([]);
  const [publicShelves, setPublicShelves] = useState<PublicShelfLiteDto[]>([]);

  // Optimistic local graphs (following authors + watchlist title IDs)
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());

  // Report modal & toast
  const [reportTarget, setReportTarget] = useState<{
    type: "POST" | "COMMENT";
    id: string;
  } | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "err" } | null>(null);

  const composerRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string, tone: "ok" | "err" = "ok") => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Fetch sidebar widgets + user watchlist once
  useEffect(() => {
    void Promise.all([
      apiRequest<{ items: ClubLiteDto[] }>("/v1/clubs?limit=5").catch(() => ({ items: [] })),
      apiRequest<{ items: PublicShelfLiteDto[] }>("/v1/collections/public?limit=5").catch(() => ({
        items: [],
      })),
      account
        ? apiRequest<{ items: Array<{ titleId: string }> }>(
            "/v1/me/watch-history?status=WATCH_LATER&limit=100",
          ).catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
    ]).then(([clubsRes, shelvesRes, wlRes]) => {
      setClubs(clubsRes.items);
      setPublicShelves(shelvesRes.items);
      setWatchlistIds(new Set(wlRes.items.map((x) => x.titleId)));
    });
  }, [account]);

  const fetchFeedPage = useCallback(
    async (cursor: string | null, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const apiScope = tab === "following" ? "following" : "discovery";
        const qs = new URLSearchParams({
          scope: apiScope,
          limit: "25",
        });
        if (titleFilter) qs.set("titleId", titleFilter.id);
        if (cursor) qs.set("cursor", cursor);

        const res = await apiRequest<{ items: FeedPostDto[]; nextCursor: string | null }>(
          `/v1/social/feed?${qs.toString()}`,
        );

        if (append) {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
          });
        } else {
          setPosts(res.items);
        }
        setNextCursor(res.nextCursor ?? null);

        // If on following tab, mark returned authors as followed
        if (apiScope === "following") {
          setFollowingIds((prev) => {
            const next = new Set(prev);
            for (const p of res.items) next.add(p.authorId);
            return next;
          });
        }
      } catch (err) {
        showToast(
          err instanceof ApiClientError ? err.message : "Failed to load community feed",
          "err",
        );
      } finally {
        if (append) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [tab, titleFilter, showToast],
  );

  useEffect(() => {
    void fetchFeedPage(null, false);
  }, [fetchFeedPage]);

  // Optimistic reactions (zero jarring page reload!)
  const handleToggleLike = useCallback(
    async (post: FeedPostDto) => {
      if (!account) {
        showToast("Sign in to like posts.", "err");
        return;
      }
      const nextLiked = !post.viewerLiked;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                viewerLiked: nextLiked,
                likesCount: Math.max(0, p.likesCount + (nextLiked ? 1 : -1)),
              }
            : p,
        ),
      );
      try {
        await apiRequest("/v1/social/reactions", {
          method: nextLiked ? "POST" : "DELETE",
          body: JSON.stringify({ targetType: "POST", targetId: post.id, kind: "LIKE" }),
        });
      } catch {
        // Rollback on failure
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? {
                  ...p,
                  viewerLiked: !nextLiked,
                  likesCount: Math.max(0, p.likesCount + (nextLiked ? -1 : 1)),
                }
              : p,
          ),
        );
        showToast("Could not update like.", "err");
      }
    },
    [account, showToast],
  );

  const handleToggleBookmark = useCallback(
    async (post: FeedPostDto) => {
      if (!account) {
        showToast("Sign in to bookmark posts.", "err");
        return;
      }
      const nextSaved = !post.viewerBookmarked;
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, viewerBookmarked: nextSaved } : p)),
      );
      try {
        await apiRequest("/v1/social/reactions", {
          method: nextSaved ? "POST" : "DELETE",
          body: JSON.stringify({ targetType: "POST", targetId: post.id, kind: "BOOKMARK" }),
        });
        showToast(nextSaved ? "Saved to Bookmarks" : "Removed from Bookmarks");
      } catch {
        setPosts((prev) =>
          prev.map((p) => (p.id === post.id ? { ...p, viewerBookmarked: !nextSaved } : p)),
        );
        showToast("Could not update bookmark.", "err");
      }
    },
    [account, showToast],
  );

  const handleToggleFollow = useCallback(
    async (authorId: string) => {
      if (!account) {
        showToast("Sign in to follow cinephiles.", "err");
        return;
      }
      const alreadyFollowing = followingIds.has(authorId);
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (alreadyFollowing) next.delete(authorId);
        else next.add(authorId);
        return next;
      });
      try {
        await apiRequest(`/v1/social/follow/${authorId}`, {
          method: alreadyFollowing ? "DELETE" : "POST",
        });
        showToast(alreadyFollowing ? "Unfollowed member" : "Now following!");
      } catch {
        setFollowingIds((prev) => {
          const next = new Set(prev);
          if (alreadyFollowing) next.add(authorId);
          else next.delete(authorId);
          return next;
        });
        showToast("Could not update follow status.", "err");
      }
    },
    [account, followingIds, showToast],
  );

  const handleAddToWatchlist = useCallback(
    async (titleId: string, titleName: string) => {
      if (!account) {
        showToast("Sign in to save to your watchlist.", "err");
        return;
      }
      setWatchlistIds((prev) => new Set(prev).add(titleId));
      try {
        await apiRequest(`/v1/me/watch-history/${titleId}`, {
          method: "PUT",
          body: JSON.stringify({ status: "WATCH_LATER" }),
        });
        showToast(`Added "${titleName}" to your Watchlist`);
      } catch {
        setWatchlistIds((prev) => {
          const next = new Set(prev);
          next.delete(titleId);
          return next;
        });
        showToast("Could not add to watchlist.", "err");
      }
    },
    [account, showToast],
  );

  const handleDeletePost = useCallback(
    async (postId: string) => {
      try {
        await apiRequest(`/v1/social/posts/${postId}`, { method: "DELETE" });
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        showToast("Post deleted");
      } catch {
        showToast("Could not delete post.", "err");
      }
    },
    [showToast],
  );

  const handleMuteAuthor = useCallback(
    async (authorId: string, username: string) => {
      try {
        await apiRequest(`/v1/social/mute/${authorId}`, { method: "POST" });
        setPosts((prev) => prev.filter((p) => p.authorId !== authorId));
        showToast(`Muted @${username}`);
      } catch {
        showToast("Could not mute author.", "err");
      }
    },
    [showToast],
  );

  // Client-side filters (Saved tab, kind pill, search query)
  const visiblePosts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (tab === "saved" && !p.viewerBookmarked) return false;
      if (kindFilter && p.kind !== kindFilter) return false;
      if (q) {
        const hay = [
          p.body,
          p.author?.displayName ?? "",
          p.author?.username ?? "",
          p.title?.canonicalTitle ?? "",
          ...(p.pollOptions ?? []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, tab, kindFilter, deferredSearchQuery]);

  const savedCount = useMemo(() => posts.filter((p) => p.viewerBookmarked).length, [posts]);

  return (
    <div className="space-y-6 pb-12">
      {/* ============================================================
          HERO HEADER + TABS + SAFE MODE
      ============================================================ */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_90%_at_85%_0%,rgba(245,184,65,0.14),transparent_60%),radial-gradient(ellipse_55%_80%_at_5%_100%,rgba(45,212,191,0.08),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              CineBridge Lounge
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Community Feed
            </h1>
            <p className="mt-1 max-w-xl text-sm text-slate-400">
              Spoiler-safe film discussions, live polls, recommendations, curated shelves &amp;
              sanitized cinema visit cards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Tabs */}
            <div className="inline-flex rounded-2xl border border-white/10 bg-[#080b12] p-1">
              <button
                type="button"
                onClick={() => setTab("discovery")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  tab === "discovery"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Discovery
              </button>
              <button
                type="button"
                onClick={() => setTab("following")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  tab === "following"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Following
              </button>
              {account && (
                <button
                  type="button"
                  onClick={() => setTab("saved")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    tab === "saved"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved {savedCount > 0 ? `(${savedCount})` : ""}
                </button>
              )}
            </div>

            {/* Spoiler Safe Mode Switch */}
            <button
              type="button"
              onClick={() => setSafeMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                safeMode
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
              }`}
              title="Keep spoiler-tagged posts shielded until clicked"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Spoiler Safe
            </button>
          </div>
        </div>
      </section>

      {/* ============================================================
          TWO-COLUMN CINEMA LOUNGE LAYOUT
      ============================================================ */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        {/* LEFT MAIN COLUMN */}
        <div className="space-y-5">
          {/* Rich Multi-Mode Composer */}
          <div ref={composerRef}>
            {account ? (
              <FeedComposer
                username={account.profile.username}
                displayName={account.profile.displayName}
                forcedKind={forcedComposerKind}
                onPublished={(created) => {
                  setForcedComposerKind(null);
                  setPosts((prev) => [created, ...prev]);
                  showToast("Published to the community feed!");
                }}
                onError={(msg) => showToast(msg, "err")}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
                <div>
                  <p className="text-sm font-bold text-white">Join the CineBridge Cinema Lounge</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Sign in to publish recommendations, run film polls, tag movies, and follow
                    cinephiles.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/login"
                    className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-200 hover:border-white/30"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                  >
                    Join Free
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Search & Post-Type Filter Bar */}
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0d111b] p-3.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                autoComplete="off"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchQuery) {
                    e.preventDefault();
                    setSearchQuery("");
                  }
                }}
                placeholder="Search discussions, movies, polls, or @authors…"
                className="w-full rounded-xl border border-white/10 bg-[#080b12] py-2 pl-9 pr-10 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear feed search"
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {POST_FILTER_KINDS.map((f) => {
                const active = kindFilter === f.id;
                return (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => setKindFilter(f.id)}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      active
                        ? "border-amber-400 bg-amber-400 text-slate-950"
                        : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {titleFilter && (
              <div className="flex items-center justify-between rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
                <span>
                  Filtering discussions about:{" "}
                  <strong className="text-white">{titleFilter.canonicalTitle}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setTitleFilter(null)}
                  className="inline-flex items-center gap-1 font-bold hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </button>
              </div>
            )}
          </div>

          {/* Posts Feed */}
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="cb-shimmer h-44 rounded-3xl border border-white/10" />
              ))}
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center">
              <MessageSquare className="mx-auto h-9 w-9 text-amber-300/70" aria-hidden="true" />
              <h2 className="mt-3 text-base font-bold text-white">
                {tab === "saved"
                  ? "No bookmarked posts yet"
                  : tab === "following"
                    ? "Your following feed is quiet"
                    : kindFilter
                      ? `No ${POST_KIND_META[kindFilter].label.toLowerCase()} posts yet`
                      : "No community posts yet"}
              </h2>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-400">
                {tab === "saved"
                  ? "Tap Save on any recommendation, poll, or review to keep it here."
                  : tab === "following"
                    ? "Follow cinephiles from Discovery to see their posts here."
                    : "Start a movie debate, share a hidden gem, or post your latest screening!"}
              </p>
              {(tab !== "discovery" || kindFilter || searchQuery || titleFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setTab("discovery");
                    setKindFilter("");
                    setSearchQuery("");
                    setTitleFilter(null);
                  }}
                  className="mt-4 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                >
                  Back to All Discovery Posts
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visiblePosts.map((post) => (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  viewerUserId={account?.user.id ?? null}
                  safeMode={safeMode}
                  isFollowingAuthor={followingIds.has(post.authorId)}
                  inWatchlist={Boolean(post.titleId && watchlistIds.has(post.titleId))}
                  onToggleLike={handleToggleLike}
                  onToggleBookmark={handleToggleBookmark}
                  onToggleFollow={handleToggleFollow}
                  onAddToWatchlist={handleAddToWatchlist}
                  onDeletePost={handleDeletePost}
                  onMuteAuthor={handleMuteAuthor}
                  onOpenReport={(type, id) => setReportTarget({ type, id })}
                  onCommentAdded={(postId) =>
                    setPosts((prev) =>
                      prev.map((p) =>
                        p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p,
                      ),
                    )
                  }
                  onToast={(msg) => showToast(msg)}
                />
              ))}

              {/* Load More Cursor Pagination */}
              {nextCursor && tab !== "saved" && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void fetchFeedPage(nextCursor, true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0d111b] px-6 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-white disabled:opacity-50"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
                        Loading more…
                      </>
                    ) : (
                      "Load More Discussions"
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT SIDEBAR WIDGETS */}
        <CommunitySidebar
          posts={posts}
          clubs={clubs}
          publicShelves={publicShelves}
          activeTitleId={titleFilter?.id ?? null}
          onFilterByTitle={(t) => setTitleFilter(t)}
          onQuickStartPoll={() => {
            setForcedComposerKind("POLL");
            composerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
        />
      </div>

      {/* Report Modal */}
      <ReportModal
        open={Boolean(reportTarget)}
        targetType={reportTarget?.type ?? "POST"}
        targetId={reportTarget?.id ?? null}
        onClose={() => setReportTarget(null)}
        onSubmitted={(msg) => showToast(msg)}
      />

      {/* Floating Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl ${
            toast.tone === "err"
              ? "border-rose-500/45 bg-[#1b0c12] text-rose-200"
              : "border-amber-400/40 bg-[#121622] text-amber-100"
          }`}
        >
          <span>{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
