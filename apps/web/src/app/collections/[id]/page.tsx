"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowDown, ArrowUp, Link2, Lock, Plus, Trash2, UserPlus } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { TitleSummaryDto } from "@/lib/types";

interface CollectionItemDto {
  id: string;
  targetType: "TITLE" | "CINEMA_VISIT";
  titleId: string | null;
  cinemaVisitId: string | null;
  position: number;
  note: string | null;
  title: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
  } | null;
}

interface CollectionDetailDto {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  type: string;
  visibility: string;
  hasShareLink: boolean;
  items: CollectionItemDto[];
  members: Array<{
    userId: string;
    username: string | null;
    role: string;
    status: string;
  }>;
  challengeProgress: {
    targetCount: number;
    currentCount: number;
    percentComplete: number;
    completed: boolean;
    metric: string;
  } | null;
}

export default function CollectionDetailPage() {
  const params = useParams<{ id: string }>();
  const collectionId = params.id;
  const { account } = useAuth();

  const [detail, setDetail] = useState<CollectionDetailDto | null>(null);
  const [catalogTitles, setCatalogTitles] = useState<TitleSummaryDto[]>([]);
  const [selectedTitleId, setSelectedTitleId] = useState("");
  const [itemNote, setItemNote] = useState("");
  const [inviteUsername, setInviteUsername] = useState("");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (initial = false) => {
      if (initial) setLoading(true);
      setError(null);
      try {
        const [col, cat] = await Promise.all([
          apiRequest<CollectionDetailDto>(`/v1/collections/${collectionId}`),
          apiRequest<{ items: TitleSummaryDto[] }>("/v1/catalog/titles?limit=25"),
        ]);
        setDetail(col);
        setCatalogTitles(cat.items);
        setSelectedTitleId((prev) => prev || (cat.items[0]?.id ?? ""));
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : "Collection not accessible");
      } finally {
        if (initial) setLoading(false);
      }
    },
    [collectionId],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  const isOwner = Boolean(account && detail && account.user.id === detail.ownerId);

  const handleAddTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTitleId) return;
    setError(null);
    try {
      await apiRequest(`/v1/collections/${collectionId}/items`, {
        method: "POST",
        body: JSON.stringify({
          targetType: "TITLE",
          titleId: selectedTitleId,
          note: itemNote.trim() || null,
        }),
      });
      setItemNote("");
      setFeedback("Item added");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not add item");
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    if (!detail) return;
    const next = [...detail.items];
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved!);
    await apiRequest(`/v1/collections/${collectionId}/items/reorder`, {
      method: "PUT",
      body: JSON.stringify({ itemIds: next.map((i) => i.id) }),
    });
    setFeedback("Order updated");
    await load();
  };

  const handleRemoveItem = async (itemId: string) => {
    await apiRequest(`/v1/collections/${collectionId}/items/${itemId}`, { method: "DELETE" });
    await load();
  };

  const handleVisibilityChange = async (visibility: string) => {
    await apiRequest(`/v1/collections/${collectionId}`, {
      method: "PATCH",
      body: JSON.stringify({ visibility }),
    });
    if (visibility === "PRIVATE") setShareUrl(null);
    setFeedback(`Visibility set to ${visibility}`);
    await load();
  };

  const handleGenerateShareLink = async () => {
    setError(null);
    try {
      const res = await apiRequest<{ shareToken: string }>(
        `/v1/collections/${collectionId}/share-link`,
        { method: "POST" },
      );
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setShareUrl(`${origin}/collections/shared/${res.shareToken}`);
      setFeedback("Share link created");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create share link");
    }
  };

  const handleRevokeShareLink = async () => {
    await apiRequest(`/v1/collections/${collectionId}/share-link`, { method: "DELETE" });
    setShareUrl(null);
    setFeedback("Share link revoked");
    await load();
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/v1/collections/${collectionId}/members`, {
        method: "POST",
        body: JSON.stringify({ username: inviteUsername.trim(), role: "VIEWER" }),
      });
      setInviteUsername("");
      setFeedback("Collaborator invited");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not invite collaborator");
    }
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />;
  }
  if (!detail) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-rose-200">
        {error ?? "Collection not found"}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-[#111521] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="gold">{detail.type.replace("_", " ")}</Badge>
              <Badge variant={detail.visibility === "PUBLIC" ? "emerald" : "slate"}>
                {detail.visibility}
              </Badge>
            </div>
            <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">{detail.name}</h1>
            {detail.description && (
              <p className="mt-1 text-sm text-slate-300">{detail.description}</p>
            )}
          </div>

          {isOwner && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="detail-visibility" className="sr-only">
                Collection visibility
              </label>
              <select
                id="detail-visibility"
                value={detail.visibility}
                onChange={(e) => void handleVisibilityChange(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="PRIVATE">Private</option>
                <option value="UNLISTED">Unlisted</option>
                <option value="FRIENDS">Friends</option>
                <option value="PUBLIC">Public</option>
              </select>

              {detail.visibility !== "PRIVATE" && (
                <button
                  type="button"
                  onClick={() => void handleGenerateShareLink()}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Share Link
                </button>
              )}

              {detail.hasShareLink && (
                <button
                  type="button"
                  onClick={() => void handleRevokeShareLink()}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-200"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Revoke Share Link
                </button>
              )}
            </div>
          )}
        </div>

        {shareUrl && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
            <span className="font-semibold">Active share URL: </span>
            <Link href={shareUrl} className="break-all underline">
              {shareUrl}
            </Link>
          </div>
        )}

        {detail.challengeProgress && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                Challenge Progress ({detail.challengeProgress.metric.replace("_", " ")})
              </span>
              <span className="font-semibold text-amber-300">
                {detail.challengeProgress.currentCount} / {detail.challengeProgress.targetCount} (
                {detail.challengeProgress.percentComplete}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-amber-500 transition-all"
                style={{ width: `${detail.challengeProgress.percentComplete}%` }}
              />
            </div>
          </div>
        )}

        {feedback && (
          <p role="status" className="mt-3 text-xs font-medium text-emerald-400">
            {feedback}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-xs font-medium text-rose-300">
            {error}
          </p>
        )}
      </div>

      {isOwner && detail.type !== "SMART" && (
        <form
          onSubmit={handleAddTitle}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-800 bg-[#111521] p-4"
        >
          <div className="min-w-[200px] flex-1">
            <label htmlFor="add-title-select" className="block text-xs text-slate-400">
              Add film or series
            </label>
            <select
              id="add-title-select"
              value={selectedTitleId}
              onChange={(e) => setSelectedTitleId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {catalogTitles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.canonicalTitle} {t.releaseYear ? `(${t.releaseYear})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[180px] flex-1">
            <label htmlFor="add-item-note" className="block text-xs text-slate-400">
              Note (optional)
            </label>
            <input
              id="add-item-note"
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
              placeholder="Why it belongs here..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Item
          </button>
        </form>
      )}

      <section aria-labelledby="items-heading" className="space-y-3">
        <h2 id="items-heading" className="text-lg font-semibold text-white">
          Items ({detail.items.length})
        </h2>
        {detail.items.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#111521] p-6 text-sm text-slate-400">
            No items in this collection yet.
          </div>
        ) : (
          <ol className="space-y-2.5">
            {detail.items.map((item, idx) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111521] p-4"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 font-mono text-xs text-amber-300">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      {item.targetType === "CINEMA_VISIT" && item.cinemaVisitId ? (
                        <Link
                          href={`/diary/${item.cinemaVisitId}`}
                          className="font-semibold text-white hover:text-amber-300"
                        >
                          {item.title?.canonicalTitle ?? "Cinema Visit"} (Visit Memory)
                        </Link>
                      ) : item.titleId ? (
                        <Link
                          href={`/titles/${item.titleId}`}
                          className="font-semibold text-white hover:text-amber-300"
                        >
                          {item.title?.canonicalTitle ?? "Canonical Title"}
                          {item.title?.releaseYear ? ` (${item.title.releaseYear})` : ""}
                        </Link>
                      ) : (
                        <span className="font-semibold text-white">Collection Entry</span>
                      )}
                      <Badge variant="slate">{item.targetType.replace("_", " ")}</Badge>
                    </div>
                    {item.note && <p className="mt-0.5 text-xs text-slate-400">{item.note}</p>}
                  </div>
                </div>

                {isOwner && detail.type !== "SMART" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move ${item.title?.canonicalTitle ?? "item"} up`}
                      onClick={() => void handleMove(idx, -1)}
                      className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:border-slate-500 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === detail.items.length - 1}
                      aria-label={`Move ${item.title?.canonicalTitle ?? "item"} down`}
                      onClick={() => void handleMove(idx, 1)}
                      className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:border-slate-500 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title?.canonicalTitle ?? "item"}`}
                      onClick={() => void handleRemoveItem(item.id)}
                      className="rounded-md border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {isOwner && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-base font-semibold text-white">Collaborators</h2>
          <form onSubmit={handleInvite} className="mt-3 flex flex-wrap gap-2">
            <label htmlFor="invite-username" className="sr-only">
              Collaborator username
            </label>
            <input
              id="invite-username"
              value={inviteUsername}
              onChange={(e) => setInviteUsername(e.target.value)}
              placeholder="Invite by username..."
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Invite Viewer
            </button>
          </form>
          {detail.members.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-xs text-slate-300">
              {detail.members.map((m) => (
                <li key={m.userId}>
                  @{m.username ?? m.userId} — {m.role} ({m.status})
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
