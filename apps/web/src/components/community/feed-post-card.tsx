"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart2,
  Bookmark,
  Check,
  Clock,
  CornerDownRight,
  Eye,
  Film,
  Flag,
  FolderHeart,
  Heart,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Send,
  ShieldAlert,
  Ticket,
  Trash2,
  Tv,
  UserCheck,
  UserPlus,
  VolumeX,
} from "lucide-react";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";
import {
  formatSecondsToTimestamp,
  formatWatchAlongBody,
  isMarkerLockedByScrubber,
  parseWatchAlongBody,
} from "@/lib/watch-along";
import {
  formatRelativeTime,
  getInitials,
  POST_KIND_META,
  type CommentDto,
  type FeedPostDto,
} from "./types";

interface FeedPostCardProps {
  post: FeedPostDto;
  viewerUserId: string | null;
  safeMode: boolean;
  isFollowingAuthor: boolean;
  inWatchlist: boolean;
  onToggleLike: (post: FeedPostDto) => Promise<void>;
  onToggleBookmark: (post: FeedPostDto) => Promise<void>;
  onToggleFollow: (authorId: string) => Promise<void>;
  onAddToWatchlist: (titleId: string, titleName: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onMuteAuthor: (authorId: string, username: string) => Promise<void>;
  onOpenReport: (targetType: "POST" | "COMMENT", targetId: string) => void;
  onCommentAdded: (postId: string) => void;
  onToast: (msg: string) => void;
}

const POLL_VOTES_STORAGE_KEY = "cb_community_poll_votes_v1";

function readPollVote(postId: string): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(POLL_VOTES_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, number>;
    return typeof map[postId] === "number" ? map[postId]! : null;
  } catch {
    return null;
  }
}

function savePollVote(postId: string, optionIdx: number): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(POLL_VOTES_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[postId] = optionIdx;
    window.localStorage.setItem(POLL_VOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage failures
  }
}

