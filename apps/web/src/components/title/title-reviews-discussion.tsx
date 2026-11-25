"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CornerDownRight,
  Edit3,
  Eye,
  EyeOff,
  Heart,
  MessageSquare,
  Send,
  Sparkles,
  Star,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { StarRatingPicker } from "@/components/ui";
import { apiRequest } from "@/lib/api-client";

export interface TitleReviewDto {
  id: string;
  userId: string;
  titleId: string;
  body: string;
  containsSpoilers: boolean;
  screeningContext: string | null;
  helpfulCount: number;
  createdAt: string;
  updatedAt: string;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
  authorRating?: number | null;
}

export interface PlatformAggregateDto {
  titleId: string;
  sourceLabel: string;
  ratingCount: number;
  minimumCountThreshold: number;
  meetsMinimumThreshold: boolean;
  averageScore: number | null;
}

interface DiscussionPostDto {
  id: string;
  authorId: string;
  kind: string;
  titleId: string | null;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  likesCount?: number;
  commentsCount?: number;
  viewerLiked?: boolean;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
}

interface PostCommentDto {
  id: string;
  postId: string;
  authorId: string;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
}

const SCREENING_CONTEXTS = [
  "Home Streaming",
  "Cinema / IMAX",
  "Rewatch",
  "Festival / Premiere",
  "TV Broadcast",
];

function initials(name?: string, username?: string): string {
  const s = (name ?? username ?? "?").trim();
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

function relativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 14) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

interface TitleReviewsDiscussionProps {
  titleId: string;
  titleName: string;
  currentUserId: string | null;
  userRating: number | null;
  onRate: (score: number) => Promise<void>;
  onAggregateLoaded?: (agg: PlatformAggregateDto) => void;
  onMyReviewStateChange?: (hasReview: boolean) => void;
  onNotify: (kind: "ok" | "err", text: string) => void;
  composerRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function TitleReviewsDiscussion({
  titleId,
  titleName,
  currentUserId,
  userRating,
  onRate,
  onAggregateLoaded,
  onMyReviewStateChange,
  onNotify,
  composerRef,
}: TitleReviewsDiscussionProps) {
  const [activeTab, setActiveTab] = useState<"reviews" | "comments">("reviews");

  // Reviews state
  const [reviews, setReviews] = useState<TitleReviewDto[]>([]);
  const [aggregate, setAggregate] = useState<PlatformAggregateDto | null>(null);
  const [reviewSort, setReviewSort] = useState<"newest" | "helpful">("newest");
  const [loadingReviews, setLoadingReviews] = useState(true);

  // My review form state
  const [myReview, setMyReview] = useState<TitleReviewDto | null>(null);
  const [editingReview, setEditingReview] = useState(false);
  const [reviewBody, setReviewBody] = useState("");
  const [reviewSpoilers, setReviewSpoilers] = useState(false);
  const [reviewContext, setReviewContext] = useState<string>("Home Streaming");
  const [savingReview, setSavingReview] = useState(false);
  const [deletingReview, setDeletingReview] = useState(false);

  // Spoiler reveals & helpful tracking
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [helpfulClickedIds, setHelpfulClickedIds] = useState<Set<string>>(new Set());

  // Discussion / Comments state
  const [posts, setPosts] = useState<DiscussionPostDto[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [commentBody, setCommentBody] = useState("");
  const [commentSpoilers, setCommentSpoilers] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  // Nested replies per post
  const [expandedPostIds, setExpandedPostIds] = useState<Set<string>>(new Set());
  const [repliesByPost, setRepliesByPost] = useState<Record<string, PostCommentDto[]>>({});
  const [replyDraftByPost, setReplyDraftByPost] = useState<Record<string, string>>({});
  const [sendingReplyFor, setSendingReplyFor] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoadingReviews(true);
    try {
      const data = await apiRequest<{
        items: TitleReviewDto[];
        platformAggregate: PlatformAggregateDto;
      }>(`/v1/social/titles/${titleId}/reviews?sort=${reviewSort}&limit=30`);

      setReviews(data.items ?? []);
      setAggregate(data.platformAggregate);
      onAggregateLoaded?.(data.platformAggregate);

      const mine = currentUserId
        ? (data.items ?? []).find((r) => r.userId === currentUserId) ?? null
        : null;
      setMyReview(mine);
      onMyReviewStateChange?.(Boolean(mine));

      if (mine) {
        setReviewBody(mine.body);
        setReviewSpoilers(mine.containsSpoilers);
        setReviewContext(mine.screeningContext ?? "Home Streaming");
      }
    } catch {
      // Leave graceful empty state
    } finally {
      setLoadingReviews(false);
    }
  }, [titleId, reviewSort, currentUserId, onAggregateLoaded, onMyReviewStateChange]);

