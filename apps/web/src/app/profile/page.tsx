"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Award,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  Edit3,
  ExternalLink,
  Film,
  Flame,
  FolderHeart,
  Globe,
  Heart,
  Lock,
  LogOut,
  MapPin,
  Save,
  Settings,
  Shield,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Tv,
  Unlock,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AvatarDisplay } from "@/components/profile/profile-theme";
import { PublicProfileStudio } from "@/components/profile/public-profile-studio";
import { apiRequest, formatMinorCurrency, optimizePosterUrl } from "@/lib/api-client";

type ProfileTab = "overview" | "watchlist" | "diary" | "milestones" | "settings";

interface PublicProfileData {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  isPrivate: boolean;
  followersCount: number;
  followingCount: number;
  publicCollectionsCount: number;
  reviewsCount: number;
}

interface WatchHistoryStatsData {
  totalEntries: number;
  byStatus: Record<string, number>;
  favoritesCount: number;
  totalRewatches: number;
  ratedCount: number;
  averageRating: number | null;
  distinctCountries: string[];
  completedSeriesCount: number;
  watchedByYear: Array<{ year: number; count: number }>;
}

interface WatchHistoryItem {
  id: string;
  titleId: string;
  status: "WATCH_LATER" | "WATCHING" | "WATCHED" | "DROPPED" | "REWATCH";
  isFavorite: boolean;
  rewatchCount: number;
  watchedAt: string | null;
  notes: string | null;
  rating: { score: number } | null;
  title: {
    id: string;
    type: "MOVIE" | "SERIES";
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  updatedAt: string;
}

interface DiaryStatsData {
  totalVisits: number;
  distinctFilms: number;
  distinctCinemas: number;
  mostVisitedVenue: { name: string; city: string | null; visits: number } | null;
  favoriteGenres: Array<{ slug: string; name: string; count: number }>;
  spendingByCurrency: Array<{ currencyCode: string; totalMinor: number; visitCount: number }>;
  visitsByYear: Array<{ year: number; count: number }>;
}

interface DiaryVisitItem {
  id: string;
  titleId: string;
  watchedAt: string;
  format: string | null;
  seatLabel: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  cinema: { name: string; city: string | null } | null;
  title: { id: string; canonicalTitle: string; posterUrl: string | null; releaseYear: number | null } | null;
}

interface CollectionItemSummary {
  id: string;
  name: string;
  description: string | null;
  visibility: string;
  itemCount?: number;
}

interface MilestoneBadgeDto {
  code: string;
  titleEn: string;
  titleKa: string;
  descriptionEn: string;
  descriptionKa: string;
  earned: boolean;
  progress: number;
  target: number;
}

interface MilestonesData {
  currentMonthlyStreak: number;
  earnedCount: number;
  badges: MilestoneBadgeDto[];
}

interface BillingData {
  subscription: {
    tier: string;
    status: string;
  };
  plan: {
    name: string;
    description: string;
  };
  entitlements: Array<{ key: string; enabled: boolean }>;
}

const STREAMING_SERVICES = [
  { key: "netflix", label: "Netflix" },
  { key: "apple_tv_plus", label: "Apple TV+" },
  { key: "max", label: "Max" },
  { key: "disney_plus", label: "Disney+" },
  { key: "amazon_prime_video", label: "Prime Video" },
  { key: "mubi", label: "MUBI" },
  { key: "criterion_channel", label: "Criterion" },
  { key: "hulu", label: "Hulu" },
  { key: "paramount_plus", label: "Paramount+" },
];

const VISIBILITY_OPTIONS = [
  { value: "PRIVATE", label: "Private (Only me)" },
  { value: "FRIENDS", label: "Friends only" },
  { value: "UNLISTED", label: "Unlisted link" },
  { value: "PUBLIC", label: "Public" },
];

function ProfilePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { account, loading: authLoading, locale, setLocale, setCountry, refresh, logout } =
    useAuth();