export function FeedPostCard({
  post,
  viewerUserId,
  safeMode,
  isFollowingAuthor,
  inWatchlist,
  onToggleLike,
  onToggleBookmark,
  onToggleFollow,
  onAddToWatchlist,
  onDeletePost,
  onMuteAuthor,
  onOpenReport,
  onCommentAdded,
  onToast,
}: FeedPostCardProps) {
  const [revealedSpoiler, setRevealedSpoiler] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Interactive Poll vote state
  const [votedOption, setVotedOption] = useState<number | null>(null);

  // Comments & threaded replies
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [commentTagOpen, setCommentTagOpen] = useState(false);
  const [commentTimestamp, setCommentTimestamp] = useState("");
  const [commentEpisode, setCommentEpisode] = useState("");
  const [watchAlongActive, setWatchAlongActive] = useState(false);
  const [scrubberSeconds, setScrubberSeconds] = useState(0);
  const [scrubberEpisode, setScrubberEpisode] = useState("S01E01");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replySpoiler, setReplySpoiler] = useState(false);
  const [revealedComments, setRevealedComments] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (post.kind === "POLL") {
      setVotedOption(readPollVote(post.id));
    }
  }, [post.id, post.kind]);

  const isAuthor = Boolean(viewerUserId && viewerUserId === post.authorId);
  const kindMeta = POST_KIND_META[post.kind] ?? POST_KIND_META.RECOMMENDATION;
  const shouldMask = (post.containsSpoilers || (safeMode && post.containsSpoilers)) && !revealedSpoiler;
  const authorName = post.author?.displayName ?? "CineBridge Member";
  const authorUsername = post.author?.username ?? "member";
  const initials = getInitials(authorName, authorUsername);
  const poster = optimizePosterUrl(post.title?.posterUrl, "w185");

  // Group comments into top-level and nested replies by parentCommentId
  const { topLevel, repliesByParent, hasTimestampedComments, hasEpisodeComments } = useMemo(() => {
    const top: CommentDto[] = [];
    const byParent = new Map<string, CommentDto[]>();
    let hasTs = false;
    let hasEp = false;
    for (const c of comments) {
      const parsed = parseWatchAlongBody(c.body);
      if (parsed.timestampSeconds !== null) hasTs = true;
      if (parsed.episodeCode) hasEp = true;
      if (c.parentCommentId) {
        const list = byParent.get(c.parentCommentId) ?? [];
        list.push(c);
        byParent.set(c.parentCommentId, list);
      } else {
        top.push(c);
      }
    }
    return {
      topLevel: top,
      repliesByParent: byParent,
      hasTimestampedComments: hasTs,
      hasEpisodeComments: hasEp,
    };
  }, [comments]);

  const showWatchAlongBar = watchAlongActive || hasTimestampedComments || hasEpisodeComments;

  const toggleComments = async () => {
    if (commentsOpen) {
      setCommentsOpen(false);
      return;
    }
    setCommentsOpen(true);
    setLoadingComments(true);
    try {
      const res = await apiRequest<{ items: CommentDto[] }>(`/v1/social/posts/${post.id}/comments`);
      setComments(res.items);
    } catch {
      onToast("Could not load comments");
    } finally {
      setLoadingComments(false);
    }
  };

  const submitComment = async (parentId: string | null) => {
    const rawText = (parentId ? replyBody : commentBody).trim();
    const isSpoiler = parentId ? replySpoiler : commentSpoiler;
    if (!rawText) return;

    const encodedBody = parentId
      ? rawText
      : formatWatchAlongBody(rawText, {
          episodeCode: commentEpisode,
          timestamp: commentTimestamp,
        });

    setSubmittingComment(true);
    try {
      const created = await apiRequest<CommentDto>(`/v1/social/posts/${post.id}/comments`, {
        method: "POST",
        body: JSON.stringify({
          body: encodedBody,
          parentCommentId: parentId,
          containsSpoilers: isSpoiler,
        }),
      });
      setComments((prev) => [...prev, created]);
      if (parentId) {
        setReplyBody("");
        setReplySpoiler(false);
        setReplyingToId(null);
      } else {
        setCommentBody("");
        setCommentSpoiler(false);
        setCommentTimestamp("");
        setCommentEpisode("");
      }
      onCommentAdded(post.id);
    } catch (err) {
      onToast(err instanceof ApiClientError ? err.message : "Could not post reply");
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleVote = (idx: number) => {
    setVotedOption(idx);
    savePollVote(post.id, idx);
    onToast("Vote recorded!");
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/feed#post-${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onToast("Post link copied!");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onToast("Could not copy link");
    }
  };

  return (
    <article
      id={`post-${post.id}`}
      className="cb-card rounded-3xl border border-white/10 bg-[#0d111b] p-4 transition hover:border-white/20 sm:p-5"
    >
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={`/u/${authorUsername}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-xs font-extrabold text-slate-950 transition hover:scale-105"
          >
            {initials}
          </Link>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/u/${authorUsername}`}
                className="truncate text-sm font-bold text-white hover:text-amber-300"
              >
                {authorName}
              </Link>
              <Link
                href={`/u/${authorUsername}`}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                @{authorUsername}
              </Link>
              <span className="text-slate-600">·</span>
              <time
                dateTime={post.createdAt}
                className="text-xs text-slate-500"
                title={new Date(post.createdAt).toLocaleString()}
              >
                {formatRelativeTime(post.createdAt)}
              </time>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${kindMeta.badgeClass}`}
              >
                {kindMeta.label}
              </span>
              {post.containsSpoilers && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                  Spoilers
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Header: Follow + Menu */}
        <div className="relative flex shrink-0 items-center gap-1.5">
          {viewerUserId && !isAuthor && (
            <button
              type="button"
              onClick={() => void onToggleFollow(post.authorId)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                isFollowingAuthor
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-white/15 bg-[#141926] text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
              }`}
            >
              {isFollowingAuthor ? (
                <>
                  <UserCheck className="h-3 w-3" aria-hidden="true" />
                  Following
                </>
              ) : (
                <>
                  <UserPlus className="h-3 w-3" aria-hidden="true" />
                  Follow
                </>
              )}
            </button>
          )}

          {viewerUserId && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((v) => !v);
                  setConfirmDelete(false);
                }}
                aria-label="Post options"
                className="rounded-xl border border-white/10 bg-[#141926] p-1.5 text-slate-400 hover:border-white/25 hover:text-white"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full z-20 mt-1.5 w-48 overflow-hidden rounded-2xl border border-white/15 bg-[#0e121c] p-1.5 shadow-2xl">
                  {isAuthor ? (
                    confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void onDeletePost(post.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl bg-rose-500/20 px-3 py-2 text-left text-xs font-bold text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Confirm Delete Post
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Post
                      </button>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void onMuteAuthor(post.authorId, authorUsername);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-white/5"
                      >
                        <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        Mute @{authorUsername}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenReport("POST", post.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                      >
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        Report Post
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Post Body / Spoiler Shield */}
      {shouldMask ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-950/20 p-4">
          <div className="flex items-center gap-2 text-xs text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>Hidden behind spoiler shield — contains plot details.</span>
          </div>
          <button
            type="button"
            onClick={() => setRevealedSpoiler(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Reveal Spoiler
          </button>
        </div>
      ) : (
        <p className="mt-3.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
          {post.body}
        </p>
      )}

      {/* Interactive Poll Widget */}
      {post.kind === "POLL" && Array.isArray(post.pollOptions) && post.pollOptions.length >= 2 && (
        <div className="mt-3.5 space-y-2 rounded-2xl border border-violet-400/25 bg-[#080b12] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-violet-200">
            <span className="inline-flex items-center gap-1.5">
              <BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
              Community Poll
            </span>
            <span className="text-slate-400">
              {votedOption !== null ? "Vote counted" : "Tap an option to vote"}
            </span>
          </div>

          <div className="space-y-1.5">
            {post.pollOptions.map((opt, idx) => {
              const isSelected = votedOption === idx;
              const pct = votedOption !== null ? (isSelected ? 100 : 0) : 0;
              return (
                <button
                  key={`${post.id}-opt-${idx}`}
                  type="button"
                  onClick={() => handleVote(idx)}
                  className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                    isSelected
                      ? "border-violet-400 bg-violet-500/20 text-white"
                      : "border-white/10 bg-[#111623] text-slate-200 hover:border-violet-400/50"
                  }`}
                >
                  {votedOption !== null && (
                    <div
                      style={{ width: `${pct}%` }}
                      className="pointer-events-none absolute inset-y-0 left-0 bg-violet-500/20 transition-all"
                    />
                  )}
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      {isSelected && <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />}
                      {opt}
                    </span>
                    {votedOption !== null && (
                      <span className="font-mono text-[11px] font-bold text-violet-200">
                        {isSelected ? "Your pick" : ""}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Embedded Film Card + Quick Watchlist CTA */}
      {post.title && (
        <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3">
          <Link href={`/titles/${post.title.id}`} className="flex min-w-0 flex-1 items-center gap-3">
            <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
              {poster ? (
                <img
                  src={poster}
                  alt={post.title.canonicalTitle}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-600">
                  <Film className="h-4 w-4" aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white hover:text-amber-300">
                {post.title.canonicalTitle}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                {post.title.releaseYear ?? "Film"} · View details &amp; streaming →
              </p>
            </div>
          </Link>

          {viewerUserId && (
            <button
              type="button"
              disabled={inWatchlist}
              onClick={() => void onAddToWatchlist(post.title!.id, post.title!.canonicalTitle)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                inWatchlist
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              }`}
            >
              {inWatchlist ? (
                <>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Watchlist
                </>
              ) : (
                <>
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Watchlist
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Embedded Shared Collection or Cinema Visit Card */}
      {post.collectionId && (
        <Link
          href={`/collections/${post.collectionId}`}
          className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-teal-400/25 bg-teal-500/10 px-4 py-3 text-xs font-bold text-teal-200 transition hover:bg-teal-500/15"
        >
          <span className="inline-flex items-center gap-2">
            <FolderHeart className="h-4 w-4" aria-hidden="true" />
            Open Shared Collection Shelf
          </span>
          <span>View →</span>
        </Link>
      )}

      {post.visitId && (
        <Link
          href={`/diary/${post.visitId}`}
          className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-200 transition hover:bg-rose-500/15"
        >
          <span className="inline-flex items-center gap-2">
            <Ticket className="h-4 w-4" aria-hidden="true" />
            Open Sanitized Cinema Visit Ticket Card
          </span>
          <span>View →</span>
        </Link>
      )}

      {/* Optimistic Action Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs">
        <button
          type="button"
          onClick={() => void onToggleLike(post)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold transition ${
            post.viewerLiked
              ? "border-rose-400/45 bg-rose-500/15 text-rose-300"
              : "border-white/10 bg-[#141926] text-slate-300 hover:border-rose-400/35 hover:text-rose-200"
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${post.viewerLiked ? "fill-current" : ""}`} aria-hidden="true" />
          {post.likesCount}
        </button>

        <button
          type="button"
          onClick={() => void toggleComments()}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold transition ${
            commentsOpen
              ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
              : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {post.commentsCount} {post.commentsCount === 1 ? "Reply" : "Replies"}
        </button>

        <button
          type="button"
          onClick={() => void onToggleBookmark(post)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold transition ${
            post.viewerBookmarked
              ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
              : "border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/35 hover:text-amber-200"
          }`}
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${post.viewerBookmarked ? "fill-current" : ""}`}
            aria-hidden="true"
          />
          {post.viewerBookmarked ? "Saved" : "Save"}
        </button>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="ml-auto inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 transition hover:border-white/25 hover:text-white"
        >
          {copiedLink ? (
            <>
              <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Link2 className="h-3 w-3" aria-hidden="true" />
              Share
            </>
          )}
        </button>
      </div>

      {/* Threaded Spoiler-Protected Comments Section + Watch-Along Mode */}
      {commentsOpen && (
        <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
          {/* Watch-Along Scrubber Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setWatchAlongActive((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                showWatchAlongBar
                  ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                  : "border-white/10 bg-[#080b12] text-slate-400 hover:border-teal-400/35 hover:text-teal-200"
              }`}
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              Watch-Along Spoiler Scrubber {showWatchAlongBar ? "ON" : ""}
            </button>
            {showWatchAlongBar && (
              <span className="font-mono text-[11px] font-bold text-teal-300">
                {hasEpisodeComments ? `${scrubberEpisode} · ` : ""}
                {formatSecondsToTimestamp(scrubberSeconds)}
              </span>
            )}
          </div>

          {showWatchAlongBar && (
            <div className="space-y-2 rounded-2xl border border-teal-400/25 bg-teal-950/20 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-teal-200">
                  Your Playback Position:
                </label>
                {hasEpisodeComments && (
                  <input
                    type="text"
                    value={scrubberEpisode}
                    onChange={(e) => setScrubberEpisode(e.target.value.toUpperCase())}
                    placeholder="S01E01"
                    className="w-20 rounded-lg border border-teal-400/30 bg-[#080b12] px-2 py-0.5 font-mono text-[11px] font-bold text-teal-200"
                  />
                )}
                <span className="ml-auto text-[10px] text-slate-400">
                  Reactions ahead of this timestamp stay blurred
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10800}
                step={30}
                value={scrubberSeconds}
                onChange={(e) => setScrubberSeconds(Number(e.target.value))}
                aria-label="Watch-along playback timestamp scrubber"
                className="w-full accent-teal-400"
              />
              <div className="flex justify-between font-mono text-[10px] text-slate-500">
                <span>00:00:00</span>
                <span>01:00:00</span>
                <span>02:00:00</span>
                <span>03:00:00</span>
              </div>
            </div>
          )}

          {loadingComments ? (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
              Loading discussion…
            </div>
          ) : topLevel.length === 0 ? (
            <p className="text-xs text-slate-500">No replies yet — start the conversation!</p>
          ) : (
            <div className="space-y-2.5">
              {topLevel.map((c) => {
                const marker = parseWatchAlongBody(c.body);
                const lockedByTime =
                  !revealedComments[c.id] &&
                  isMarkerLockedByScrubber(
                    marker,
                    scrubberSeconds,
                    hasEpisodeComments ? scrubberEpisode : null,
                  );
                const cMasked = (c.containsSpoilers || lockedByTime) && !revealedComments[c.id];
                const nested = repliesByParent.get(c.id) ?? [];
                const cUsername = c.author?.username ?? "member";

                return (
                  <div key={c.id} className="space-y-2">
                    <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/u/${cUsername}`}
                            className="font-bold text-white hover:text-amber-300"
                          >
                            {c.author?.displayName ?? `@${cUsername}`}
                          </Link>
                          <span className="text-slate-500">@{cUsername}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-[11px] text-slate-500">
                            {formatRelativeTime(c.createdAt)}
                          </span>
                          {marker.episodeCode && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-200">
                              <Tv className="h-2.5 w-2.5" aria-hidden="true" />
                              {marker.episodeCode}
                            </span>
                          )}
                          {marker.timestampLabel && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                              <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                              {marker.timestampLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {viewerUserId && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingToId((cur) => (cur === c.id ? null : c.id));
                                setReplyBody("");
                              }}
                              className="text-[11px] font-semibold text-amber-300 hover:underline"
                            >
                              Reply
                            </button>
                          )}
                          {viewerUserId && (
                            <button
                              type="button"
                              onClick={() => onOpenReport("COMMENT", c.id)}
                              aria-label="Report comment"
                              className="text-slate-500 hover:text-rose-300"
                            >
                              <Flag className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      {cMasked ? (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-400/30 bg-teal-500/10 px-3 py-2 text-[11px] text-teal-100">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <Lock className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                            {lockedByTime
                              ? `Locked until ${[marker.episodeCode, marker.timestampLabel].filter(Boolean).join(" · ")} — scrub past to unlock`
                              : "Spoiler hidden"}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedComments((prev) => ({ ...prev, [c.id]: true }))
                            }
                            className="font-extrabold text-amber-300 underline"
                          >
                            Reveal anyway
                          </button>
                        </div>
                      ) : (
                        <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-300">
                          {marker.cleanBody}
                        </p>
                      )}
                    </div>

                    {/* Nested Replies */}
                    {nested.length > 0 && (
                      <div className="ml-5 space-y-1.5 border-l-2 border-white/10 pl-3">
                        {nested.map((r) => {
                          const rMasked = r.containsSpoilers && !revealedComments[r.id];
                          const rUsername = r.author?.username ?? "member";
                          return (
                            <div
                              key={r.id}
                              className="rounded-xl border border-white/10 bg-[#080b12]/80 p-2.5 text-xs"
                            >
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <CornerDownRight
                                  className="h-3 w-3 text-slate-500"
                                  aria-hidden="true"
                                />
                                <Link
                                  href={`/u/${rUsername}`}
                                  className="font-bold text-slate-200 hover:text-amber-300"
                                >
                                  @{rUsername}
                                </Link>
                                <span className="text-slate-500">
                                  · {formatRelativeTime(r.createdAt)}
                                </span>
                              </div>
                              {rMasked ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedComments((prev) => ({ ...prev, [r.id]: true }))
                                  }
                                  className="mt-1 text-[11px] font-semibold text-amber-300 underline"
                                >
                                  Spoiler hidden — tap to reveal
                                </button>
                              ) : (
                                <p className="mt-1 whitespace-pre-wrap text-slate-300">{r.body}</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Reply Box */}
                    {replyingToId === c.id && viewerUserId && (
                      <div className="ml-5 space-y-1.5 rounded-xl border border-amber-400/25 bg-[#080b12] p-2.5">
                        <div className="flex gap-2">
                          <input
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void submitComment(c.id);
                              }
                            }}
                            placeholder={`Reply to @${cUsername}…`}
                            className="flex-1 rounded-lg border border-white/10 bg-[#111623] px-2.5 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={submittingComment || !replyBody.trim()}
                            onClick={() => void submitComment(c.id)}
                            className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                          >
                            Reply
                          </button>
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                          <input
                            type="checkbox"
                            checked={replySpoiler}
                            onChange={(e) => setReplySpoiler(e.target.checked)}
                            className="accent-amber-400"
                          />
                          Contains spoilers
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Top-Level Comment Composer */}
          {viewerUserId ? (
            <div className="space-y-1.5 pt-1">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void submitComment(null);
                    }
                  }}
                  placeholder="Write a comment…"
                  className="flex-1 rounded-xl border border-white/10 bg-[#080b12] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={submittingComment || !commentBody.trim()}
                  onClick={() => void submitComment(null)}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Reply
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={commentSpoiler}
                    onChange={(e) => setCommentSpoiler(e.target.checked)}
                    className="accent-amber-400"
                  />
                  Shield comment as spoiler
                </label>

                <button
                  type="button"
                  onClick={() => setCommentTagOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold transition ${
                    commentTagOpen || commentTimestamp || commentEpisode
                      ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                      : "border-white/10 text-slate-400 hover:border-teal-400/35 hover:text-teal-200"
                  }`}
                >
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Tag Timestamp / Episode
                </button>
              </div>

              {commentTagOpen && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-teal-400/25 bg-teal-950/20 p-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-teal-200">
                      Timestamp (HH:MM:SS)
                    </label>
                    <input
                      type="text"
                      value={commentTimestamp}
                      onChange={(e) => setCommentTimestamp(e.target.value)}
                      placeholder="00:48:12"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#080b12] px-2.5 py-1 font-mono text-xs text-white placeholder:text-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-violet-200">
                      Episode (Optional)
                    </label>
                    <input
                      type="text"
                      value={commentEpisode}
                      onChange={(e) => setCommentEpisode(e.target.value.toUpperCase())}
                      placeholder="S02E04"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#080b12] px-2.5 py-1 font-mono text-xs text-white placeholder:text-slate-600"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              <Link href="/login" className="font-semibold text-amber-300 hover:underline">
                Sign in
              </Link>{" "}
              to join the discussion.
            </p>
          )}
        </div>
      )}
    </article>
  );
}
