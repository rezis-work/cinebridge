"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  FolderHeart,
  Lock,
  MessageSquare,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api-client";

interface PublicProfileResponse {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  isPrivate: boolean;
  followersCount: number;
  followingCount: number;
  publicCollectionsCount: number;
  reviewsCount: number;
  viewerFollows: boolean;
  viewerBlocked: boolean;
  viewerMuted: boolean;
}

function getInitials(displayName: string, username: string): string {
  const src = displayName.trim() || username.trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function PublicUserProfilePage() {
  const params = useParams<{ username: string }>();
  const username = params?.username ?? "";
  const { account } = useAuth();

  const [profile, setProfile] = useState<PublicProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<PublicProfileResponse>(
        `/v1/social/profiles/${encodeURIComponent(username)}`,
      );
      setProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Profile not found");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleToggleFollow = async () => {
    if (!profile || !account) return;
    setBusy(true);
    try {
      await apiRequest(`/v1/social/follow/${profile.userId}`, {
        method: profile.viewerFollows ? "DELETE" : "POST",
      });
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="h-64 w-full rounded-3xl cb-shimmer" />;
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-white/[0.08] bg-[#0d1018] p-10 text-center">
        <p className="text-lg font-bold text-white">Member not found</p>
        <p className="mt-1 text-sm text-slate-400">{error ?? "This profile does not exist."}</p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
      </div>
    );
  }

  const isOwnProfile = account?.user.id === profile.userId;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-amber-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Discover
      </Link>

      <section className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0d1018] shadow-2xl">
        <div className="relative h-32 bg-gradient-to-r from-[#1a1524] via-[#13192c] to-[#1a130b]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(245,184,65,0.22),transparent_48%)]" />
        </div>

        <div className="px-6 pb-8 sm:px-8">
          <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <div className="flex h-24 w-24 items-center justify-center rounded-3xl border-4 border-[#0d1018] bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-2xl font-black text-slate-950 shadow-xl">
                {getInitials(profile.displayName, profile.username)}
              </div>
              <div className="pb-1">
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-extrabold text-white">{profile.displayName}</h1>
                  {profile.isPrivate && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] text-slate-300">
                      <Lock className="h-3 w-3" />
                      Private
                    </span>
                  )}
                </div>
                <p className="font-mono text-xs text-amber-300/90">@{profile.username}</p>
              </div>
            </div>

            <div>
              {isOwnProfile ? (
                <Link
                  href="/profile"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950"
                >
                  Open My Profile Hub
                </Link>
              ) : account ? (
                <button
                  type="button"
                  disabled={busy || profile.viewerBlocked}
                  onClick={() => void handleToggleFollow()}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    profile.viewerFollows
                      ? "border border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      : "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 hover:brightness-105"
                  }`}
                >
                  {profile.viewerFollows ? (
                    <>
                      <UserCheck className="h-4 w-4" />
                      Following
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      Follow
                    </>
                  )}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/45"
                >
                  Sign in to follow
                </Link>
              )}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300">{profile.bio}</p>
          )}

          {profile.viewerBlocked && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <ShieldAlert className="h-4 w-4" />
              You have blocked this account.
            </div>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-6 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/[0.07] bg-[#131826] p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Users className="h-3.5 w-3.5 text-amber-300" />
                Followers
              </div>
              <p className="mt-1.5 text-xl font-extrabold text-white">{profile.followersCount}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-[#131826] p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Users className="h-3.5 w-3.5 text-teal-300" />
                Following
              </div>
              <p className="mt-1.5 text-xl font-extrabold text-white">{profile.followingCount}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-[#131826] p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <MessageSquare className="h-3.5 w-3.5 text-sky-300" />
                Reviews
              </div>
              <p className="mt-1.5 text-xl font-extrabold text-white">{profile.reviewsCount}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-[#131826] p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <FolderHeart className="h-3.5 w-3.5 text-violet-300" />
                Public Collections
              </div>
              <p className="mt-1.5 text-xl font-extrabold text-white">
                {profile.publicCollectionsCount}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