  const initialTab = (searchParams.get("tab") as ProfileTab | null) ?? "overview";
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    ["overview", "watchlist", "diary", "milestones", "settings"].includes(initialTab)
      ? initialTab
      : "overview",
  );

  // Loaded profile data
  const [loadingData, setLoadingData] = useState(true);
  const [socialProfile, setSocialProfile] = useState<PublicProfileData | null>(null);
  const [watchStats, setWatchStats] = useState<WatchHistoryStatsData | null>(null);
  const [watchItems, setWatchItems] = useState<WatchHistoryItem[]>([]);
  const [diaryStats, setDiaryStats] = useState<DiaryStatsData | null>(null);
  const [recentVisits, setRecentVisits] = useState<DiaryVisitItem[]>([]);
  const [collections, setCollections] = useState<CollectionItemSummary[]>([]);
  const [milestones, setMilestones] = useState<MilestonesData | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);

  // Watchlist sub-filter
  const [libraryFilter, setLibraryFilter] = useState<"ALL" | "WATCH_LATER" | "WATCHED" | "FAVORITES">(
    "ALL",
  );
  const [busyTitleId, setBusyTitleId] = useState<string | null>(null);

  // Edit profile form state
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);

  // Edit preferences form state
  const [prefLocale, setPrefLocale] = useState("en");
  const [prefCountry, setPrefCountry] = useState("GE");
  const [prefCurrency, setPrefCurrency] = useState("GEL");
  const [prefTimezone, setPrefTimezone] = useState("Asia/Tbilisi");
  const [prefVisibility, setPrefVisibility] = useState("PRIVATE");
  const [allowAiDiary, setAllowAiDiary] = useState(false);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [exportingKind, setExportingKind] = useState<"history" | "diary" | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const settingsPanelRef = useRef<HTMLDivElement | null>(null);

  const scrollToSettings = useCallback(() => {
    window.setTimeout(() => {
      settingsPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }, []);

  // Keep tab synced with query param
  useEffect(() => {
    const tParam = searchParams.get("tab") as ProfileTab | null;
    if (tParam && ["overview", "watchlist", "diary", "milestones", "settings"].includes(tParam)) {
      setActiveTab(tParam);
      if (tParam === "settings") {
        scrollToSettings();
      }
    }
  }, [searchParams, scrollToSettings]);

  // Populate edit forms when account loads
  useEffect(() => {
    if (!account) return;
    setDisplayName(account.profile.displayName);
    setBio(account.profile.bio ?? "");
    setIsPrivate(account.profile.isPrivate);
    setPrefLocale(account.preference.locale);
    setPrefCountry(account.preference.countryCode);
    setPrefCurrency(account.preference.currencyCode);
    setPrefTimezone(account.preference.timezone);
    setPrefVisibility(account.preference.defaultDiaryVisibility);
    setAllowAiDiary(account.preference.allowAiDiaryUsage);
    setSelectedServices(account.preference.selectedStreamingServices ?? []);
  }, [account]);

  const showToast = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const loadAllProfileData = useCallback(async () => {
    if (!account) return;
    setLoadingData(true);
    try {
      const [
        socialRes,
        wStatsRes,
        wItemsRes,
        dStatsRes,
        visitsRes,
        colRes,
        mileRes,
        billRes,
      ] = await Promise.all([
        apiRequest<PublicProfileData>(
          `/v1/social/profiles/${encodeURIComponent(account.profile.username)}`,
        ).catch(() => null),
        apiRequest<WatchHistoryStatsData>("/v1/me/watch-history/stats").catch(() => null),
        apiRequest<{ items: WatchHistoryItem[] }>("/v1/me/watch-history?limit=100").catch(
          () => null,
        ),
        apiRequest<DiaryStatsData>("/v1/cinema-visits/stats").catch(() => null),
        apiRequest<{ items: DiaryVisitItem[] }>("/v1/cinema-visits?limit=12").catch(() => null),
        apiRequest<{ items: CollectionItemSummary[] }>("/v1/collections?limit=12").catch(
          () => null,
        ),
        apiRequest<MilestonesData>("/v1/me/milestones").catch(() => null),
        apiRequest<BillingData>("/v1/billing/me").catch(() => null),
      ]);

      if (socialRes) setSocialProfile(socialRes);
      if (wStatsRes) setWatchStats(wStatsRes);
      if (wItemsRes?.items) setWatchItems(wItemsRes.items);
      if (dStatsRes) setDiaryStats(dStatsRes);
      if (visitsRes?.items) setRecentVisits(visitsRes.items);
      if (colRes?.items) setCollections(colRes.items);
      if (mileRes) setMilestones(mileRes);
      if (billRes) setBilling(billRes);
    } finally {
      setLoadingData(false);
    }
  }, [account]);

  useEffect(() => {
    if (account) {
      void loadAllProfileData();
    } else if (!authLoading) {
      setLoadingData(false);
    }
  }, [account, authLoading, loadAllProfileData]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      showToast("err", "Display name cannot be empty.");
      return;
    }
    setSavingProfile(true);
    try {
      await apiRequest("/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify({
          displayName: displayName.trim(),
          bio: bio.trim() ? bio.trim() : null,
          isPrivate,
        }),
      });
      await refresh();
      showToast("ok", "Profile updated!");
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await apiRequest("/v1/me/preferences", {
        method: "PATCH",
        body: JSON.stringify({
          locale: prefLocale,
          countryCode: prefCountry,
          currencyCode: prefCurrency,
          timezone: prefTimezone,
          defaultDiaryVisibility: prefVisibility,
          allowAiDiaryUsage: allowAiDiary,
          selectedStreamingServices: selectedServices,
        }),
      });
      if (prefLocale === "en" || prefLocale === "ka") setLocale(prefLocale);
      setCountry(prefCountry);
      await refresh();
      showToast("ok", "Preferences & privacy saved!");
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to save preferences");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleMarkWatched = async (titleId: string) => {
    setBusyTitleId(titleId);
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCHED", watchedAt: new Date().toISOString() }),
      });
      showToast("ok", "Marked as watched!");
      await loadAllProfileData();
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyTitleId(null);
    }
  };

  const handleRemoveWatchItem = async (titleId: string) => {
    setBusyTitleId(titleId);
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, { method: "DELETE" });
      setWatchItems((prev) => prev.filter((item) => item.titleId !== titleId));
      showToast("ok", "Removed from library");
      await loadAllProfileData();
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to remove");
    } finally {
      setBusyTitleId(null);
    }
  };

  const handleExportJson = async (kind: "history" | "diary") => {
    setExportingKind(kind);
    try {
      const endpoint = kind === "history" ? "/v1/me/watch-history/export" : "/v1/cinema-visits/export";
      const data = await apiRequest<unknown>(endpoint);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        kind === "history" ? "cinebridge-watch-history.json" : "cinebridge-cinema-diary.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("ok", `Exported ${kind === "history" ? "Watch History" : "Cinema Diary"} JSON`);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Export failed");
    } finally {
      setExportingKind(null);
    }
  };

  const handleCopyPublicLink = () => {
    if (!account || typeof window === "undefined") return;
    const url = `${window.location.origin}/u/${account.profile.username}`;
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const switchTab = (tab: ProfileTab, scrollIntoSection = false) => {
    setActiveTab(tab);
    router.replace(tab === "overview" ? "/profile" : `/profile?tab=${tab}`, { scroll: false });
    if (scrollIntoSection && tab === "settings") {
      scrollToSettings();
    }
  };

  const librarySuggestions = useMemo(
    () =>
      watchItems
        .filter((w) => w.title)
        .map((w) => ({
          id: w.title!.id,
          canonicalTitle: w.title!.canonicalTitle,
          releaseYear: w.title!.releaseYear,
          posterUrl: w.title!.posterUrl,
        })),
    [watchItems],
  );

  const pinnedFavoriteIds = useMemo(
    () => account?.profile.pinnedFavoriteTitleIds ?? [],
    [account?.profile.pinnedFavoriteTitleIds],
  );

  const filteredWatchItems = useMemo(() => {
    if (libraryFilter === "WATCH_LATER") {
      return watchItems.filter((i) => i.status === "WATCH_LATER");
    }
    if (libraryFilter === "WATCHED") {
      return watchItems.filter((i) => i.status === "WATCHED" || i.status === "REWATCH");
    }
    if (libraryFilter === "FAVORITES") {
      return watchItems.filter((i) => i.isFavorite);
    }
    return watchItems;
  }, [watchItems, libraryFilter]);

  if (authLoading) {
    return (
      <div className="space-y-6">
        <div className="h-56 w-full rounded-3xl cb-shimmer" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-2xl cb-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-white/[0.1] bg-[#0e121c] p-10 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
          <Users className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-white">Your CineBridge Profile</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to track watched films, curate your watchlist, view cinema diary stats, unlock
          milestones, and manage privacy preferences.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/login"
            className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20"
          >
            Create account
          </Link>
        </div>
      </div>
    );
  }

  const memberSince = new Date(account.user.createdAt).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
  const watchedCount = (watchStats?.byStatus?.WATCHED ?? 0) + (watchStats?.byStatus?.REWATCH ?? 0);
  const watchlistCount = watchStats?.byStatus?.WATCH_LATER ?? 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium shadow-2xl ${
            toast.kind === "ok"
              ? "border-emerald-400/40 bg-[#0d1c19] text-emerald-100"
              : "border-rose-400/40 bg-[#230e15] text-rose-100"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast.text}
        </div>
      )}

      {/* Cinematic Profile Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0d1018] shadow-2xl shadow-black/50">
        {/* Decorative Atmospheric Header Art */}
        <div className="relative h-32 w-full overflow-hidden bg-gradient-to-r from-[#1a1524] via-[#13192c] to-[#1a130b] sm:h-40">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(245,184,65,0.22),transparent_48%),radial-gradient(circle_at_85%_20%,rgba(56,189,248,0.16),transparent_45%)]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d1018] via-transparent to-transparent" />
        </div>

        <div className="relative px-6 pb-6 sm:px-8 sm:pb-8">
          <div className="-mt-14 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              {/* Avatar (Photo, Cinema Preset, or Monogram) */}
              <AvatarDisplay
                avatarAssetKey={account.profile.avatarAssetKey}
                displayName={account.profile.displayName}
                username={account.profile.username}
                size="xl"
                className="shrink-0 border-4 border-[#0d1018] shadow-2xl shadow-amber-500/30 ring-1 ring-amber-300/40"
              />

              <div className="space-y-1.5 pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                    {account.profile.displayName}
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-200">
                    <Crown className="h-3 w-3" />
                    {billing?.subscription.tier ?? "FREE"}
                  </span>
                  {account.user.role !== "USER" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-200">
                      <Shield className="h-3 w-3" />
                      {account.user.role}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      account.profile.isPrivate
                        ? "border-slate-600 bg-slate-800/80 text-slate-300"
                        : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    }`}
                  >
                    {account.profile.isPrivate ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Unlock className="h-3 w-3" />
                    )}
                    {account.profile.isPrivate ? "Private" : "Public"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  <span className="font-mono text-amber-300/90">@{account.profile.username}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Joined {memberSince}
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Globe className="h-3 w-3" />
                    {account.preference.countryCode} ({account.preference.currencyCode})
                  </span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200"
              >
                {copiedLink ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedLink ? "Copied Link!" : "Share Profile"}
              </button>
              <Link
                href={`/u/${account.profile.username}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/25 hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Public View
              </Link>
              <button
                type="button"
                onClick={() => switchTab("settings", true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            </div>
          </div>

          {/* Bio + Social Counts Row */}
          <div className="mt-5 flex flex-col justify-between gap-4 border-t border-white/[0.07] pt-5 sm:flex-row sm:items-center">
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
              {account.profile.bio ? (
                account.profile.bio
              ) : (
                <span className="italic text-slate-500">
                  No bio yet — tell fellow cinephiles about your favorite directors, genres, or
                  local cinema memories.
                </span>
              )}
            </p>

            <div className="flex shrink-0 flex-wrap items-center gap-5 text-xs">
              <div>
                <span className="text-base font-bold text-white">
                  {socialProfile?.followersCount ?? 0}
                </span>{" "}
                <span className="text-slate-400">Followers</span>
              </div>
              <div>
                <span className="text-base font-bold text-white">
                  {socialProfile?.followingCount ?? 0}
                </span>{" "}
                <span className="text-slate-400">Following</span>
              </div>
              <div>
                <span className="text-base font-bold text-white">
                  {socialProfile?.reviewsCount ?? 0}
                </span>{" "}
                <span className="text-slate-400">Reviews</span>
              </div>
              <div>
                <span className="text-base font-bold text-white">{collections.length}</span>{" "}
                <span className="text-slate-400">Collections</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Card Cinema Metrics Strip */}
      <section aria-label="Cinema statistics" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <MetricCard
          icon={<Film className="h-4.5 w-4.5 text-amber-300" />}
          label="Titles Watched"
          value={loadingData ? "…" : String(watchedCount)}
          sub={
            watchStats?.averageRating
              ? `Avg ${watchStats.averageRating.toFixed(1)}★ · ${watchStats.favoritesCount} favorites`
              : `${watchStats?.favoritesCount ?? 0} favorites`
          }
          accent="from-amber-500/15 to-transparent border-amber-400/20"
        />
        <MetricCard
          icon={<Bookmark className="h-4.5 w-4.5 text-teal-300" />}
          label="Watchlist Queue"
          value={loadingData ? "…" : String(watchlistCount)}
          sub={`${watchStats?.totalEntries ?? 0} total library entries`}
          accent="from-teal-500/15 to-transparent border-teal-400/20"
        />
        <MetricCard
          icon={<Ticket className="h-4.5 w-4.5 text-violet-300" />}
          label="Cinema Visits"
          value={loadingData ? "…" : String(diaryStats?.totalVisits ?? 0)}
          sub={
            diaryStats?.mostVisitedVenue
              ? `Top: ${diaryStats.mostVisitedVenue.name}`
              : `${diaryStats?.distinctCinemas ?? 0} theaters visited`
          }
          accent="from-violet-500/15 to-transparent border-violet-400/20"
        />
        <MetricCard
          icon={<Award className="h-4.5 w-4.5 text-rose-300" />}
          label="Badges & Streak"
          value={loadingData ? "…" : `${milestones?.earnedCount ?? 0} earned`}
          sub={`${milestones?.currentMonthlyStreak ?? 0}-mo streak · ${watchStats?.distinctCountries.length ?? 0} countries`}
          accent="from-rose-500/15 to-transparent border-rose-400/20"
        />
      </section>

      {/* Tab Navigation Bar */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0d1018]/90 p-1.5 no-scrollbar"
      >
        {(
          [
            { id: "overview", label: "Overview", icon: Sparkles },
            { id: "watchlist", label: `Library & Watchlist (${watchItems.length})`, icon: Bookmark },
            { id: "diary", label: `Cinema Diary (${diaryStats?.totalVisits ?? 0})`, icon: Ticket },
            { id: "milestones", label: "Milestones", icon: Award },
            { id: "settings", label: "Edit Profile & Settings", icon: Settings },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-md shadow-amber-500/20"
                  : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left 2 cols: Recent Library Posters + Curated Collections */}
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white">Recent Watchlist &amp; Activity</h2>
                <button
                  type="button"
                  onClick={() => switchTab("watchlist")}
                  className="text-xs font-semibold text-amber-300 hover:text-amber-200"
                >
                  View all →
                </button>
              </div>

              {watchItems.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
                  <p className="text-sm font-medium text-slate-200">Your library is fresh!</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Bookmark movies from Discover to build your personal watchlist and cinema history.
                  </p>
                  <Link
                    href="/"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950"
                  >
                    Explore 900+ Titles
                  </Link>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {watchItems.slice(0, 8).map((entry) => (
                    <Link
                      key={entry.id}
                      href={`/titles/${entry.titleId}`}
                      className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#131826] transition hover:-translate-y-0.5 hover:border-amber-400/45"
                    >
                      <div className="relative aspect-[2/3] w-full bg-slate-900">
                        {entry.title?.posterUrl ? (
                          <img
                            src={optimizePosterUrl(entry.title.posterUrl, "w342") ?? entry.title.posterUrl}
                            alt={entry.title.canonicalTitle}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            {entry.title?.type === "SERIES" ? (
                              <Tv className="h-7 w-7" />
                            ) : (
                              <Film className="h-7 w-7" />
                            )}
                          </div>
                        )}
                        <span className="absolute left-2 top-2 rounded-full bg-[#06070b]/85 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                          {entry.status === "WATCH_LATER" ? "Watchlist" : entry.status}
                        </span>
                        {entry.isFavorite && (
                          <span className="absolute right-2 top-2 rounded-full bg-rose-500/80 p-1 text-white">
                            <Heart className="h-2.5 w-2.5 fill-current" />
                          </span>
                        )}
                      </div>
                      <div className="p-2.5">
                        <p className="line-clamp-1 text-xs font-semibold text-white group-hover:text-amber-300">
                          {entry.title?.canonicalTitle ?? "Untitled"}
                        </p>
                        <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{entry.title?.releaseYear ?? "—"}</span>
                          {entry.rating && (
                            <span className="inline-flex items-center gap-0.5 text-amber-300">
                              <Star className="h-2.5 w-2.5 fill-current" />
                              {entry.rating.score}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Collections Card */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-base font-bold text-white">
                  <FolderHeart className="h-4 w-4 text-amber-300" />
                  My Collections
                </h2>
                <Link
                  href="/collections"
                  className="text-xs font-semibold text-amber-300 hover:text-amber-200"
                >
                  Manage →
                </Link>
              </div>
              {collections.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">
                  No collections created yet. Group films by director, mood, or watch challenges in{" "}
                  <Link href="/collections" className="text-amber-300 underline">
                    Collections
                  </Link>
                  .
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {collections.slice(0, 4).map((col) => (
                    <Link
                      key={col.id}
                      href={`/collections/${col.id}`}
                      className="rounded-2xl border border-white/[0.08] bg-[#131826] p-4 transition hover:border-amber-400/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-semibold text-white">{col.name}</h3>
                        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-slate-300">
                          {col.visibility}
                        </span>
                      </div>
                      {col.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-400">{col.description}</p>
                      )}
                      <p className="mt-2 text-[11px] font-medium text-amber-300">
                        {col.itemCount ?? 0} items
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Col: Cinema Passport, Streaming Services & Plan */}
          <div className="space-y-6">
            {/* World Cinema Passport */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-white">
                <Globe className="h-4 w-4 text-teal-300" />
                World Cinema Passport
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Countries represented across your watched titles:
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(watchStats?.distinctCountries ?? []).length > 0 ? (
                  watchStats!.distinctCountries.map((cc) => (
                    <span
                      key={cc}
                      className="rounded-lg border border-teal-400/25 bg-teal-400/10 px-2.5 py-1 font-mono text-xs font-semibold text-teal-200"
                    >
                      {cc}
                    </span>
                  ))
                ) : (
                  <span className="text-xs italic text-slate-500">
                    Log watched films to stamp your passport.
                  </span>
                )}
              </div>

              {(diaryStats?.favoriteGenres ?? []).length > 0 && (
                <div className="mt-5 border-t border-white/[0.07] pt-4">
                  <p className="text-xs font-semibold text-slate-300">Top Cinema Genres</p>
                  <div className="mt-2.5 space-y-2">
                    {diaryStats!.favoriteGenres.slice(0, 4).map((g) => (
                      <div key={g.slug} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300">{g.name}</span>
                          <span className="font-mono text-amber-300">{g.count}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400"
                            style={{
                              width: `${Math.min(100, Math.max(15, (g.count / Math.max(1, diaryStats!.totalVisits)) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Membership & Streaming */}
            <section className="rounded-3xl border border-amber-400/20 bg-gradient-to-br from-amber-500/10 via-[#0d1018] to-[#0d1018] p-5">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-sm font-bold text-white">
                  <Crown className="h-4 w-4 text-amber-300" />
                  Membership
                </h2>
                <Link
                  href="/billing"
                  className="text-xs font-semibold text-amber-300 hover:text-amber-200"
                >
                  Upgrade →
                </Link>
              </div>
              <p className="mt-2 text-lg font-bold text-white">
                {billing?.plan.name ?? "CineBridge Free"}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                {billing?.plan.description ??
                  "Full discovery catalog, personal library, and private cinema diary."}
              </p>

              <div className="mt-4 border-t border-white/[0.07] pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Streaming Services</span>
                  <button
                    type="button"
                    onClick={() => switchTab("settings")}
                    className="text-amber-300 hover:underline"
                  >
                    Edit
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {account.preference.selectedStreamingServices.length > 0 ? (
                    account.preference.selectedStreamingServices.map((svc) => (
                      <span
                        key={svc}
                        className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[11px] font-medium text-slate-200"
                      >
                        {STREAMING_SERVICES.find((s) => s.key === svc)?.label ?? svc}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-500">None selected yet</span>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: WATCHLIST & LIBRARY */}
      {activeTab === "watchlist" && (
        <section className="space-y-4 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: `All (${watchItems.length})` },
                  { id: "WATCH_LATER", label: `Watchlist (${watchlistCount})` },
                  { id: "WATCHED", label: `Watched (${watchedCount})` },
                  {
                    id: "FAVORITES",
                    label: `Favorites (${watchStats?.favoritesCount ?? 0})`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setLibraryFilter(pill.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    libraryFilter === pill.id
                      ? "border-amber-400 bg-amber-400/20 text-amber-200"
                      : "border-white/10 bg-[#141926] text-slate-300 hover:text-white"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <Link
              href="/library"
              className="text-xs font-semibold text-amber-300 hover:text-amber-200"
            >
              Open Full Library →
            </Link>
          </div>

          {filteredWatchItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center">
              <p className="text-sm font-medium text-slate-200">No entries in this view yet.</p>
              <Link
                href="/"
                className="mt-3 inline-flex rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                Browse Discover
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredWatchItems.map((entry) => (
                <div
                  key={entry.id}
                  className="flex gap-3.5 rounded-2xl border border-white/[0.08] bg-[#131826] p-3 transition hover:border-amber-400/35"
                >
                  <Link
                    href={`/titles/${entry.titleId}`}
                    className="aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-xl bg-slate-900"
                  >
                    {entry.title?.posterUrl ? (
                      <img
                        src={optimizePosterUrl(entry.title.posterUrl, "w185") ?? entry.title.posterUrl}
                        alt={entry.title.canonicalTitle}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Film className="h-6 w-6" />
                      </div>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col justify-between">
                    <div>
                      <Link
                        href={`/titles/${entry.titleId}`}
                        className="line-clamp-1 text-sm font-bold text-white hover:text-amber-300"
                      >
                        {entry.title?.canonicalTitle ?? "Title"}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {entry.title?.releaseYear ?? "—"} ·{" "}
                        {entry.status === "WATCH_LATER" ? "Watchlist" : entry.status}
                      </p>
                      {entry.rating && (
                        <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                          <Star className="h-3 w-3 fill-current" />
                          {entry.rating.score} / 5
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      {entry.status === "WATCH_LATER" && (
                        <button
                          type="button"
                          disabled={busyTitleId === entry.titleId}
                          onClick={() => void handleMarkWatched(entry.titleId)}
                          className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Mark Watched
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyTitleId === entry.titleId}
                        onClick={() => void handleRemoveWatchItem(entry.titleId)}
                        aria-label="Remove from library"
                        className="ml-auto rounded-lg border border-white/10 p-1.5 text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CINEMA DIARY */}
      {activeTab === "diary" && (
        <section className="space-y-5 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Cinema Visit Memories</h2>
              <p className="text-xs text-slate-400">
                Private by default — your ticket photos and visit notes stay under your control.
              </p>
            </div>
            <Link
              href="/diary"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950"
            >
              <Ticket className="h-3.5 w-3.5" />
              Open Full Cinema Diary
            </Link>
          </div>

          {(diaryStats?.spendingByCurrency ?? []).length > 0 && (
            <div className="flex flex-wrap gap-3">
              {diaryStats!.spendingByCurrency.map((s) => (
                <div
                  key={s.currencyCode}
                  className="rounded-2xl border border-white/[0.08] bg-[#131826] px-4 py-2.5 text-xs"
                >
                  <span className="text-slate-400">Cinema spend ({s.visitCount} visits): </span>
                  <strong className="font-bold text-amber-300">
                    {formatMinorCurrency(s.totalMinor, s.currencyCode)}
                  </strong>
                </div>
              ))}
            </div>
          )}

          {recentVisits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center">
              <p className="text-sm font-medium text-slate-200">No cinema visits logged yet.</p>
              <p className="mt-1 text-xs text-slate-400">
                Record your theater seat, IMAX/Dolby format, ticket price, and memories in the
                Cinema Diary.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {recentVisits.map((visit) => (
                <div
                  key={visit.id}
                  className="flex gap-3.5 rounded-2xl border border-white/[0.08] bg-[#131826] p-4"
                >
                  <div className="aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                    {visit.title?.posterUrl ? (
                      <img
                        src={optimizePosterUrl(visit.title.posterUrl, "w185") ?? visit.title.posterUrl}
                        alt={visit.title.canonicalTitle}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Ticket className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-white">
                      {visit.title?.canonicalTitle ?? "Cinema Visit"}
                    </h3>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-amber-300">
                      <MapPin className="h-3 w-3" />
                      {visit.cinema?.name ?? "Cinema Venue"}
                      {visit.cinema?.city ? `, ${visit.cinema.city}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {new Date(visit.watchedAt).toLocaleDateString()}
                      {visit.format ? ` · ${visit.format}` : ""}
                      {visit.seatLabel ? ` · Seat ${visit.seatLabel}` : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: MILESTONES */}
      {activeTab === "milestones" && (
        <section className="space-y-5 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">Optional Cinema Milestones</h2>
              <p className="text-xs text-slate-400">
                Calm, non-spammy badges celebrating your personal film journey.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
              <Flame className="h-3.5 w-3.5" />
              {milestones?.currentMonthlyStreak ?? 0}-month streak
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(milestones?.badges ?? []).map((badge) => {
              const pct = Math.min(100, Math.round((badge.progress / Math.max(1, badge.target)) * 100));
              return (
                <div
                  key={badge.code}
                  className={`rounded-2xl border p-4 transition ${
                    badge.earned
                      ? "border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-[#131826] to-[#131826]"
                      : "border-white/[0.08] bg-[#131826]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      {locale === "ka" ? badge.titleKa : badge.titleEn}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        badge.earned
                          ? "bg-emerald-400/20 text-emerald-200"
                          : "bg-white/[0.07] text-slate-400"
                      }`}
                    >
                      {badge.earned ? "Earned" : `${badge.progress}/${badge.target}`}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">
                    {locale === "ka" ? badge.descriptionKa : badge.descriptionEn}
                  </p>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`h-full rounded-full ${
                        badge.earned
                          ? "bg-gradient-to-r from-emerald-400 to-teal-300"
                          : "bg-gradient-to-r from-amber-400 to-orange-400"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 5: EDIT PROFILE & SETTINGS */}
      {activeTab === "settings" && (
        <div ref={settingsPanelRef} id="profile-settings" className="scroll-mt-24 space-y-6">
          <PublicProfileStudio
            username={account.profile.username}
            displayName={account.profile.displayName}
            initialAvatarAssetKey={account.profile.avatarAssetKey}
            initialBannerAssetKey={account.profile.bannerAssetKey ?? null}
            initialAccentTheme={account.profile.accentTheme ?? "amber"}
            initialPinnedIds={pinnedFavoriteIds}
            initialShowPassportPublicly={account.profile.showPassportPublicly ?? true}
            librarySuggestions={librarySuggestions}
            onSaved={async () => {
              await refresh();
              await loadAllProfileData();
            }}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Profile Identity Form */}
          <form
            onSubmit={handleSaveProfile}
            className="space-y-4 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-6"
          >
            <div>
              <h2 className="text-base font-bold text-white">Profile Identity</h2>
              <p className="text-xs text-slate-400">
                Customize how you appear across CineBridge reviews, clubs, and shared collections.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-display-name" className="text-xs font-semibold text-slate-300">
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#141926] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="profile-bio" className="text-xs font-semibold text-slate-300">
                  Bio
                </label>
                <span className="text-[11px] text-slate-500">{bio.length} / 500</span>
              </div>
              <textarea
                id="profile-bio"
                rows={4}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Favorite films, directors, cinema formats, or what you're watching..."
                className="w-full rounded-xl border border-white/10 bg-[#141926] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#131826] p-3.5">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-400"
              />
              <div>
                <p className="text-xs font-semibold text-white">Private Profile</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Hide your public profile details from non-followers while keeping your personal
                  library and diary accessible to you.
                </p>
              </div>
            </label>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </form>

          {/* Preferences, Privacy & Streaming Services */}
          <form
            onSubmit={handleSavePreferences}
            className="space-y-4 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-6"
          >
            <div>
              <h2 className="text-base font-bold text-white">Preferences &amp; Privacy</h2>
              <p className="text-xs text-slate-400">
                Control region pricing, streaming availability highlights, and AI diary privacy.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="pref-locale" className="text-xs font-semibold text-slate-300">
                  Language
                </label>
                <select
                  id="pref-locale"
                  value={prefLocale}
                  onChange={(e) => setPrefLocale(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs text-white"
                >
                  <option value="en">English (EN)</option>
                  <option value="ka">ქართული (KA)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pref-country" className="text-xs font-semibold text-slate-300">
                  Region
                </label>
                <select
                  id="pref-country"
                  value={prefCountry}
                  onChange={(e) => {
                    const code = e.target.value;
                    setPrefCountry(code);
                    setPrefCurrency(
                      code === "GE" ? "GEL" : code === "GB" ? "GBP" : code === "DE" ? "EUR" : "USD",
                    );
                  }}
                  className="w-full rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs text-white"
                >
                  <option value="GE">Georgia (GE)</option>
                  <option value="US">United States (US)</option>
                  <option value="GB">United Kingdom (GB)</option>
                  <option value="DE">Germany (DE)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pref-currency" className="text-xs font-semibold text-slate-300">
                  Currency
                </label>
                <select
                  id="pref-currency"
                  value={prefCurrency}
                  onChange={(e) => setPrefCurrency(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs text-white"
                >
                  <option value="GEL">GEL (₾)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pref-visibility" className="text-xs font-semibold text-slate-300">
                  Default Diary Visibility
                </label>
                <select
                  id="pref-visibility"
                  value={prefVisibility}
                  onChange={(e) => setPrefVisibility(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#141926] px-3 py-2 text-xs text-white"
                >
                  {VISIBILITY_OPTIONS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Streaming Services Selector */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">My Streaming Subscriptions</p>
              <div className="flex flex-wrap gap-1.5">
                {STREAMING_SERVICES.map((svc) => {
                  const active = selectedServices.includes(svc.key);
                  return (
                    <button
                      key={svc.key}
                      type="button"
                      onClick={() =>
                        setSelectedServices((prev) =>
                          prev.includes(svc.key)
                            ? prev.filter((k) => k !== svc.key)
                            : [...prev, svc.key],
                        )
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? "border-amber-400 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {svc.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Companion Private Diary Consent */}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-400/20 bg-amber-500/[0.06] p-3.5">
              <input
                type="checkbox"
                checked={allowAiDiary}
                onChange={(e) => setAllowAiDiary(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-400"
              />
              <div>
                <p className="text-xs font-semibold text-amber-100">
                  Allow AI Movie Companion to personalize using my private diary
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Opt-in only. Ticket photos and PII are always redacted before any LLM call.
                </p>
              </div>
            </label>

            <button
              type="submit"
              disabled={savingPrefs}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingPrefs ? "Saving..." : "Save Preferences"}
            </button>
          </form>

          {/* Account Security & Data Export */}
          <section className="flex flex-col justify-between gap-4 rounded-3xl border border-white/[0.08] bg-[#0d1018] p-6 lg:col-span-2 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-white">Account &amp; Data Portability</h2>
              <p className="text-xs text-slate-400">
                Signed in as <strong className="text-slate-200">{account.user.email}</strong> · MFA:{" "}
                {account.user.mfaEnabled ? "Enabled" : "Not enabled"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingKind === "history"}
                onClick={() => void handleExportJson("history")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141926] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export Library JSON
              </button>
              <button
                type="button"
                disabled={exportingKind === "diary"}
                onClick={() => void handleExportJson("diary")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141926] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export Diary JSON
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </section>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className={`rounded-2xl border bg-gradient-to-br ${accent} bg-[#0d1018] p-4`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-white">{value}</p>
      <p className="mt-1 truncate text-[11px] text-slate-400">{sub}</p>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-56 w-full rounded-3xl cb-shimmer" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-2xl cb-shimmer" />
            ))}
          </div>
        </div>
      }
    >
      <ProfilePageContent />
    </Suspense>
  );
}
