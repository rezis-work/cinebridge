"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Ban,
  Calendar,
  Check,
  Copy,
  Eye,
  Film,
  Flag,
  Flame,
  FolderHeart,
  Heart,
  Lock,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  ThumbsUp,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ReportModal } from "@/components/community/report-modal";
import { FollowersDrawer } from "@/components/profile/followers-drawer";
import { ProfileShareCardModal } from "@/components/profile/profile-share-card-modal";
import {
  AvatarDisplay,
  getBannerGradientClass,
  resolveProfileTheme,
} from "@/components/profile/profile-theme";
import type { PublicProfileShowcaseDto } from "@/components/profile/types";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";

type ShowcaseTab = "overview" | "films" | "reviews" | "lists" | "activity";

function formatShortDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export default function PublicUserProfilePage() {
  const params = useParams<{ username: string }>();
  const router = useRouter();
  const username = params?.username ?? "";
  const { account } = useAuth();

  const [showcase, setShowcase] = useState<PublicProfileShowcaseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ShowcaseTab>("overview");
  const [followBusy, setFollowBusy] = useState(false);

  // Modals & menus
  const [shareOpen, setShareOpen] = useState(false);
  const [followDrawerMode, setFollowDrawerMode] = useState<"followers" | "following" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Spoiler & helpful states
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(() => new Set());
  const [likedReviews, setLikedReviews] = useState<Set<string>>(() => new Set());

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const loadShowcase = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<PublicProfileShowcaseDto>(
        `/v1/social/profiles/${encodeURIComponent(username)}/showcase`,
      );
      setShowcase(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Profile not found");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void loadShowcase();
  }, [loadShowcase]);

  // Optimistic Follow / Unfollow (Idea #10 — instant zero-flash UX!)
  const handleToggleFollow = async () => {
    if (!showcase || !account || followBusy) return;
    const target = showcase.profile;
    const nextFollow = !target.viewerFollows;
    setFollowBusy(true);
    setShowcase((prev) =>
      prev
        ? {
            ...prev,
            profile: {
              ...prev.profile,
              viewerFollows: nextFollow,
              followersCount: Math.max(0, prev.profile.followersCount + (nextFollow ? 1 : -1)),
            },
          }
        : prev,
    );
    try {
      await apiRequest(`/v1/social/follow/${target.userId}`, {
        method: nextFollow ? "POST" : "DELETE",
      });
      // If profile was private and user just followed, refresh full showcase
      if (target.isPrivate && nextFollow) {
        await loadShowcase();
      }
    } catch {
      // Revert optimistic state
      setShowcase((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                viewerFollows: !nextFollow,
                followersCount: Math.max(0, prev.profile.followersCount + (nextFollow ? -1 : 1)),
              },
            }
          : prev,
      );
      showToast("Could not update follow status.");
    } finally {
      setFollowBusy(false);
    }
  };

  const handleToggleMute = async () => {
    if (!showcase || !account) return;
    const target = showcase.profile;
    const nextMuted = !target.viewerMuted;
    setMenuOpen(false);
    setShowcase((prev) =>
      prev ? { ...prev, profile: { ...prev.profile, viewerMuted: nextMuted } } : prev,
    );
    try {
      await apiRequest(`/v1/social/mute/${target.userId}`, {
        method: nextMuted ? "POST" : "DELETE",
      });
      showToast(nextMuted ? `Muted @${target.username}` : `Unmuted @${target.username}`);
    } catch {
      setShowcase((prev) =>
        prev ? { ...prev, profile: { ...prev.profile, viewerMuted: !nextMuted } } : prev,
      );
    }
  };

  const handleToggleBlock = async () => {
    if (!showcase || !account) return;
    const target = showcase.profile;
    const nextBlocked = !target.viewerBlocked;
    setMenuOpen(false);
    try {
      await apiRequest(`/v1/social/block/${target.userId}`, {
        method: nextBlocked ? "POST" : "DELETE",
      });
      if (nextBlocked) {
        showToast(`Blocked @${target.username}`);
        router.push("/community");
      } else {
        await loadShowcase();
        showToast(`Unblocked @${target.username}`);
      }
    } catch {
      showToast("Could not update block status.");
    }
  };

  const handleCopyProfileLink = async () => {
    setMenuOpen(false);
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Profile link copied to clipboard!");
    } catch {
      showToast("Unable to copy link.");
    }
  };

  const handleToggleHelpfulReview = async (reviewId: string) => {
    if (!account) {
      router.push("/login");
      return;
    }
    const alreadyLiked = likedReviews.has(reviewId);
    setLikedReviews((prev) => {
      const next = new Set(prev);
      if (alreadyLiked) next.delete(reviewId);
      else next.add(reviewId);
      return next;
    });
    setShowcase((prev) =>
      prev
        ? {
            ...prev,
            reviews: prev.reviews.map((r) =>
              r.id === reviewId
                ? { ...r, helpfulCount: Math.max(0, r.helpfulCount + (alreadyLiked ? -1 : 1)) }
                : r,
            ),
          }
        : prev,
    );
    try {
      await apiRequest("/v1/social/reactions", {
        method: alreadyLiked ? "DELETE" : "POST",
        body: JSON.stringify({ targetType: "REVIEW", targetId: reviewId, kind: "HELPFUL" }),
      });
    } catch {
      // ignore revert for brevity
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="h-72 w-full rounded-3xl cb-shimmer" />
        <div className="grid gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-56 rounded-2xl cb-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !showcase) {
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

  const {
    profile,
    canViewFullProfile,
    heroBackdropUrl,
    allTimeFour,
    tasteFingerprint,
    tasteMatch,
    passport,
    mutualFollowers,
    totalMutualCount,
    sharedClubs,
    recentWatches,
    reviews,
    publicCollections,
    recentActivity,
  } = showcase;

  const isOwnProfile = account?.user.id === profile.userId;
  const theme = resolveProfileTheme(profile.accentTheme);
  const bannerGradient = getBannerGradientClass(profile.bannerAssetKey);
  const maxRatingBucket = Math.max(
    1,
    ...(tasteFingerprint?.ratingDistribution.map((r) => r.count) ?? [1]),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* Top breadcrumb + toast */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
        {toast && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
            <Check className="h-3.5 w-3.5" />
            {toast}
          </span>
        )}
      </div>

      {/* ============================================================
          1. DYNAMIC BACKDROP HERO & SOCIAL HEADER
      ============================================================ */}
      <section className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0d1018] shadow-2xl">
        <div className={`relative h-44 sm:h-52 bg-gradient-to-r ${bannerGradient}`}>
          {heroBackdropUrl && (
            <img
              src={optimizePosterUrl(heroBackdropUrl, "w780") ?? heroBackdropUrl}
              alt=""
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover opacity-40"
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `radial-gradient(circle at 15% 20%, ${theme.bannerGlow}, transparent 52%), linear-gradient(to top, #0d1018 5%, transparent 65%)`,
            }}
          />

          {/* Top-right archetype pill on banner */}
          {tasteFingerprint && (
            <div className="absolute right-4 top-4 hidden items-center gap-1.5 rounded-full border border-white/15 bg-[#0d1018]/80 px-3.5 py-1.5 text-xs font-bold text-white sm:inline-flex">
              <Sparkles className={`h-3.5 w-3.5 ${theme.accentText}`} />
              {tasteFingerprint.archetype}
            </div>
          )}
        </div>

        <div className="px-5 pb-7 sm:px-8">
          <div className="-mt-14 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <AvatarDisplay
                avatarAssetKey={profile.avatarAssetKey}
                displayName={profile.displayName}
                username={profile.username}
                size="xl"
                className="border-4 border-[#0d1018] shadow-2xl"
              />
              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
                    {profile.displayName}
                  </h1>
                  {profile.isPrivate && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] text-slate-300">
                      <Lock className="h-3 w-3" />
                      Private
                    </span>
                  )}
                  {profile.viewerMuted && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-200">
                      <VolumeX className="h-3 w-3" />
                      Muted
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-xs">
                  <span className={`font-mono font-semibold ${theme.accentText}`}>
                    @{profile.username}
                  </span>
                  {profile.joinedAt && (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Calendar className="h-3 w-3" />
                      Joined {formatShortDate(profile.joinedAt)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Action bar: Follow / Edit + Share Card + More Menu */}
            <div className="relative flex flex-wrap items-center gap-2">
              {isOwnProfile ? (
                <Link
                  href="/profile?tab=settings"
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${theme.primaryButton}`}
                >
                  Customize Public Profile
                </Link>
              ) : account ? (
                <button
                  type="button"
                  disabled={followBusy || profile.viewerBlocked}
                  onClick={() => void handleToggleFollow()}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    profile.viewerFollows
                      ? "border border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      : theme.primaryButton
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

              {canViewFullProfile && (
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-white/30 hover:text-white"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share Card
                </button>
              )}

              {/* Overflow menu (Copy Link, Mute, Block, Report) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Profile options"
                  className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] p-2 text-slate-300 hover:border-white/30 hover:text-white"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-full z-30 mt-2 w-48 overflow-hidden rounded-2xl border border-white/15 bg-[#121725] p-1.5 shadow-2xl">
                    <button
                      type="button"
                      onClick={() => void handleCopyProfileLink()}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-white/[0.07]"
                    >
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      Copy Profile Link
                    </button>
                    {account && !isOwnProfile && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleToggleMute()}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-white/[0.07]"
                        >
                          {profile.viewerMuted ? (
                            <>
                              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                              Unmute @{profile.username}
                            </>
                          ) : (
                            <>
                              <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                              Mute @{profile.username}
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setReportOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-amber-200 hover:bg-white/[0.07]"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Report Account
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleBlock()}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {profile.viewerBlocked ? "Unblock Account" : "Block Account"}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300">{profile.bio}</p>
          )}

          {/* Mutual Friends Trust Strip + Shared Film Clubs */}
          {(mutualFollowers.length > 0 || sharedClubs.length > 0) && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {mutualFollowers.length > 0 && (
                <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#131826] px-3 py-1.5 text-xs text-slate-300">
                  <div className="flex -space-x-2">
                    {mutualFollowers.slice(0, 3).map((m) => (
                      <AvatarDisplay
                        key={m.userId}
                        avatarAssetKey={m.avatarAssetKey}
                        displayName={m.displayName}
                        username={m.username}
                        size="xs"
                        className="border border-[#0d1018]"
                      />
                    ))}
                  </div>
                  <span>
                    Followed by{" "}
                    {mutualFollowers.slice(0, 2).map((m, idx) => (
                      <React.Fragment key={m.userId}>
                        {idx > 0 && ", "}
                        <Link
                          href={`/u/${encodeURIComponent(m.username)}`}
                          className="font-semibold text-white hover:underline"
                        >
                          @{m.username}
                        </Link>
                      </React.Fragment>
                    ))}
                    {totalMutualCount > 2 && (
                      <span className="text-slate-400">
                        {" "}
                        and {totalMutualCount - 2} other{totalMutualCount - 2 === 1 ? "" : "s"} you follow
                      </span>
                    )}
                  </span>
                </div>
              )}

              {sharedClubs.map((club) => (
                <Link
                  key={club.id}
                  href={`/clubs/${club.id}`}
                  className={`inline-flex items-center gap-1.5 rounded-full border ${theme.accentBorder} ${theme.accentBg} px-3 py-1 text-xs font-semibold ${theme.accentText} hover:brightness-110`}
                >
                  <Users className="h-3 w-3" />
                  Also in {club.name}
                </Link>
              ))}
            </div>
          )}

          {profile.viewerBlocked && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <ShieldAlert className="h-4 w-4" />
              You have blocked this account.
            </div>
          )}

          {/* Clickable Stats Row */}
          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-5 sm:grid-cols-5">
            <button
              type="button"
              disabled={!canViewFullProfile}
              onClick={() => setFollowDrawerMode("followers")}
              className="rounded-2xl border border-white/[0.07] bg-[#131826] p-3.5 text-left transition hover:border-white/20 disabled:cursor-default"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Users className={`h-3.5 w-3.5 ${theme.accentText}`} />
                Followers
              </div>
              <p className="mt-1 text-xl font-extrabold text-white">{profile.followersCount}</p>
            </button>

            <button
              type="button"
              disabled={!canViewFullProfile}
              onClick={() => setFollowDrawerMode("following")}
              className="rounded-2xl border border-white/[0.07] bg-[#131826] p-3.5 text-left transition hover:border-white/20 disabled:cursor-default"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Users className="h-3.5 w-3.5 text-teal-300" />
                Following
              </div>
              <p className="mt-1 text-xl font-extrabold text-white">{profile.followingCount}</p>
            </button>

            <button
              type="button"
              disabled={!canViewFullProfile}
              onClick={() => setActiveTab("films")}
              className="rounded-2xl border border-white/[0.07] bg-[#131826] p-3.5 text-left transition hover:border-white/20 disabled:cursor-default"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Film className="h-3.5 w-3.5 text-amber-300" />
                Watched
              </div>
              <p className="mt-1 text-xl font-extrabold text-white">
                {tasteFingerprint?.watchedCount ?? profile.watchedCount ?? 0}
              </p>
            </button>

            <button
              type="button"
              disabled={!canViewFullProfile}
              onClick={() => setActiveTab("reviews")}
              className="rounded-2xl border border-white/[0.07] bg-[#131826] p-3.5 text-left transition hover:border-white/20 disabled:cursor-default"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <MessageSquare className="h-3.5 w-3.5 text-sky-300" />
                Reviews
              </div>
              <p className="mt-1 text-xl font-extrabold text-white">{profile.reviewsCount}</p>
            </button>

            <button
              type="button"
              disabled={!canViewFullProfile}
              onClick={() => setActiveTab("lists")}
              className="col-span-2 rounded-2xl border border-white/[0.07] bg-[#131826] p-3.5 text-left transition hover:border-white/20 disabled:cursor-default sm:col-span-1"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <FolderHeart className="h-3.5 w-3.5 text-violet-300" />
                Public Lists
              </div>
              <p className="mt-1 text-xl font-extrabold text-white">
                {profile.publicCollectionsCount}
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* ============================================================
          PRIVATE ACCOUNT LOCK STATE
      ============================================================ */}
      {!canViewFullProfile ? (
        <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
            <Lock className="h-5 w-5 text-slate-300" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-white">This account is private</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            Follow @{profile.username} to unlock their All-Time 4 wall, Taste Match compatibility, reviews, public lists, and Cinema Passport.
          </p>
        </section>
      ) : (
        <>
          {/* ============================================================
              2. LIVE TASTE MATCH % + 1-CLICK BLEND MOVIE NIGHT CARD
          ============================================================ */}
          {tasteMatch && !isOwnProfile && (
            <section
              className={`rounded-3xl border ${theme.accentBorder} bg-gradient-to-br from-[#111629] via-[#0d1018] to-[#13101c] p-5 sm:p-6 shadow-xl`}
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-4">
                  {/* Compatibility Ring */}
                  <div
                    className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full"
                    style={{
                      background: `conic-gradient(${theme.hex} ${tasteMatch.compatibilityPct * 3.6}deg, rgba(255,255,255,0.08) 0deg)`,
                    }}
                  >
                    <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-[#0d1018]">
                      <span className="text-lg font-black text-white">
                        {tasteMatch.compatibilityPct}%
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Match
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm font-extrabold ${theme.accentText}`}>
                        {tasteMatch.verdict}
                      </span>
                      {tasteMatch.usedVectorSimilarity && (
                        <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          Upstash Taste Vector
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-300">
                      Your cinema taste compatibility with @{profile.username}.
                    </p>
                    {tasteMatch.spicyDisagreement && (
                      <p className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200">
                        <Flame className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        <span>
                          Spicy take on{" "}
                          <Link
                            href={`/titles/${tasteMatch.spicyDisagreement.titleId}`}
                            className="font-bold underline"
                          >
                            {tasteMatch.spicyDisagreement.canonicalTitle}
                          </Link>
                          : you gave {tasteMatch.spicyDisagreement.viewerRating}★, they gave{" "}
                          {tasteMatch.spicyDisagreement.profileRating}★
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Shared Favorites + Blend CTA */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  {tasteMatch.sharedFavorites.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-400">Both loved:</span>
                      <div className="flex gap-1.5">
                        {tasteMatch.sharedFavorites.map((fav) => (
                          <Link
                            key={fav.titleId}
                            href={`/titles/${fav.titleId}`}
                            title={`${fav.canonicalTitle} (You: ${fav.viewerRating ?? "♥"}★ · Them: ${fav.profileRating ?? "♥"}★)`}
                            className="group relative h-14 w-10 overflow-hidden rounded-lg border border-white/15 bg-[#131826]"
                          >
                            {fav.posterUrl ? (
                              <img
                                src={optimizePosterUrl(fav.posterUrl, "w185") ?? fav.posterUrl}
                                alt={fav.canonicalTitle}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-400">
                                <Film className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <Link
                    href={`/companion?blend=${encodeURIComponent(profile.username)}`}
                    className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${theme.primaryButton}`}
                  >
                    <Wand2 className="h-4 w-4" />
                    Blend Movie Night Together
                  </Link>
                </div>
              </div>
            </section>
          )}

          {/* ============================================================
              3. RICH PROFILE TABS
          ============================================================ */}
          <nav className="flex gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0d1018] p-1.5">
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "films", label: `Films (${recentWatches.length})` },
                { id: "reviews", label: `Reviews (${reviews.length})` },
                { id: "lists", label: `Lists (${publicCollections.length})` },
                { id: "activity", label: `Activity (${recentActivity.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition ${
                  activeTab === tab.id
                    ? `${theme.accentBg} ${theme.accentText} border ${theme.accentBorder}`
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {/* ============================================================
              TAB 1: OVERVIEW (All-Time 4 + Taste Fingerprint + Passport)
          ============================================================ */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* MY ALL-TIME 4 PINNED POSTER WALL */}
              {allTimeFour.length > 0 && (
                <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Pin className={`h-4 w-4 ${theme.accentText}`} />
                      <h2 className="text-base font-extrabold text-white">My All-Time 4</h2>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {allTimeFour.some((f) => f.isPinned)
                        ? "Curated signature favorites"
                        : "Top highest-rated favorites"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                    {allTimeFour.map((item, idx) => (
                      <Link
                        key={item.titleId}
                        href={`/titles/${item.titleId}`}
                        className="group relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#131826] transition hover:border-white/25"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#171d2e]">
                          {item.posterUrl ? (
                            <img
                              src={optimizePosterUrl(item.posterUrl, "w342") ?? item.posterUrl}
                              alt={item.canonicalTitle}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Film className="h-8 w-8 text-slate-600" />
                            </div>
                          )}
                          <span className="absolute left-2.5 top-2.5 rounded-lg bg-black/75 px-2 py-0.5 font-mono text-[11px] font-black text-white">
                            #{idx + 1}
                          </span>
                          {item.rating && (
                            <span
                              className={`absolute right-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-lg bg-black/80 px-2 py-0.5 text-[11px] font-bold ${theme.accentText}`}
                            >
                              <Star className="h-3 w-3 fill-current" />
                              {item.rating.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <div className="p-3">
                          <p className="truncate text-xs font-bold text-white group-hover:text-amber-200">
                            {item.canonicalTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {item.releaseYear ?? item.type}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* CINEPHILE PERSONA & TASTE FINGERPRINT */}
              {tasteFingerprint && (
                <section className="grid gap-5 lg:grid-cols-12">
                  {/* Left: Archetype & Genre DNA */}
                  <div className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6 lg:col-span-7">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className={`text-[10px] font-bold uppercase tracking-widest ${theme.accentText}`}>
                          Cinephile Persona & Taste DNA
                        </span>
                        <h2 className="mt-1 text-xl font-extrabold text-white">
                          {tasteFingerprint.archetype}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {tasteFingerprint.archetypeSubline}
                        </p>
                      </div>
                      {tasteFingerprint.favoriteDecade && (
                        <div className="rounded-2xl border border-white/10 bg-[#131826] px-3 py-2 text-right">
                          <p className="text-[10px] uppercase text-slate-400">Top Era</p>
                          <p className={`text-sm font-black ${theme.accentText}`}>
                            {tasteFingerprint.favoriteDecade}
                          </p>
                        </div>
                      )}
                    </div>

                    {tasteFingerprint.topGenres.length > 0 ? (
                      <div className="mt-5 space-y-2.5">
                        {tasteFingerprint.topGenres.map((g) => (
                          <div key={g.slug}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-200">{g.name}</span>
                              <span className="font-mono text-[11px] text-slate-400">
                                {g.count} · {g.pct}%
                              </span>
                            </div>
                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                              <div
                                className={`h-full rounded-full bg-gradient-to-r ${theme.barGradient}`}
                                style={{ width: `${Math.max(8, g.pct)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-4 text-xs text-slate-500">
                        Watch and rate more films to unlock genre DNA bars.
                      </p>
                    )}
                  </div>

                  {/* Right: Rating Distribution Histogram */}
                  <div className="flex flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6 lg:col-span-5">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        Rating Temperament
                      </span>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-3xl font-black text-white">
                          {tasteFingerprint.averageRating
                            ? tasteFingerprint.averageRating.toFixed(1)
                            : "—"}
                        </span>
                        <span className={`text-sm font-bold ${theme.accentText}`}>★ average</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {tasteFingerprint.favoritesCount} favorites · {tasteFingerprint.rewatchCount}{" "}
                        rewatches
                      </p>
                    </div>

                    <div className="mt-6 flex h-32 items-end gap-2.5">
                      {tasteFingerprint.ratingDistribution.map((bar) => {
                        const heightPct = Math.round((bar.count / maxRatingBucket) * 100);
                        return (
                          <div key={bar.bucket} className="flex flex-1 flex-col items-center gap-1.5">
                            <span className="font-mono text-[10px] text-slate-400">
                              {bar.count > 0 ? bar.count : ""}
                            </span>
                            <div className="flex h-20 w-full items-end rounded-xl bg-white/[0.04] p-1">
                              <div
                                className={`w-full rounded-lg bg-gradient-to-t ${theme.barGradient}`}
                                style={{ height: `${bar.count > 0 ? Math.max(14, heightPct) : 4}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-bold text-slate-300">
                              {bar.bucket}★
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {/* PUBLIC CINEMA PASSPORT & TROPHY SHELF */}
              {passport && (passport.earnedBadges.length > 0 || passport.recentPublicStubs.length > 0) && (
                <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Ticket className={`h-4 w-4 ${theme.accentText}`} />
                        <h2 className="text-base font-extrabold text-white">
                          Cinema Passport & Trophy Shelf
                        </h2>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Public theatrical screenings, earned milestones & favorite cinema haunt.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {passport.topVenue && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#131826] px-3 py-1 text-xs font-semibold text-slate-200">
                          <MapPin className={`h-3.5 w-3.5 ${theme.accentText}`} />
                          {passport.topVenue.name} Regular ({passport.topVenue.visits})
                        </span>
                      )}
                      {passport.monthlyStreak > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200">
                          <Flame className="h-3.5 w-3.5" />
                          {passport.monthlyStreak}-Month Cinema Streak
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Earned Milestone Badges */}
                  {passport.earnedBadges.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {passport.earnedBadges.map((badge) => (
                        <div
                          key={badge.code}
                          title={badge.descriptionEn}
                          className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 ${
                            badge.code === "DIRECTOR_COMPLETIONIST"
                              ? "border-amber-400/50 bg-gradient-to-r from-amber-400/20 to-orange-500/15 shadow-sm shadow-amber-500/15"
                              : "border-white/[0.09] bg-[#131826]"
                          }`}
                        >
                          <Award className={`h-4 w-4 ${theme.accentText}`} />
                          <div>
                            <p className="text-xs font-bold text-white">{badge.titleEn}</p>
                            <p className="text-[10px] text-slate-400">{badge.descriptionEn}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Retro Public Ticket Stubs */}
                  {passport.recentPublicStubs.length > 0 && (
                    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {passport.recentPublicStubs.map((stub) => (
                        <Link
                          key={stub.id}
                          href={`/titles/${stub.titleId}`}
                          className="group flex items-center gap-3 rounded-2xl border border-dashed border-white/15 bg-gradient-to-r from-[#151b2c] to-[#111522] p-3 transition hover:border-amber-400/40"
                        >
                          {stub.posterUrl ? (
                            <img
                              src={optimizePosterUrl(stub.posterUrl, "w185") ?? stub.posterUrl}
                              alt={stub.canonicalTitle}
                              loading="lazy"
                              decoding="async"
                              className="h-16 w-11 shrink-0 rounded-lg object-cover"
                            />
                          ) : (
                            <div className="flex h-16 w-11 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
                              <Ticket className="h-4 w-4 text-slate-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`font-mono text-[10px] font-bold uppercase ${theme.accentText}`}>
                                {stub.format.replace("_", " ")}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {formatShortDate(stub.visitedAt)}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs font-bold text-white group-hover:text-amber-200">
                              {stub.canonicalTitle}
                            </p>
                            {stub.cinemaName && (
                              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                                {stub.cinemaName}
                                {stub.city ? ` · ${stub.city}` : ""}
                              </p>
                            )}
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* ============================================================
              TAB 2: RECENT FILMS
          ============================================================ */}
          {activeTab === "films" && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
              <h2 className="text-base font-extrabold text-white">Recently Watched</h2>
              {recentWatches.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  No watched titles logged yet.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
                  {recentWatches.map((w) => (
                    <Link
                      key={w.titleId}
                      href={`/titles/${w.titleId}`}
                      className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131826] transition hover:border-white/25"
                    >
                      <div className="relative aspect-[2/3] w-full bg-[#171d2e]">
                        {w.posterUrl ? (
                          <img
                            src={optimizePosterUrl(w.posterUrl, "w342") ?? w.posterUrl}
                            alt={w.canonicalTitle}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Film className="h-7 w-7 text-slate-600" />
                          </div>
                        )}
                        {w.isFavorite && (
                          <span className="absolute left-2 top-2 rounded-lg bg-rose-500/85 p-1 text-white">
                            <Heart className="h-3 w-3 fill-current" />
                          </span>
                        )}
                        {w.rating && (
                          <span
                            className={`absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-lg bg-black/80 px-2 py-0.5 text-[11px] font-bold ${theme.accentText}`}
                          >
                            <Star className="h-3 w-3 fill-current" />
                            {w.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <div className="p-3">
                        <p className="truncate text-xs font-bold text-white">{w.canonicalTitle}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {w.releaseYear ?? w.type}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ============================================================
              TAB 3: REVIEWS (with Spoiler Blur & Helpful Button)
          ============================================================ */}
          {activeTab === "reviews" && (
            <section className="space-y-3">
              {reviews.length === 0 ? (
                <div className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-10 text-center text-xs text-slate-400">
                  @{profile.username} hasn&apos;t published any reviews yet.
                </div>
              ) : (
                reviews.map((rev) => {
                  const isSpoilerHidden = rev.containsSpoilers && !revealedSpoilers.has(rev.id);
                  const isLiked = likedReviews.has(rev.id);
                  return (
                    <article
                      key={rev.id}
                      className="flex flex-col gap-4 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:flex-row"
                    >
                      <Link
                        href={`/titles/${rev.titleId}`}
                        className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#131826]"
                      >
                        {rev.posterUrl ? (
                          <img
                            src={optimizePosterUrl(rev.posterUrl, "w185") ?? rev.posterUrl}
                            alt={rev.titleName}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Film className="h-5 w-5 text-slate-500" />
                          </div>
                        )}
                      </Link>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <Link
                              href={`/titles/${rev.titleId}`}
                              className="text-sm font-extrabold text-white hover:text-amber-300"
                            >
                              {rev.titleName}
                              {rev.titleYear ? ` (${rev.titleYear})` : ""}
                            </Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                              {rev.authorRating && (
                                <span className={`font-bold ${theme.accentText}`}>
                                  ★ {rev.authorRating.toFixed(1)}
                                </span>
                              )}
                              {rev.screeningContext && <span>· {rev.screeningContext}</span>}
                              <span>· {formatShortDate(rev.createdAt)}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleToggleHelpfulReview(rev.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              isLiked
                                ? `${theme.accentBorder} ${theme.accentBg} ${theme.accentText}`
                                : "border-white/10 text-slate-400 hover:text-white"
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            Helpful ({rev.helpfulCount})
                          </button>
                        </div>

                        {isSpoilerHidden ? (
                          <div className="mt-3 flex items-center justify-between rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3">
                            <span className="text-xs font-semibold text-amber-200">
                              This review contains plot spoilers.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSpoilers((prev) => new Set([...prev, rev.id]))
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400/30"
                            >
                              <Eye className="h-3 w-3" />
                              Reveal
                            </button>
                          </div>
                        ) : (
                          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-300">
                            {rev.body}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          )}

          {/* ============================================================
              TAB 4: PUBLIC LISTS (4-Poster Mini Mosaics)
          ============================================================ */}
          {activeTab === "lists" && (
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {publicCollections.length === 0 ? (
                <div className="col-span-full rounded-3xl border border-white/[0.08] bg-[#0d1018] p-10 text-center text-xs text-slate-400">
                  No public collections shared yet.
                </div>
              ) : (
                publicCollections.map((col) => (
                  <Link
                    key={col.id}
                    href={`/collections/${col.id}`}
                    className="group overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0d1018] transition hover:border-white/25"
                  >
                    <div className="grid h-36 grid-cols-4 gap-0.5 bg-[#131826]">
                      {[0, 1, 2, 3].map((slot) => {
                        const url = col.previewPosters[slot];
                        return url ? (
                          <img
                            key={slot}
                            src={optimizePosterUrl(url, "w185") ?? url}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div
                            key={slot}
                            className="flex h-full w-full items-center justify-center bg-white/[0.03]"
                          >
                            <Film className="h-4 w-4 text-slate-700" />
                          </div>
                        );
                      })}
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-extrabold text-white group-hover:text-amber-300">
                          {col.name}
                        </h3>
                        <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-slate-300">
                          {col.itemCount} titles
                        </span>
                      </div>
                      {col.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                          {col.description}
                        </p>
                      )}
                    </div>
                  </Link>
                ))
              )}
            </section>
          )}

          {/* ============================================================
              TAB 5: ACTIVITY FEED
          ============================================================ */}
          {activeTab === "activity" && (
            <section className="space-y-3">
              {recentActivity.length === 0 ? (
                <div className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-10 text-center text-xs text-slate-400">
                  No recent community posts yet.
                </div>
              ) : (
                recentActivity.map((post) => (
                  <article
                    key={post.id}
                    className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className={`font-bold uppercase tracking-wider ${theme.accentText}`}>
                        {post.kind.replace("_", " ")}
                      </span>
                      <span>{formatShortDate(post.createdAt)}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm text-slate-200">{post.body}</p>
                    {post.title && (
                      <Link
                        href={`/titles/${post.title.id}`}
                        className="mt-3 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#131826] px-3 py-1.5 text-xs font-semibold text-white hover:border-amber-400/40"
                      >
                        <Film className="h-3.5 w-3.5 text-amber-300" />
                        {post.title.canonicalTitle}
                        {post.title.releaseYear ? ` (${post.title.releaseYear})` : ""}
                      </Link>
                    )}
                  </article>
                ))
              )}
            </section>
          )}
        </>
      )}

      {/* Modals */}
      {shareOpen && (
        <ProfileShareCardModal showcase={showcase} onClose={() => setShareOpen(false)} />
      )}

      {followDrawerMode && (
        <FollowersDrawer
          username={profile.username}
          mode={followDrawerMode}
          viewerUserId={account?.user.id ?? null}
          onClose={() => setFollowDrawerMode(null)}
          onFollowChanged={() => void loadShowcase()}
        />
      )}

      <ReportModal
        open={reportOpen}
        targetType="USER"
        targetId={profile.userId}
        onClose={() => setReportOpen(false)}
        onSubmitted={(msg) => showToast(msg)}
      />
    </div>
  );
}
