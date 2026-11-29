"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, UserCheck, UserPlus, Users, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { AvatarDisplay } from "./profile-theme";
import type { ProfileFollowUserDto } from "./types";

export function FollowersDrawer({
  username,
  mode,
  viewerUserId,
  onClose,
  onFollowChanged,
}: {
  username: string;
  mode: "followers" | "following";
  viewerUserId: string | null;
  onClose: () => void;
  onFollowChanged?: () => void;
}) {
  const [users, setUsers] = useState<ProfileFollowUserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ items: ProfileFollowUserDto[] }>(
      `/v1/social/profiles/${encodeURIComponent(username)}/${mode}?limit=60`,
    )
      .then((res) => {
        if (active) setUsers(res.items ?? []);
      })
      .catch(() => {
        if (active) setUsers([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username, mode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.bio ?? "").toLowerCase().includes(q),
    );
  }, [users, query]);

  const toggleFollow = async (target: ProfileFollowUserDto) => {
    if (!viewerUserId || busyId) return;
    const nextState = !target.viewerFollows;
    setBusyId(target.userId);
    // Optimistic update
    setUsers((prev) =>
      prev.map((u) => (u.userId === target.userId ? { ...u, viewerFollows: nextState } : u)),
    );
    try {
      await apiRequest(`/v1/social/follow/${target.userId}`, {
        method: nextState ? "POST" : "DELETE",
      });
      onFollowChanged?.();
    } catch {
      // Revert on error
      setUsers((prev) =>
        prev.map((u) => (u.userId === target.userId ? { ...u, viewerFollows: !nextState } : u)),
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/[0.12] bg-[#0d1018] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-amber-300" />
            <h3 className="text-sm font-bold capitalize text-white">
              @{username} · {mode}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 p-1 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-white/[0.06] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${mode}...`}
              className="w-full rounded-xl border border-white/10 bg-[#131826] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400/50"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="space-y-2 p-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-14 rounded-2xl cb-shimmer" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              No {mode} to display yet.
            </p>
          ) : (
            <div className="space-y-1.5">
              {filtered.map((member) => (
                <div
                  key={member.userId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#131826]/80 px-3.5 py-2.5"
                >
                  <Link
                    href={`/u/${encodeURIComponent(member.username)}`}
                    onClick={onClose}
                    className="flex min-w-0 items-center gap-3 hover:opacity-90"
                  >
                    <AvatarDisplay
                      avatarAssetKey={member.avatarAssetKey}
                      displayName={member.displayName}
                      username={member.username}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">{member.displayName}</p>
                      <p className="truncate font-mono text-[11px] text-amber-300/80">
                        @{member.username}
                      </p>
                    </div>
                  </Link>

                  {viewerUserId && viewerUserId !== member.userId && (
                    <button
                      type="button"
                      disabled={busyId === member.userId}
                      onClick={() => void toggleFollow(member)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                        member.viewerFollows
                          ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                          : "bg-amber-400 text-slate-950 hover:brightness-105"
                      }`}
                    >
                      {member.viewerFollows ? (
                        <>
                          <UserCheck className="h-3 w-3" />
                          Following
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3 w-3" />
                          Follow
                        </>
                      )}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
