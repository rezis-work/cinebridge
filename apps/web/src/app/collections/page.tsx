"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FolderHeart, Globe, Lock, Plus, Users } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";

interface CollectionSummaryDto {
  id: string;
  name: string;
  description: string | null;
  type: string;
  visibility: string;
  tags: string[];
  isPinned: boolean;
  itemCount?: number;
}

export default function CollectionsPage() {
  const { account, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<"mine" | "public">("mine");
  const [myCollections, setMyCollections] = useState<CollectionSummaryDto[]>([]);
  const [publicCollections, setPublicCollections] = useState<CollectionSummaryDto[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState("MANUAL");
  const [visibility, setVisibility] = useState("PRIVATE");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const pub = await apiRequest<{ items: CollectionSummaryDto[] }>("/v1/collections/public");
    setPublicCollections(pub.items);
    if (account) {
      const mine = await apiRequest<{ items: CollectionSummaryDto[] }>("/v1/collections");
      setMyCollections(mine.items);
    } else {
      setTab("public");
    }
  }, [account]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const body: Record<string, unknown> = {
        name,
        description: description.trim() || null,
        type,
        visibility,
      };
      if (type === "SMART") {
        body.smartFilter = { minRating: 4, status: "WATCHED" };
      } else if (type === "CHALLENGE") {
        body.challengeConfig = {
          targetCount: 30,
          metric: "DISTINCT_COUNTRIES",
          label: "Watch 30 films from 30 countries",
        };
      }
      await apiRequest("/v1/collections", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setName("");
      setDescription("");
      setShowCreate(false);
      setTab("mine");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create collection");
    } finally {
      setCreating(false);
    }
  };

  const list = tab === "mine" ? myCollections : publicCollections;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Collections Studio</h1>
          <p className="mt-1 text-sm text-slate-400">
            First-class movie lists, cinema memory albums, smart filters, and country challenges.
          </p>
        </div>
        {account && (
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Collection
          </button>
        )}
      </div>

      {showCreate && account && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-amber-500/40 bg-[#111521] p-6"
        >
          <h2 className="text-lg font-semibold text-white">Create Collection</h2>
          {error && (
            <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="col-name" className="block text-xs font-medium text-slate-300">
                Collection name
              </label>
              <input
                id="col-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cinema Trips 2026"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="col-type" className="block text-xs font-medium text-slate-300">
                  Type
                </label>
                <select
                  id="col-type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
                >
                  <option value="MANUAL">Manual List</option>
                  <option value="CINEMA_MEMORIES">Cinema Memories</option>
                  <option value="SHARED">Shared List</option>
                  <option value="SMART">Smart (4+ Stars)</option>
                  <option value="CHALLENGE">Challenge (30 Countries)</option>
                  <option value="PRIVATE_ARCHIVE">Private Archive</option>
                </select>
              </div>
              <div>
                <label htmlFor="col-visibility" className="block text-xs font-medium text-slate-300">
                  Visibility
                </label>
                <select
                  id="col-visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
                >
                  <option value="PRIVATE">Private</option>
                  <option value="UNLISTED">Unlisted (Share link)</option>
                  <option value="FRIENDS">Friends</option>
                  <option value="PUBLIC">Public</option>
                </select>
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="col-desc" className="block text-xs font-medium text-slate-300">
              Description
            </label>
            <textarea
              id="col-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional theme or notes..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              {creating ? "Creating..." : "Create Collection"}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex gap-2" role="tablist">
        {account && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mine"}
            onClick={() => setTab("mine")}
            className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium ${
              tab === "mine"
                ? "border-amber-400 bg-amber-500 text-slate-950"
                : "border-slate-700 bg-slate-900 text-slate-300"
            }`}
          >
            My Collections ({myCollections.length})
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={tab === "public"}
          onClick={() => setTab("public")}
          className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium ${
            tab === "public"
              ? "border-amber-400 bg-amber-500 text-slate-950"
              : "border-slate-700 bg-slate-900 text-slate-300"
          }`}
        >
          Public Discovery ({publicCollections.length})
        </button>
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-10 text-center text-sm text-slate-400">
          No collections here yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((col) => (
            <Link
              key={col.id}
              href={`/collections/${col.id}`}
              className="flex flex-col rounded-2xl border border-slate-800 bg-[#111521] p-5 transition hover:border-amber-500/50"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge variant="gold">{col.type.replace("_", " ")}</Badge>
                <Badge variant={col.visibility === "PUBLIC" ? "emerald" : "slate"}>
                  {col.visibility === "PRIVATE" ? (
                    <Lock className="h-3 w-3" aria-hidden="true" />
                  ) : col.visibility === "PUBLIC" ? (
                    <Globe className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Users className="h-3 w-3" aria-hidden="true" />
                  )}
                  {col.visibility}
                </Badge>
              </div>
              <h2 className="mt-3 text-lg font-semibold text-white">{col.name}</h2>
              {col.description && (
                <p className="mt-1 line-clamp-2 text-xs text-slate-400">{col.description}</p>
              )}
              <div className="mt-auto flex items-center gap-1.5 pt-4 text-xs text-slate-400">
                <FolderHeart className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>{col.itemCount ?? 0} items</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