  const loadDiscussions = useCallback(async () => {
    setLoadingPosts(true);
    try {
      const data = await apiRequest<{ items: DiscussionPostDto[] }>(
        `/v1/social/feed?scope=discovery&titleId=${titleId}&limit=30`,
      );
      setPosts(data.items ?? []);
    } catch {
      setPosts([]);
    } finally {
      setLoadingPosts(false);
    }
  }, [titleId]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    void loadDiscussions();
  }, [loadDiscussions]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    if (reviewBody.trim().length < 5) {
      onNotify("err", "Please write at least 5 characters for your review.");
      return;
    }
    setSavingReview(true);
    try {
      await apiRequest(`/v1/social/titles/${titleId}/reviews`, {
        method: "PUT",
        body: JSON.stringify({
          body: reviewBody.trim(),
          containsSpoilers: reviewSpoilers,
          screeningContext: reviewContext || null,
        }),
      });
      setEditingReview(false);
      onNotify("ok", myReview ? "Your review was updated!" : "Your review is live!");
      await loadReviews();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Failed to save review");
    } finally {
      setSavingReview(false);
    }
  };

  const handleDeleteReview = async () => {
    if (!currentUserId || !myReview) return;
    setDeletingReview(true);
    try {
      await apiRequest(`/v1/social/titles/${titleId}/reviews`, { method: "DELETE" });
      setMyReview(null);
      setReviewBody("");
      setReviewSpoilers(false);
      setEditingReview(false);
      onMyReviewStateChange?.(false);
      onNotify("ok", "Your review was deleted.");
      await loadReviews();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Failed to delete review");
    } finally {
      setDeletingReview(false);
    }
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (!currentUserId) return;
    const already = helpfulClickedIds.has(reviewId);
    try {
      await apiRequest("/v1/social/reactions", {
        method: already ? "DELETE" : "POST",
        body: JSON.stringify({
          targetType: "REVIEW",
          targetId: reviewId,
          kind: "HELPFUL",
        }),
      });
      setHelpfulClickedIds((prev) => {
        const next = new Set(prev);
        if (already) next.delete(reviewId);
        else next.add(reviewId);
        return next;
      });
      await loadReviews();
    } catch {
      onNotify("err", "Could not update reaction");
    }
  };

  const handleCreateDiscussionComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      await apiRequest("/v1/social/posts", {
        method: "POST",
        body: JSON.stringify({
          kind: "QUESTION",
          titleId,
          body: commentBody.trim(),
          containsSpoilers: commentSpoilers,
        }),
      });
      setCommentBody("");
      setCommentSpoilers(false);
      onNotify("ok", "Comment posted!");
      await loadDiscussions();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Failed to post comment");
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await apiRequest(`/v1/social/posts/${postId}`, { method: "DELETE" });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      onNotify("ok", "Comment removed.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not delete comment");
    }
  };

  const handleTogglePostLike = async (post: DiscussionPostDto) => {
    if (!currentUserId) return;
    try {
      await apiRequest("/v1/social/reactions", {
        method: post.viewerLiked ? "DELETE" : "POST",
        body: JSON.stringify({
          targetType: "POST",
          targetId: post.id,
          kind: "LIKE",
        }),
      });
      await loadDiscussions();
    } catch {
      onNotify("err", "Could not update like");
    }
  };

  const handleToggleReplies = async (postId: string) => {
    const isOpen = expandedPostIds.has(postId);
    setExpandedPostIds((prev) => {
      const next = new Set(prev);
      if (isOpen) next.delete(postId);
      else next.add(postId);
      return next;
    });
    if (!isOpen && !repliesByPost[postId]) {
      try {
        const res = await apiRequest<{ items: PostCommentDto[] }>(
          `/v1/social/posts/${postId}/comments?limit=30`,
        );
        setRepliesByPost((prev) => ({ ...prev, [postId]: res.items ?? [] }));
      } catch {
        setRepliesByPost((prev) => ({ ...prev, [postId]: [] }));
      }
    }
  };

  const handleSendReply = async (postId: string) => {
    const draft = (replyDraftByPost[postId] ?? "").trim();
    if (!currentUserId || !draft) return;
    setSendingReplyFor(postId);
    try {
      await apiRequest(`/v1/social/posts/${postId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: draft, containsSpoilers: false }),
      });
      setReplyDraftByPost((prev) => ({ ...prev, [postId]: "" }));
      const res = await apiRequest<{ items: PostCommentDto[] }>(
        `/v1/social/posts/${postId}/comments?limit=30`,
      );
      setRepliesByPost((prev) => ({ ...prev, [postId]: res.items ?? [] }));
      await loadDiscussions();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not send reply");
    } finally {
      setSendingReplyFor(null);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section
      id="reviews-and-discussion"
      aria-labelledby="community-reviews-heading"
      className="scroll-mt-24 space-y-6 rounded-3xl border border-white/[0.09] bg-[#0d1018] p-5 shadow-xl sm:p-7"
    >
      {/* Header + Tabs */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 id="community-reviews-heading" className="text-xl font-bold text-white">
              Reviews &amp; Community Discussion
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Share your take on <span className="text-slate-200">{titleName}</span>, mark spoilers
            safely, or discuss scenes with fellow cinephiles.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Reviews and comments"
          className="inline-flex shrink-0 items-center rounded-2xl border border-white/10 bg-[#07090f] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "reviews"}
            onClick={() => setActiveTab("reviews")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === "reviews"
                ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Star className="h-3.5 w-3.5" />
            Reviews ({reviews.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "comments"}
            onClick={() => setActiveTab("comments")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === "comments"
                ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Comments ({posts.length})
          </button>
        </div>
      </div>

      {/* TAB 1: REVIEWS */}
      {activeTab === "reviews" && (
        <div className="space-y-6">
          {/* Your Review Card OR Composer */}
          {currentUserId ? (
            myReview && !editingReview ? (
              <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/[0.1] via-[#121726] to-[#121726] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                      Your Review
                    </span>
                    {userRating !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-xs font-bold text-amber-200">
                        <Star className="h-3 w-3 fill-current" />
                        {userRating} / 5
                      </span>
                    )}
                    {myReview.screeningContext && (
                      <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] text-slate-300">
                        {myReview.screeningContext}
                      </span>
                    )}
                    {myReview.containsSpoilers && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-medium text-rose-200">
                        <AlertTriangle className="h-3 w-3" />
                        Spoilers marked
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingReview(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-amber-400/50 hover:text-amber-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit Review
                    </button>
                    <button
                      type="button"
                      disabled={deletingReview}
                      onClick={() => void handleDeleteReview()}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                  {myReview.body}
                </p>
                <p className="mt-2 text-[11px] text-slate-400">
                  Updated {relativeTime(myReview.updatedAt)}
                </p>
              </div>
            ) : (
              <form
                onSubmit={handleSubmitReview}
                className="space-y-4 rounded-2xl border border-white/[0.1] bg-[#121726]/90 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">
                    {myReview ? "Edit Your Review" : `Write a Review for ${titleName}`}
                  </h3>
                  {editingReview && (
                    <button
                      type="button"
                      onClick={() => setEditingReview(false)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {/* Synced Star Rating Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">
                      Your Score {userRating !== null ? `(${userRating} / 5★)` : "(optional)"}
                    </span>
                  </div>
                  <StarRatingPicker
                    value={userRating}
                    onChange={(score) => void onRate(score)}
                    label="Rate this title in your review"
                  />
                </div>

                {/* Screening Context Pills */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">How did you watch it?</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SCREENING_CONTEXTS.map((ctx) => {
                      const active = reviewContext === ctx;
                      return (
                        <button
                          key={ctx}
                          type="button"
                          onClick={() => setReviewContext(active ? "" : ctx)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            active
                              ? "border-amber-400 bg-amber-400/20 text-amber-200"
                              : "border-white/10 bg-[#0b0e17] text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {ctx}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="review-body-input" className="sr-only">
                    Write your review
                  </label>
                  <textarea
                    ref={composerRef}
                    id="review-body-input"
                    rows={4}
                    maxLength={8000}
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="What stood out — direction, performances, pacing, cinematography, or the cinema atmosphere?"
                    className="w-full rounded-xl border border-white/10 bg-[#07090f] px-3.5 py-3 text-sm text-white placeholder:text-slate-500"
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={reviewSpoilers}
                      onChange={(e) => setReviewSpoilers(e.target.checked)}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    Contains plot spoilers (auto-blurred for other readers)
                  </label>

                  <button
                    type="submit"
                    disabled={savingReview || reviewBody.trim().length < 5}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105 disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {savingReview
                      ? "Publishing..."
                      : myReview
                        ? "Update Review"
                        : "Publish Review"}
                  </button>
                </div>
              </form>
            )
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121726] p-4">
              <p className="text-sm text-slate-300">
                Sign in to rate <strong className="text-white">{titleName}</strong> and write your
                own review.
              </p>
              <Link
                href="/login"
                className="rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                Sign in to Review
              </Link>
            </div>
          )}

          {/* Aggregate + Sort Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              {aggregate && aggregate.ratingCount > 0 ? (
                <span>
                  Community score:{" "}
                  <strong className="text-amber-300">
                    {aggregate.averageScore !== null
                      ? `${aggregate.averageScore.toFixed(1)} / 5★`
                      : "Calculating"}
                  </strong>{" "}
                  ({aggregate.ratingCount} {aggregate.ratingCount === 1 ? "rating" : "ratings"})
                </span>
              ) : (
                <span>No community ratings yet — be the first!</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500">Sort:</span>
              <button
                type="button"
                onClick={() => setReviewSort("newest")}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  reviewSort === "newest"
                    ? "bg-amber-400/20 text-amber-200"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Newest
              </button>
              <button
                type="button"
                onClick={() => setReviewSort("helpful")}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  reviewSort === "helpful"
                    ? "bg-amber-400/20 text-amber-200"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Most Helpful
              </button>
            </div>
          </div>

          {/* Community Reviews List */}
          {loadingReviews ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-28 rounded-2xl cb-shimmer" />
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-10 text-center text-sm text-slate-400">
              No written reviews yet. Share your thoughts above!
            </div>
          ) : (
            <div className="space-y-3.5">
              {reviews.map((rev) => {
                const isMine = rev.userId === currentUserId;
                const isSpoilerHidden = rev.containsSpoilers && !isMine && !revealedIds.has(rev.id);
                const helpfulActive = helpfulClickedIds.has(rev.id);

                return (
                  <article
                    key={rev.id}
                    className={`rounded-2xl border p-4 sm:p-5 ${
                      isMine
                        ? "border-amber-400/30 bg-amber-500/[0.04]"
                        : "border-white/[0.08] bg-[#121726]/80"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-amber-300/80 to-orange-500/80 text-[11px] font-bold text-slate-950">
                          {initials(rev.author?.displayName, rev.author?.username)}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            {rev.author?.username ? (
                              <Link
                                href={`/u/${rev.author.username}`}
                                className="text-sm font-bold text-white hover:text-amber-300"
                              >
                                {rev.author.displayName}
                              </Link>
                            ) : (
                              <span className="text-sm font-bold text-white">CineBridge Member</span>
                            )}
                            {isMine && (
                              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                You
                              </span>
                            )}
                            {rev.authorRating !== null && rev.authorRating !== undefined && (
                              <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/30 bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                                <Star className="h-2.5 w-2.5 fill-current" />
                                {rev.authorRating}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {relativeTime(rev.createdAt)}
                            {rev.screeningContext ? ` · ${rev.screeningContext}` : ""}
                          </p>
                        </div>
                      </div>

                      {rev.containsSpoilers && (
                        <button
                          type="button"
                          onClick={() => toggleReveal(rev.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
                        >
                          {isSpoilerHidden ? (
                            <>
                              <Eye className="h-3 w-3" /> Reveal Spoiler
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3 w-3" /> Hide Spoiler
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="relative mt-3">
                      <p
                        className={`whitespace-pre-wrap text-sm leading-relaxed text-slate-200 transition ${
                          isSpoilerHidden ? "select-none blur-md opacity-40" : ""
                        }`}
                      >
                        {rev.body}
                      </p>
                      {isSpoilerHidden && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <button
                            type="button"
                            onClick={() => toggleReveal(rev.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-[#0d1018]/95 px-4 py-2 text-xs font-semibold text-amber-200 shadow-lg"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Spoiler warning — click to reveal review
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-3.5 flex items-center gap-3 border-t border-white/[0.06] pt-3">
                      <button
                        type="button"
                        disabled={!currentUserId}
                        onClick={() => void handleToggleHelpful(rev.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          helpfulActive
                            ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                            : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-amber-400/40 hover:text-amber-200 disabled:opacity-50"
                        }`}
                      >
                        <ThumbsUp className="h-3 w-3" />
                        Helpful ({rev.helpfulCount})
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COMMENTS & DISCUSSION */}
      {activeTab === "comments" && (
        <div className="space-y-5">
          {currentUserId ? (
            <form
              onSubmit={handleCreateDiscussionComment}
              className="space-y-3 rounded-2xl border border-white/[0.1] bg-[#121726]/90 p-4 sm:p-5"
            >
              <label htmlFor="title-comment-input" className="text-xs font-bold text-white">
                Add a Comment or Question about {titleName}
              </label>
              <textarea
                id="title-comment-input"
                rows={3}
                maxLength={4000}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Ask a question, share a favorite quote, or discuss the ending..."
                className="w-full rounded-xl border border-white/10 bg-[#07090f] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                required
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={commentSpoilers}
                    onChange={(e) => setCommentSpoilers(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  Mark as spoiler
                </label>
                <button
                  type="submit"
                  disabled={postingComment || !commentBody.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  {postingComment ? "Posting..." : "Post Comment"}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121726] p-4">
              <p className="text-sm text-slate-300">
                Sign in to join the discussion and reply to comments.
              </p>
              <Link
                href="/login"
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                Sign in
              </Link>
            </div>
          )}

          {loadingPosts ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-24 rounded-2xl cb-shimmer" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-10 text-center text-sm text-slate-400">
              No comments on {titleName} yet. Start the conversation above!
            </div>
          ) : (
            <div className="space-y-3.5">
              {posts.map((post) => {
                const isMine = post.authorId === currentUserId;
                const isHidden = post.containsSpoilers && !isMine && !revealedIds.has(post.id);
                const repliesOpen = expandedPostIds.has(post.id);
                const replies = repliesByPost[post.id] ?? [];

                return (
                  <article
                    key={post.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#121726]/80 p-4 sm:p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-amber-200">
                          {initials(post.author?.displayName, post.author?.username)}
                        </span>
                        <div>
                          {post.author?.username ? (
                            <Link
                              href={`/u/${post.author.username}`}
                              className="text-sm font-bold text-white hover:text-amber-300"
                            >
                              {post.author.displayName}
                            </Link>
                          ) : (
                            <span className="text-sm font-bold text-white">Member</span>
                          )}
                          <p className="text-[11px] text-slate-400">
                            {relativeTime(post.createdAt)}
                          </p>
                        </div>
                      </div>

                      {isMine && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          aria-label="Delete comment"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="relative mt-3">
                      <p
                        className={`whitespace-pre-wrap text-sm leading-relaxed text-slate-200 ${
                          isHidden ? "select-none blur-md opacity-40" : ""
                        }`}
                      >
                        {post.body}
                      </p>
                      {isHidden && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <button
                            type="button"
                            onClick={() => toggleReveal(post.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-[#0d1018]/95 px-3.5 py-1.5 text-xs font-semibold text-amber-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Reveal spoiler comment
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-3.5 flex items-center gap-3 border-t border-white/[0.06] pt-3">
                      <button
                        type="button"
                        disabled={!currentUserId}
                        onClick={() => void handleTogglePostLike(post)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          post.viewerLiked
                            ? "border-rose-400/45 bg-rose-500/15 text-rose-200"
                            : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-rose-400/40 hover:text-rose-200 disabled:opacity-50"
                        }`}
                      >
                        <Heart className={`h-3 w-3 ${post.viewerLiked ? "fill-current" : ""}`} />
                        {post.likesCount ?? 0}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleReplies(post.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200"
                      >
                        <CornerDownRight className="h-3 w-3" />
                        Replies ({post.commentsCount ?? 0})
                      </button>
                    </div>

                    {repliesOpen && (
                      <div className="mt-3 space-y-2.5 border-l-2 border-white/10 pl-4">
                        {replies.map((rep) => (
                          <div key={rep.id} className="rounded-xl bg-[#0a0d15] p-3 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white">
                                {rep.author?.displayName ?? "Member"}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {relativeTime(rep.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-300">{rep.body}</p>
                          </div>
                        ))}

                        {currentUserId && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSendReply(post.id);
                            }}
                            className="flex gap-2 pt-1"
                          >
                            <input
                              type="text"
                              value={replyDraftByPost[post.id] ?? ""}
                              onChange={(e) =>
                                setReplyDraftByPost((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              placeholder="Write a reply..."
                              className="flex-1 rounded-xl border border-white/10 bg-[#07090f] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                            />
                            <button
                              type="submit"
                              disabled={
                                sendingReplyFor === post.id ||
                                !(replyDraftByPost[post.id] ?? "").trim()
                              }
                              className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-40"
                            >
                              Reply
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
