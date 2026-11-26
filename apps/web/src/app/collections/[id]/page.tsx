"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Dices,
  ExternalLink,
  Film,
  Globe2,
  LayoutGrid,
  Link2,
  List,
  Lock,
  NotebookPen,
  Pin,
  Plus,
  Settings2,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { CollectionBuilderModal } from "@/components/collections/collection-builder-modal";
import {
  MoviePickerModal,
  type SelectedPickerItem,
} from "@/components/collections/movie-picker-modal";
import {
  COLLECTION_TYPE_META,
  describeSmartFilter,
  formatMinutesReadable,
  getThemeMeta,
  type CollectionDetailDto,
  type CollectionItemDto,
} from "@/components/collections/types";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";

export default function CollectionDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const collectionId = params.id;
  const { account } = useAuth();

  const [detail, setDetail] = useState<CollectionDetailDto | null>(null);
  const [watchedTitleIds, setWatchedTitleIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals & UI modes
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"catalog" | "library" | "diary" | "ai">("catalog");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showRanks, setShowRanks] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Roulette state
  const [rouletteItem, setRouletteItem] = useState<CollectionItemDto | null>(null);

  // Inline note editing
  const [editingNoteItemId, setEditingNoteItemId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Share link
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  // Collaborators
  const [inviteUsername, setInviteUsername] = useState("");
  const [inviteRole, setInviteRole] = useState<"VIEWER" | "EDITOR">("VIEWER");
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const load = useCallback(
    async (initial = false) => {
      if (initial) setLoading(true);
      setError(null);
      try {
        const [col, watchedRes] = await Promise.all([
          apiRequest<CollectionDetailDto>(`/v1/collections/${collectionId}`),
          account
            ? apiRequest<{ items: Array<{ titleId: string; status: string }> }>(
                "/v1/me/watch-history?limit=100",
              ).catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
        ]);
        setDetail(col);
        const wSet = new Set<string>();
        for (const w of watchedRes.items) {
          if (w.status === "WATCHED" || w.status === "REWATCH") {
            wSet.add(w.titleId);
          }
        }
        setWatchedTitleIds(wSet);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : "Collection not accessible");
      } finally {
        if (initial) setLoading(false);
      }
    },
    [collectionId, account],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  const isOwner = Boolean(account && detail && account.user.id === detail.ownerId);
  const isEditor = Boolean(
    account &&
      detail &&
      (isOwner ||
        detail.members.some(
          (m) => m.userId === account.user.id && m.role === "EDITOR" && m.status === "ACCEPTED",
        )),
  );
  const canEditItems = isEditor && detail?.type !== "SMART";

  const existingTitleIds = useMemo(
    () =>
      new Set(
        (detail?.items ?? [])
          .map((i) => i.titleId)
          .filter((id): id is string => Boolean(id)),
      ),
    [detail?.items],
  );

  const existingVisitIds = useMemo(
    () =>
      new Set(
        (detail?.items ?? [])
          .map((i) => i.cinemaVisitId)
          .filter((id): id is string => Boolean(id)),
      ),
    [detail?.items],
  );

  // Feature 5: Collection Stats
  const stats = useMemo(() => {
    const items = detail?.items ?? [];
    let movies = 0;
    let series = 0;
    let totalMinutes = 0;
    let watchedCount = 0;
    const countries = new Set<string>();
    const genreCounts = new Map<string, { name: string; count: number }>();

    for (const item of items) {
      if (item.titleId && watchedTitleIds.has(item.titleId)) watchedCount += 1;
      const t = item.title;
      if (!t) continue;
      if (t.type === "SERIES") series += 1;
      else movies += 1;
      totalMinutes += t.runtimeMinutes ?? (t.type === "SERIES" ? 50 : 110);
      for (const c of t.originCountries ?? []) countries.add(c);
      for (const g of t.genres ?? []) {
        const prev = genreCounts.get(g.slug);
        if (prev) prev.count += 1;
        else genreCounts.set(g.slug, { name: g.name, count: 1 });
      }
    }

    const topGenres = [...genreCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map((g) => g.name);

    const watchedPct = items.length > 0 ? Math.round((watchedCount / items.length) * 100) : 0;

    return {
      total: items.length,
      movies,
      series,
      totalMinutes,
      watchedCount,
      watchedPct,
      countriesCount: countries.size,
      topGenres,
    };
  }, [detail?.items, watchedTitleIds]);

  const spinRoulette = () => {
    const items = (detail?.items ?? []).filter((i) => Boolean(i.titleId));
    if (items.length === 0) return;
    if (items.length === 1) {
      setRouletteItem(items[0]!);
      return;
    }
    let next = items[Math.floor(Math.random() * items.length)]!;
    if (rouletteItem && next.id === rouletteItem.id) {
      const idx = items.findIndex((x) => x.id === rouletteItem.id);
      next = items[(idx + 1) % items.length]!;
    }
    setRouletteItem(next);
  };

  // Batch add from MoviePickerModal
  const handleAddBatch = async (items: SelectedPickerItem[], sharedNote: string) => {
    let added = 0;
    let skipped = 0;
    for (const item of items) {
      try {
        await apiRequest(`/v1/collections/${collectionId}/items`, {
          method: "POST",
          body: JSON.stringify({
            targetType: item.targetType,
            ...(item.targetType === "TITLE"
              ? { titleId: item.titleId }
              : { cinemaVisitId: item.cinemaVisitId }),
            note: sharedNote || item.note || null,
          }),
        });
        added += 1;
      } catch {
        skipped += 1;
      }
    }
    await load();
    setToast(
      `Added ${added} ${added === 1 ? "item" : "items"}${skipped > 0 ? ` (${skipped} already in list)` : ""}`,
    );
  };

  const handleSaveItemNote = async (itemId: string) => {
    setSavingNote(true);
    try {
      await apiRequest(`/v1/collections/${collectionId}/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ note: noteDraft.trim() || null }),
      });
      setEditingNoteItemId(null);
      await load();
      setToast("Saved curator note");
    } catch {
      setToast("Could not update note");
    } finally {
      setSavingNote(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    if (!detail) return;
    const next = [...detail.items];
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved!);
    setDetail({ ...detail, items: next });
    await apiRequest(`/v1/collections/${collectionId}/items/reorder`, {
      method: "PUT",
      body: JSON.stringify({ itemIds: next.map((i) => i.id) }),
    });
    setToast("Rank order updated");
  };

  const handleRemoveItem = async (itemId: string) => {
    await apiRequest(`/v1/collections/${collectionId}/items/${itemId}`, { method: "DELETE" });
    await load();
    setToast("Removed item from shelf");
  };

  const handleVisibilityChange = async (visibility: string) => {
    await apiRequest(`/v1/collections/${collectionId}`, {
      method: "PATCH",
      body: JSON.stringify({ visibility }),
    });
    if (visibility === "PRIVATE") setShareUrl(null);
    setToast(`Visibility updated to ${visibility}`);
    await load();
  };

  const handleTogglePin = async () => {
    if (!detail) return;
    await apiRequest(`/v1/collections/${collectionId}`, {
      method: "PATCH",
      body: JSON.stringify({ isPinned: !detail.isPinned }),
    });
    setToast(detail.isPinned ? "Unpinned collection" : "Pinned collection");
    await load();
  };

  const handleDuplicate = async () => {
    const copy = await apiRequest<{ id: string }>(`/v1/collections/${collectionId}/duplicate`, {
      method: "POST",
    });
    router.push(`/collections/${copy.id}`);
  };

  const handleDeleteCollection = async () => {
    await apiRequest(`/v1/collections/${collectionId}`, { method: "DELETE" });
    router.push("/collections");
  };

  const handleGenerateShareLink = async () => {
    try {
      const res = await apiRequest<{ shareToken: string }>(
        `/v1/collections/${collectionId}/share-link`,
        { method: "POST" },
      );
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const fullUrl = `${origin}/collections/shared/${res.shareToken}`;
      setShareUrl(fullUrl);
      try {
        await navigator.clipboard.writeText(fullUrl);
        setCopiedShare(true);
        window.setTimeout(() => setCopiedShare(false), 2200);
        setToast("Share link generated & copied to clipboard!");
      } catch {
        setToast("Share link generated");
      }
      await load();
    } catch (err) {
      setToast(err instanceof ApiClientError ? err.message : "Could not generate share link");
    }
  };

  const handleRevokeShareLink = async () => {
    await apiRequest(`/v1/collections/${collectionId}/share-link`, { method: "DELETE" });
    setShareUrl(null);
    setToast("Share link revoked");
    await load();
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteUsername.trim().replace(/^@/, "");
    if (cleaned.length < 3) return;
    setInviting(true);
    try {
      await apiRequest(`/v1/collections/${collectionId}/members`, {
        method: "POST",
        body: JSON.stringify({ username: cleaned, role: inviteRole }),
      });
      setInviteUsername("");
      setToast(`Invited @${cleaned} as ${inviteRole}`);
      await load();
    } catch (err) {
      setToast(err instanceof ApiClientError ? err.message : "Could not invite collaborator");
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateMemberRole = async (memberUserId: string, role: "EDITOR" | "VIEWER") => {
    await apiRequest(`/v1/collections/${collectionId}/members/${memberUserId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
    setToast(`Updated collaborator role to ${role}`);
    await load();
  };

  const handleRemoveMember = async (memberUserId: string) => {
    await apiRequest(`/v1/collections/${collectionId}/members/${memberUserId}`, {
      method: "DELETE",
    });
    setToast("Removed collaborator");
    await load();
  };

  if (loading) {
    return <div className="cb-shimmer h-80 rounded-3xl" />;
  }

  if (!detail) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Link
          href="/collections"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Collections
        </Link>
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-sm text-rose-200"
        >
          {error ?? "Collection not found"}
        </div>
      </div>
    );
  }

  const theme = getThemeMeta(detail.theme);
  const typeMeta = COLLECTION_TYPE_META[detail.type] ?? COLLECTION_TYPE_META.MANUAL;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/collections"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Collections Studio
        </Link>

        {account && !isOwner && (
          <button
            type="button"
            onClick={() => void handleDuplicate()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Clone to My Collections
          </button>
        )}
      </div>

      {/* ============================================================
          THEMED HERO BANNER
      ============================================================ */}
      <section
        className={`relative overflow-hidden rounded-3xl border bg-[#0d111b] p-5 sm:p-7 ${theme.borderClass}`}
      >
        <div className={`pointer-events-none absolute inset-0 ${theme.glowBg}`} aria-hidden="true" />
        <div
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: `linear-gradient(90deg, ${theme.accentHex}, rgba(255,255,255,0.12))`,
          }}
        />

        <div className="relative space-y-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${theme.badgeClass}`}
                >
                  {typeMeta.label}
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                  {detail.visibility}
                </span>
                {detail.isPinned && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                    <Pin className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                    Pinned
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                {detail.name}
              </h1>

              {detail.description && (
                <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                  {detail.description}
                </p>
              )}

              {detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {detail.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-slate-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {canEditItems && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerTab("catalog");
                      setPickerOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add Movies / Visits
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerTab("ai");
                      setPickerOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    AI Curator
                  </button>
                </>
              )}

              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-white"
                  >
                    <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTogglePin()}
                    title={detail.isPinned ? "Unpin" : "Pin"}
                    className={`rounded-xl border p-2 transition ${
                      detail.isPinned
                        ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                        : "border-white/15 bg-[#141926] text-slate-300 hover:text-white"
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate()}
                    title="Duplicate collection"
                    className="rounded-xl border border-white/15 bg-[#141926] p-2 text-slate-300 hover:border-teal-400/40 hover:text-teal-200"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Owner Visibility & Share Controls Bar */}
          {isOwner && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Collection visibility"
                  value={detail.visibility}
                  onChange={(e) => void handleVisibilityChange(e.target.value)}
                  className="rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-semibold text-slate-200"
                >
                  <option value="PRIVATE">Private (Only me)</option>
                  <option value="UNLISTED">Unlisted (Share link)</option>
                  <option value="FRIENDS">Friends</option>
                  <option value="PUBLIC">Public Discovery</option>
                </select>

                {detail.visibility !== "PRIVATE" && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateShareLink()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/15 px-3 py-1.5 text-xs font-bold text-teal-200 hover:bg-teal-500/25"
                  >
                    {copiedShare ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Copied Share Link!
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {detail.hasShareLink ? "New & Copy Share Link" : "Create Share Link"}
                      </>
                    )}
                  </button>
                )}

                {detail.hasShareLink && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeShareLink()}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoke Link
                  </button>
                )}
              </div>

              {confirmDelete ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleDeleteCollection()}
                    className="font-bold text-rose-200 hover:text-white"
                  >
                    Confirm Delete Shelf
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              )}
            </div>
          )}

          {shareUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
              <div className="min-w-0 flex-1 truncate">
                <span className="font-bold">Shareable link: </span>
                <Link href={shareUrl} className="underline">
                  {shareUrl}
                </Link>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
                  setToast("Copied link to clipboard");
                }}
                className="shrink-0 rounded-lg bg-emerald-400 px-3 py-1 text-[11px] font-extrabold text-slate-950"
              >
                Copy
              </button>
            </div>
          )}

          {/* Smart Rules Banner */}
          {detail.type === "SMART" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-400/30 bg-[#080b12] p-4">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-teal-300" aria-hidden="true" />
                <div className="text-xs">
                  <span className="font-bold text-white">Live Smart Rule: </span>
                  <span className="text-teal-200">{describeSmartFilter(detail.smartFilter)}</span>
                </div>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="rounded-lg border border-teal-400/40 bg-teal-500/15 px-3 py-1 text-xs font-bold text-teal-200 hover:bg-teal-500/25"
                >
                  Edit Smart Rules
                </button>
              )}
            </div>
          )}

          {/* Challenge Trophy Progress Card */}
          {detail.challengeProgress && (
            <div className="space-y-3 rounded-2xl border border-amber-400/30 bg-[#080b12] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
                    <Trophy className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-white">
                      {detail.challengeConfig?.label ||
                        detail.challengeProgress.metric.replace(/_/g, " ")}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {detail.challengeProgress.completed
                        ? "Challenge Complete! 🎉"
                        : `${detail.challengeProgress.targetCount - detail.challengeProgress.currentCount} remaining to hit your goal`}
                    </p>
                  </div>
                </div>
                <span className="text-lg font-extrabold text-amber-300">
                  {detail.challengeProgress.currentCount} / {detail.challengeProgress.targetCount}
                  <span className="ml-1.5 text-xs text-slate-400">
                    ({detail.challengeProgress.percentComplete}%)
                  </span>
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  style={{
                    width: `${detail.challengeProgress.percentComplete}%`,
                    backgroundColor: theme.accentHex,
                  }}
                  className="h-full rounded-full transition-all"
                />
              </div>

              {detail.challengeProgress.matchedValues.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.challengeProgress.matchedValues.slice(0, 20).map((val) => (
                    <span
                      key={val}
                      className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-200"
                    >
                      {val}
                    </span>
                  ))}
                  {detail.challengeProgress.matchedValues.length > 20 && (
                    <span className="text-[10px] text-slate-400">
                      +{detail.challengeProgress.matchedValues.length - 20} more
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          FEATURE 5: COLLECTION STATS STRIP & RANDOM ROULETTE
      ============================================================ */}
      {detail.items.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-lg border border-white/10 bg-[#080b12] px-3 py-1.5 font-semibold text-slate-200">
                <strong className="text-white">{stats.total}</strong> entries ({stats.movies} movies
                · {stats.series} series)
              </span>
              {account && (
                <span className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-200">
                  {stats.watchedPct}% watched ({stats.watchedCount}/{stats.total})
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#080b12] px-3 py-1.5 font-semibold text-amber-200">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {formatMinutesReadable(stats.totalMinutes)}
              </span>
              {stats.countriesCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#080b12] px-3 py-1.5 font-semibold text-slate-200">
                  <Globe2 className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  {stats.countriesCount} {stats.countriesCount === 1 ? "country" : "countries"}
                </span>
              )}
              {stats.topGenres.length > 0 && (
                <span className="hidden text-slate-400 md:inline">
                  Top: <strong className="text-slate-200">{stats.topGenres.join(" · ")}</strong>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={spinRoulette}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
              Pick One to Watch
            </button>
          </div>

          {rouletteItem && (
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/35 bg-[#080b12] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
                  {rouletteItem.title?.posterUrl ? (
                    <img
                      src={optimizePosterUrl(rouletteItem.title.posterUrl, "w185")!}
                      alt={rouletteItem.title.canonicalTitle}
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
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Tonight&apos;s Random Pick
                  </span>
                  <p className="text-sm font-extrabold text-white">
                    {rouletteItem.title?.canonicalTitle ?? "Selected Title"}
                    {rouletteItem.title?.releaseYear ? ` (${rouletteItem.title.releaseYear})` : ""}
                  </p>
                  {rouletteItem.note && (
                    <p className="mt-0.5 line-clamp-1 text-xs italic text-slate-400">
                      &ldquo;{rouletteItem.note}&rdquo;
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={spinRoulette}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#141926] px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  Spin Again
                </button>
                {rouletteItem.titleId && (
                  <Link
                    href={`/titles/${rouletteItem.titleId}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                  >
                    Open Film
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setRouletteItem(null)}
                  aria-label="Close roulette"
                  className="rounded-lg p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          FEATURE 3: ITEMS HEADER + GRID / RANKED LIST VIEW
      ============================================================ */}
      <section aria-labelledby="items-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="items-heading" className="text-lg font-extrabold text-white">
            Curated Lineup ({detail.items.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d111b] px-3 py-1.5 text-xs font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={showRanks}
                onChange={(e) => setShowRanks(e.target.checked)}
                className="accent-amber-400"
              />
              Rank #
            </label>

            <div
              className="inline-flex rounded-xl border border-white/10 bg-[#080b12] p-0.5"
              role="group"
              aria-label="Collection view mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "grid"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Gallery
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "list"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                Ranked List
              </button>
            </div>
          </div>
        </div>

        {detail.items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center">
            <Film className="mx-auto h-10 w-10 text-amber-300/70" aria-hidden="true" />
            <h3 className="mt-3 text-base font-bold text-white">This shelf is ready for films</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
              {detail.type === "SMART"
                ? "Rate or track matching titles in your Library and they will appear here automatically."
                : "Search all 926+ titles, batch-pick from your Library, attach Cinema Diary visits, or let the AI Curator suggest a lineup."}
            </p>
            {canEditItems && (
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPickerTab("catalog");
                    setPickerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Search &amp; Add Movies
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPickerTab("ai");
                    setPickerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Ask AI Curator
                </button>
              </div>
            )}
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {detail.items.map((item, idx) => {
              const poster = optimizePosterUrl(item.title?.posterUrl, "w342");
              const itemHref =
                item.targetType === "CINEMA_VISIT" && item.cinemaVisitId
                  ? `/diary/${item.cinemaVisitId}`
                  : item.titleId
                    ? `/titles/${item.titleId}`
                    : "#";
              const medalClass =
                idx === 0
                  ? "bg-amber-400 text-slate-950"
                  : idx === 1
                    ? "bg-slate-200 text-slate-950"
                    : idx === 2
                      ? "bg-amber-700 text-amber-100"
                      : "border border-white/15 bg-[#06070b]/85 text-slate-200";
              const isEditingNote = editingNoteItemId === item.id;

              return (
                <article
                  key={item.id}
                  className="cb-card group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b] transition hover:border-amber-400/40"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#141926]">
                    <Link href={itemHref} className="block h-full w-full">
                      {poster ? (
                        <img
                          src={poster}
                          alt={item.title?.canonicalTitle ?? "Title poster"}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          {item.targetType === "CINEMA_VISIT" ? (
                            <Ticket className="h-8 w-8" aria-hidden="true" />
                          ) : (
                            <Film className="h-8 w-8" aria-hidden="true" />
                          )}
                        </div>
                      )}
                    </Link>

                    {showRanks && (
                      <span
                        className={`absolute left-2 top-2 rounded-lg px-2 py-0.5 font-mono text-[11px] font-extrabold shadow ${medalClass}`}
                      >
                        #{idx + 1}
                      </span>
                    )}

                    {item.targetType === "CINEMA_VISIT" && (
                      <span className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-extrabold text-slate-950">
                        <Ticket className="h-2.5 w-2.5" aria-hidden="true" />
                        Visit
                      </span>
                    )}

                    {item.ownerRating !== null && (
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-0.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                        <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                        {item.ownerRating}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col p-3">
                    <Link
                      href={itemHref}
                      className="line-clamp-1 text-sm font-bold text-white hover:text-amber-300"
                    >
                      {item.title?.canonicalTitle ?? "Cinema Visit"}
                    </Link>
                    <p className="mt-0.5 truncate text-[11px] text-slate-400">
                      {item.title?.releaseYear ?? "—"}
                      {item.title?.genres?.[0] ? ` · ${item.title.genres[0].name}` : ""}
                    </p>

                    {item.note && !isEditingNote && (
                      <p className="mt-1.5 line-clamp-2 text-[11px] italic text-slate-400">
                        &ldquo;{item.note}&rdquo;
                      </p>
                    )}

                    {isEditingNote && (
                      <div className="mt-2 space-y-1.5">
                        <textarea
                          rows={2}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Curator note…"
                          className="w-full rounded-lg border border-white/15 bg-[#080b12] p-2 text-[11px] text-white"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingNoteItemId(null)}
                            className="rounded px-2 py-1 text-[10px] text-slate-400 hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingNote}
                            onClick={() => void handleSaveItemNote(item.id)}
                            className="rounded bg-amber-400 px-2.5 py-1 text-[10px] font-extrabold text-slate-950"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}

                    {canEditItems && !isEditingNote && (
                      <div className="mt-auto flex items-center justify-between gap-1 pt-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMove(idx, -1)}
                            aria-label="Move up"
                            className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-300 hover:text-white disabled:opacity-35"
                          >
                            <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === detail.items.length - 1}
                            onClick={() => void handleMove(idx, 1)}
                            aria-label="Move down"
                            className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-300 hover:text-white disabled:opacity-35"
                          >
                            <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteItemId(item.id);
                              setNoteDraft(item.note ?? "");
                            }}
                            title="Edit curator note"
                            className={`rounded-lg border p-1.5 ${
                              item.note
                                ? "border-amber-400/35 bg-amber-500/10 text-amber-200"
                                : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                            }`}
                          >
                            <NotebookPen className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveItem(item.id)}
                            title="Remove from shelf"
                            className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <ol className="space-y-3">
            {detail.items.map((item, idx) => {
              const poster = optimizePosterUrl(item.title?.posterUrl, "w185");
              const itemHref =
                item.targetType === "CINEMA_VISIT" && item.cinemaVisitId
                  ? `/diary/${item.cinemaVisitId}`
                  : item.titleId
                    ? `/titles/${item.titleId}`
                    : "#";
              const isEditingNote = editingNoteItemId === item.id;

              return (
                <li
                  key={item.id}
                  className="cb-card flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0d111b] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    {showRanks && (
                      <span
                        className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-extrabold ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : idx === 1
                              ? "bg-slate-200 text-slate-950"
                              : idx === 2
                                ? "bg-amber-700 text-amber-100"
                                : "border border-white/10 bg-[#141926] text-amber-200"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                    )}

                    <Link
                      href={itemHref}
                      className="h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]"
                    >
                      {poster ? (
                        <img
                          src={poster}
                          alt={item.title?.canonicalTitle ?? "Poster"}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Film className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={itemHref}
                          className="truncate text-base font-extrabold text-white hover:text-amber-300"
                        >
                          {item.title?.canonicalTitle ?? "Cinema Visit"}
                        </Link>
                        {item.title?.releaseYear && (
                          <span className="text-xs text-slate-400">
                            ({item.title.releaseYear})
                          </span>
                        )}
                        {item.targetType === "CINEMA_VISIT" && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                            Cinema Visit
                          </span>
                        )}
                        {item.ownerRating !== null && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                            {item.ownerRating}
                          </span>
                        )}
                      </div>

                      {(item.title?.genres?.length ?? 0) > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {item.title!.genres.slice(0, 4).map((g) => (
                            <span
                              key={g.slug}
                              className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300"
                            >
                              {g.name}
                            </span>
                          ))}
                        </div>
                      )}

                      {item.note && !isEditingNote && (
                        <p className="mt-2 text-xs italic text-slate-300">
                          &ldquo;{item.note}&rdquo;
                        </p>
                      )}

                      {isEditingNote && (
                        <div className="mt-2 flex flex-col gap-1.5 sm:flex-row">
                          <input
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Why this film belongs here…"
                            className="flex-1 rounded-lg border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs text-white"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={savingNote}
                              onClick={() => void handleSaveItemNote(item.id)}
                              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteItemId(null)}
                              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {canEditItems && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void handleMove(idx, -1)}
                        aria-label="Move up"
                        className="rounded-lg border border-white/10 bg-[#141926] p-2 text-slate-300 hover:text-white disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === detail.items.length - 1}
                        onClick={() => void handleMove(idx, 1)}
                        aria-label="Move down"
                        className="rounded-lg border border-white/10 bg-[#141926] p-2 text-slate-300 hover:text-white disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteItemId(item.id);
                          setNoteDraft(item.note ?? "");
                        }}
                        title="Edit curator note"
                        className="rounded-lg border border-white/10 bg-[#141926] p-2 text-slate-300 hover:text-amber-200"
                      >
                        <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveItem(item.id)}
                        title="Remove from collection"
                        className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* ============================================================
          FEATURE 4: UPGRADED COLLABORATORS PANEL
      ============================================================ */}
      {isOwner && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0d111b] p-5">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-white">
              <Users className="h-4 w-4 text-teal-300" aria-hidden="true" />
              Collaborators ({detail.members.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Invite friends as <strong>Editors</strong> (can add/reorder movies) or{" "}
              <strong>Viewers</strong>.
            </p>
          </div>

          <form onSubmit={handleInvite} className="flex flex-wrap items-center gap-2">
            <input
              value={inviteUsername}
              onChange={(e) => setInviteUsername(e.target.value)}
              placeholder="Invite by @username…"
              className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
            />
            <select
              aria-label="Collaborator role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as "VIEWER" | "EDITOR")}
              className="rounded-xl border border-white/15 bg-[#141926] px-3 py-2 text-xs font-semibold text-white"
            >
              <option value="EDITOR">Editor</option>
              <option value="VIEWER">Viewer</option>
            </select>
            <button
              type="submit"
              disabled={inviting || inviteUsername.trim().length < 3}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-teal-300 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Invite
            </button>
          </form>

          {detail.members.length > 0 && (
            <ul className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#080b12]">
              {detail.members.map((m) => (
                <li
                  key={m.userId}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-white">
                      {m.displayName || `@${m.username ?? m.userId}`}
                    </span>
                    {m.username && <span className="ml-1.5 text-slate-400">@{m.username}</span>}
                    <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                      {m.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Role for ${m.username ?? m.userId}`}
                      value={m.role}
                      onChange={(e) =>
                        void handleUpdateMemberRole(
                          m.userId,
                          e.target.value as "EDITOR" | "VIEWER",
                        )
                      }
                      className="rounded-lg border border-white/10 bg-[#141926] px-2 py-1 text-[11px] font-semibold text-slate-200"
                    >
                      <option value="EDITOR">Editor</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleRemoveMember(m.userId)}
                      aria-label="Remove collaborator"
                      className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Command-Style Movie Picker Modal */}
      <MoviePickerModal
        open={pickerOpen}
        collectionName={detail.name}
        existingTitleIds={existingTitleIds}
        existingVisitIds={existingVisitIds}
        defaultTab={pickerTab}
        onClose={() => setPickerOpen(false)}
        onAddBatch={handleAddBatch}
      />

      {/* Edit Collection Settings Modal */}
      <CollectionBuilderModal
        open={settingsOpen}
        mode="edit"
        initial={detail}
        onClose={() => setSettingsOpen(false)}
        onSaved={async () => {
          setToast("Saved collection settings");
          await load();
        }}
      />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#121622] px-4 py-2.5 text-xs font-semibold text-amber-100 shadow-2xl"
        >
          <span>{toast}</span>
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
