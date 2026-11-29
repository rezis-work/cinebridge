"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  FolderHeart,
  Globe,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { CollectionBuilderModal } from "@/components/collections/collection-builder-modal";
import { CollectionCard } from "@/components/collections/collection-card";
import type { CollectionSummaryDto } from "@/components/collections/types";
import { apiRequest } from "@/lib/api-client";

type FilterPill =
  | "ALL"
  | "PINNED"
  | "MANUAL"
  | "SMART"
  | "CHALLENGE"
  | "CINEMA_MEMORIES"
  | "SHARED"
  | "ARCHIVED";

export default function CollectionsPage() {
  const router = useRouter();
  const { account, loading: authLoading } = useAuth();

  const [tab, setTab] = useState<"mine" | "public">("mine");
  const [myCollections, setMyCollections] = useState<CollectionSummaryDto[]>([]);
  const [publicCollections, setPublicCollections] = useState<CollectionSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [filterPill, setFilterPill] = useState<FilterPill>("ALL");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pub, mine] = await Promise.all([
        apiRequest<{ items: CollectionSummaryDto[] }>("/v1/collections/public?limit=50").catch(
          () => ({ items: [] }),
        ),
        account
          ? apiRequest<{ items: CollectionSummaryDto[] }>(
              "/v1/collections?includeArchived=true&limit=100",
            ).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
      ]);
      setPublicCollections(pub.items);
      setMyCollections(mine.items);
      if (!account) setTab("public");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const handleTogglePin = async (col: CollectionSummaryDto) => {
    setBusyId(col.id);
    try {
      await apiRequest(`/v1/collections/${col.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isPinned: !col.isPinned }),
      });
      setMyCollections((prev) =>
        prev.map((c) => (c.id === col.id ? { ...c, isPinned: !c.isPinned } : c)),
      );
      setToast(col.isPinned ? `Unpinned "${col.name}"` : `Pinned "${col.name}"`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (col: CollectionSummaryDto) => {
    setBusyId(col.id);
    try {
      const copy = await apiRequest<CollectionSummaryDto>(`/v1/collections/${col.id}/duplicate`, {
        method: "POST",
      });
      setToast(`Duplicated "${col.name}"`);
      await load();
      router.push(`/collections/${copy.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleArchive = async (col: CollectionSummaryDto) => {
    setBusyId(col.id);
    try {
      await apiRequest(`/v1/collections/${col.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isArchived: !col.isArchived }),
      });
      setMyCollections((prev) =>
        prev.map((c) => (c.id === col.id ? { ...c, isArchived: !c.isArchived } : c)),
      );
      setToast(col.isArchived ? `Restored "${col.name}"` : `Archived "${col.name}"`);
    } finally {
      setBusyId(null);
    }
  };

  const sourceList = tab === "mine" ? myCollections : publicCollections;

  const filteredList = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return sourceList
      .filter((col) => {
        if (tab === "mine") {
          if (filterPill === "ARCHIVED") {
            if (!col.isArchived) return false;
          } else {
            if (col.isArchived) return false;
            if (filterPill === "PINNED" && !col.isPinned) return false;
            if (
              filterPill !== "ALL" &&
              filterPill !== "PINNED" &&
              col.type !== filterPill
            ) {
              return false;
            }
          }
        } else {
          if (filterPill !== "ALL" && filterPill !== "PINNED" && filterPill !== "ARCHIVED") {
            if (col.type !== filterPill) return false;
          }
        }
        if (q) {
          const hay = [col.name, col.description ?? "", ...col.tags].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
  }, [sourceList, tab, filterPill, deferredSearchQuery]);

  const activeMyCount = useMemo(
    () => myCollections.filter((c) => !c.isArchived).length,
    [myCollections],
  );
  const archivedCount = useMemo(
    () => myCollections.filter((c) => c.isArchived).length,
    [myCollections],
  );
  const totalItemsCurated = useMemo(
    () =>
      myCollections
        .filter((c) => !c.isArchived)
        .reduce((sum, c) => sum + (c.itemCount ?? 0), 0),
    [myCollections],
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_90%_at_85%_0%,rgba(245,184,65,0.15),transparent_60%),radial-gradient(ellipse_55%_80%_at_5%_100%,rgba(45,212,191,0.08),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <FolderHeart className="h-3 w-3" aria-hidden="true" />
              Curated Film Shelves
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Collections Studio
            </h1>
            <p className="mt-1 max-w-xl text-sm text-slate-400">
              Build poster-collage shelves, dynamic Smart Lists, country &amp; genre challenges,
              collaborative movie nights, and cinema memory albums.
            </p>
            {account && !loading && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                <span>
                  <strong className="text-white">{activeMyCount}</strong> active shelves
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  <strong className="text-amber-300">{totalItemsCurated}</strong> curated entries
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  <strong className="text-teal-300">{publicCollections.length}</strong> community
                  lists
                </span>
              </div>
            )}
          </div>

          {account && (
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Collection
            </button>
          )}
        </div>
      </section>

      {/* Tabs, Search & Type Filter Bar */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5" role="tablist">
            {account && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "mine"}
                onClick={() => {
                  setTab("mine");
                  setFilterPill("ALL");
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                  tab === "mine"
                    ? "border-amber-400 bg-amber-400 text-slate-950"
                    : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                <FolderHeart className="h-3.5 w-3.5" aria-hidden="true" />
                My Shelves ({activeMyCount})
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={tab === "public"}
              onClick={() => {
                setTab("public");
                setFilterPill("ALL");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                tab === "public"
                  ? "border-amber-400 bg-amber-400 text-slate-950"
                  : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              Public Discovery ({publicCollections.length})
            </button>
          </div>

          <div className="relative min-w-[220px] sm:w-80">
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
              placeholder="Search shelves, descriptions, or #tags…"
              className="w-full rounded-xl border border-white/10 bg-[#080b12] py-2 pl-9 pr-10 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60"
            />
            {searchQuery && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: "ALL", label: "All" },
              ...(tab === "mine" ? [{ id: "PINNED", label: "Pinned", icon: Pin }] : []),
              { id: "MANUAL", label: "Curated" },
              { id: "SMART", label: "Smart", icon: Sparkles },
              { id: "CHALLENGE", label: "Challenges", icon: Trophy },
              { id: "CINEMA_MEMORIES", label: "Cinema Memories" },
              { id: "SHARED", label: "Shared" },
              ...(tab === "mine" && archivedCount > 0
                ? [{ id: "ARCHIVED", label: `Archived (${archivedCount})`, icon: Archive }]
                : []),
            ] as Array<{ id: FilterPill; label: string; icon?: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, icon: Icon }) => {
            const active = filterPill === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilterPill(id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                    : "border-white/10 bg-[#141926] text-slate-400 hover:border-white/25 hover:text-white"
                }`}
              >
                {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Collection Mosaic Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="cb-shimmer h-72 rounded-2xl border border-white/10" />
          ))}
        </div>
      ) : filteredList.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center">
          <FolderHeart className="mx-auto h-10 w-10 text-amber-300/75" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-white">
            {tab === "mine" ? "Create your first film collection" : "No public shelves found"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            {tab === "mine"
              ? "Curate hand-picked movie nights, build auto-updating Smart Lists from your ratings, or start a 30-country cinema challenge."
              : "Try clearing your search or filter pill."}
          </p>
          {account && tab === "mine" && (
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Collection
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredList.map((col) => (
            <CollectionCard
              key={col.id}
              collection={col}
              isOwner={Boolean(account && col.ownerId === account.user.id)}
              busy={busyId === col.id}
              onTogglePin={handleTogglePin}
              onDuplicate={handleDuplicate}
              onToggleArchive={handleToggleArchive}
            />
          ))}
        </div>
      )}

      {/* Create Collection Modal */}
      <CollectionBuilderModal
        open={builderOpen}
        mode="create"
        onClose={() => setBuilderOpen(false)}
        onSaved={async (created) => {
          setToast(`Created "${created.name}"`);
          await load();
          router.push(`/collections/${created.id}`);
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
