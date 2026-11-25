"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Eye,
  Flag,
  Heart,
  MessageCircle,
  Send,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";

interface FeedPostDto {
  id: string;
  authorId: string;
  kind: "REVIEW" | "RECOMMENDATION" | "COLLECTION" | "VISIT_CARD" | "POLL" | "QUESTION";
  titleId: string | null;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
  title?: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
  } | null;
  likesCount: number;
  commentsCount: number;
  viewerLiked: boolean;
  viewerBookmarked: boolean;
}

interface CommentDto {
  id: string;
  postId: string;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  author?: {
    username: string;
    displayName: string;
  };
}

export default function CommunityFeedPage() {
  const { account } = useAuth();
  const [scope, setScope] = useState<"discovery" | "following">("discovery");
  const [posts, setPosts] = useState<FeedPostDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Composer state
  const [postKind, setPostKind] = useState<"RECOMMENDATION" | "REVIEW" | "QUESTION">(
    "RECOMMENDATION",
  );
  const [postBody, setPostBody] = useState("");
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Revealed spoilers & expanded comments
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [openComments, setOpenComments] = useState<Record<string, CommentDto[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const loadFeed = useCallback(
    async (initial = false) => {
      if (initial) setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{ items: FeedPostDto[] }>(
          `/v1/social/feed?scope=${scope}&limit=30`,
        );
        setPosts(res.items);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : "Failed to load community feed");
      } finally {
        if (initial) setLoading(false);
      }
    },
    [scope],
  );

  useEffect(() => {
    void loadFeed(true);
  }, [loadFeed]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postBody.trim()) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest("/v1/social/posts", {
        method: "POST",
        body: JSON.stringify({
          kind: postKind,
          body: postBody.trim(),
          containsSpoilers,
        }),
      });
      setPostBody("");
      setContainsSpoilers(false);
      setNotice("Post published to the community feed.");
      await loadFeed(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create post");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleReaction = async (post: FeedPostDto, kind: "LIKE" | "BOOKMARK") => {
    if (!account) {
      setError("Sign in to react to posts.");
      return;
    }
    const active = kind === "LIKE" ? post.viewerLiked : post.viewerBookmarked;
    try {
      await apiRequest("/v1/social/reactions", {
        method: active ? "DELETE" : "POST",
        body: JSON.stringify({ targetType: "POST", targetId: post.id, kind }),
      });
      await loadFeed(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Reaction failed");
    }
  };

  const toggleComments = async (postId: string) => {
    if (openComments[postId]) {
      setOpenComments((prev) => {
        const next = { ...prev };
        delete next[postId];
        return next;
      });
      return;
    }
    try {
      const res = await apiRequest<{ items: CommentDto[] }>(`/v1/social/posts/${postId}/comments`);
      setOpenComments((prev) => ({ ...prev, [postId]: res.items }));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load comments");
    }
  };

  const handleAddComment = async (postId: string) => {
    const body = (commentDrafts[postId] ?? "").trim();
    if (!body) return;
    try {
      const created = await apiRequest<CommentDto>(`/v1/social/posts/${postId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body, containsSpoilers: false }),
      });
      setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
      setOpenComments((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] ?? []), created],
      }));
      await loadFeed(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to add comment");
    }
  };

  const handleReportPost = async (postId: string) => {
    if (!account) {
      setError("Sign in to report posts.");
      return;
    }
    try {
      await apiRequest("/v1/social/reports", {
        method: "POST",
        body: JSON.stringify({
          targetType: "POST",
          targetId: postId,
          reason: "UNMARKED_SPOILER",
          details: "Reported from community feed",
        }),
      });
      setNotice("Report submitted to the Trust & Safety moderation queue.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not submit report");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Community Feed</h1>
          <p className="mt-1 text-sm text-slate-400">
            Spoiler-safe film discussions, recommendations, and public visit cards.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => setScope("discovery")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scope === "discovery"
                ? "bg-amber-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Discovery
          </button>
          <button
            type="button"
            onClick={() => setScope("following")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scope === "following"
                ? "bg-amber-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Following
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {account ? (
        <form
          onSubmit={(e) => void handleCreatePost(e)}
          className="space-y-3 rounded-2xl border border-slate-800 bg-[#111521] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">
              Posting as @{account.profile.username}
            </span>
            <select
              aria-label="Post type"
              value={postKind}
              onChange={(e) =>
                setPostKind(e.target.value as "RECOMMENDATION" | "REVIEW" | "QUESTION")
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
            >
              <option value="RECOMMENDATION">Recommendation</option>
              <option value="REVIEW">Short Review</option>
              <option value="QUESTION">Film Question</option>
            </select>
          </div>

          <textarea
            value={postBody}
            onChange={(e) => setPostBody(e.target.value)}
            rows={3}
            placeholder="Share what you watched, a hidden gem, or a screening takeaway..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm text-white placeholder:text-slate-500"
            required
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={containsSpoilers}
                onChange={(e) => setContainsSpoilers(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Mark as containing spoilers
            </label>
            <button
              type="submit"
              disabled={submitting || !postBody.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? "Posting..." : "Publish"}
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-4 text-sm text-slate-300">
          <Link href="/login" className="font-semibold text-amber-400 hover:underline">
            Sign in
          </Link>{" "}
          to share recommendations, comment, or follow other moviegoers.
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-[#111521]"
            />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-8 text-center">
          <h2 className="text-base font-semibold text-white">
            {scope === "following" ? "Your following feed is quiet" : "No community posts yet"}
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {scope === "following"
              ? "Follow other film lovers or switch to Discovery to browse community discussions."
              : "Be the first to share a recommendation or cinema takeaway."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isMasked = post.containsSpoilers && !revealedSpoilers[post.id];
            const comments = openComments[post.id];
            return (
              <article
                key={post.id}
                className="rounded-2xl border border-slate-800 bg-[#111521] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">
                      {post.author?.displayName ?? "CineBridge Member"}
                    </span>
                    <span className="text-xs text-slate-400">
                      @{post.author?.username ?? "member"}
                    </span>
                    <Badge variant="slate">{post.kind.replace("_", " ")}</Badge>
                    {post.containsSpoilers && <Badge variant="gold">Spoilers</Badge>}
                  </div>
                  <time className="text-xs text-slate-500">
                    {new Date(post.createdAt).toLocaleDateString()}
                  </time>
                </div>

                {post.title && (
                  <Link
                    href={`/titles/${post.title.id}`}
                    className="mt-2 inline-block text-xs font-medium text-amber-400 hover:underline"
                  >
                    {post.title.canonicalTitle}
                    {post.title.releaseYear ? ` (${post.title.releaseYear})` : ""}
                  </Link>
                )}

                {isMasked ? (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
                    <span className="text-xs text-amber-200">
                      Hidden because this post contains plot spoilers.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedSpoilers((prev) => ({ ...prev, [post.id]: true }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/10"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Reveal spoiler
                    </button>
                  </div>
                ) : (
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                    {post.body}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                  <button
                    type="button"
                    onClick={() => void toggleReaction(post, "LIKE")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 transition ${
                      post.viewerLiked
                        ? "bg-rose-500/15 text-rose-300"
                        : "hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                    {post.likesCount}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleComments(post.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-slate-800 hover:text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {post.commentsCount}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleReaction(post, "BOOKMARK")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 transition ${
                      post.viewerBookmarked
                        ? "bg-amber-500/15 text-amber-300"
                        : "hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    {post.viewerBookmarked ? "Saved" : "Save"}
                  </button>

                  {account && account.user.id !== post.authorId && (
                    <button
                      type="button"
                      onClick={() => void handleReportPost(post.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-800 hover:text-rose-300"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      Report
                    </button>
                  )}
                </div>

                {comments && (
                  <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
                    {comments.length === 0 ? (
                      <p className="text-xs text-slate-500">No comments yet.</p>
                    ) : (
                      comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-2.5 text-xs"
                        >
                          <span className="font-semibold text-slate-200">
                            @{c.author?.username ?? "member"}
                          </span>{" "}
                          <span className="text-slate-300">{c.body}</span>
                        </div>
                      ))
                    )}
                    {account && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={commentDrafts[post.id] ?? ""}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                          }
                          placeholder="Write a comment..."
                          className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddComment(post.id)}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
