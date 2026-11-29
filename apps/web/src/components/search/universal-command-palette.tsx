"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clapperboard,
  Clock,
  Film,
  Flame,
  FolderHeart,
  Loader2,
  Lock,
  Newspaper,
  Search,
  Sparkles,
  Tv,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AvatarDisplay } from "@/components/profile/profile-theme";
import { formatSharedTitlesLine } from "@/components/search/taste-twins-spotlight";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";
import type {
  MemberSearchItemDto,
  UniversalClubItemDto,
  UniversalCollectionItemDto,
  UniversalPersonItemDto,
  UniversalSearchResponseDto,
  UniversalTitleItemDto,
} from "./types";

type CategoryTab = "all" | "titles" | "members" | "people" | "community";

const RECENT_STORAGE_KEY = "cb_universal_recent_searches";
const MAX_RECENT = 5;

interface NavigableItem {
  key: string;
  href: string;
  saveQuery?: string;
}

function getMatchBadgeClasses(pct: number): string {
  if (pct >= 80) {
    return "border-emerald-400/40 bg-emerald-400/15 text-emerald-200";
  }
  if (pct >= 60) {
    return "border-amber-400/40 bg-amber-400/15 text-amber-200";
  }
  return "border-violet-400/40 bg-violet-400/15 text-violet-200";
}

function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function persistRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2 || typeof window === "undefined") return readRecentSearches();
  const prev = readRecentSearches();
  const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    MAX_RECENT,
  );
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export interface UniversalCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UniversalCommandPalette({ open, onOpenChange }: UniversalCommandPaletteProps) {
  const router = useRouter();
  const { account } = useAuth();

  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<CategoryTab>("all");
  const [data, setData] = useState<UniversalSearchResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [followOverrides, setFollowOverrides] = useState<Record<string, boolean>>({});
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  const isAtMemberMode = query.trimStart().startsWith("@");
  const { debouncedQuery, flushNow } = useDebouncedSearchQuery(query, {
    delayMs: 220,
    minLength: 1,
  });

  // Global ⌘K / Ctrl+K shortcut to toggle palette from anywhere
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [open, onOpenChange]);

  // Focus input, lock scroll, and hydrate recent searches on open
  useEffect(() => {
    if (!open) return;
    setRecentSearches(readRecentSearches());
    setActiveIndex(0);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Auto-switch to members tab when user types "@"
  useEffect(() => {
    if (isAtMemberMode && activeTab !== "members") {
      setActiveTab("members");
    }
  }, [isAtMemberMode, activeTab]);

  // Fetch universal search (or instant suggestions when empty)
  useEffect(() => {
    if (!open) return;

    const cleanQ = debouncedQuery.trim();
    const path = `/v1/search/universal?q=${encodeURIComponent(cleanQ)}&limit=5`;
    const cached = getCachedSearch<UniversalSearchResponseDto>(path);
    if (cached && cleanQ.length > 0) {
      setData(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    // Default suggestions use shorter cache (15s) so follow/taste state stays fresh
    void cachedSearchRequest<UniversalSearchResponseDto>(
      path,
      controller.signal,
      cleanQ.length > 0 ? 45_000 : 15_000,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setActiveIndex(0);
        }
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [open, debouncedQuery]);

  const handleToggleFollow = useCallback(
    async (e: React.MouseEvent, member: MemberSearchItemDto) => {
      e.preventDefault();
      e.stopPropagation();

      if (!account) {
        onOpenChange(false);
        router.push("/login");
        return;
      }
      if (member.isSelf || followBusyId === member.userId) return;

      const currentFollowing = followOverrides[member.userId] ?? member.viewerIsFollowing;
      const nextFollowing = !currentFollowing;

      // Optimistic update
      setFollowOverrides((prev) => ({ ...prev, [member.userId]: nextFollowing }));
      setFollowBusyId(member.userId);

      try {
        await apiRequest(`/v1/social/follow/${member.userId}`, {
          method: nextFollowing ? "POST" : "DELETE",
        });
      } catch {
        // Revert on error
        setFollowOverrides((prev) => ({ ...prev, [member.userId]: currentFollowing }));
      } finally {
        setFollowBusyId(null);
      }
    },
    [account, followBusyId, followOverrides, onOpenChange, router],
  );

  const visibleSections = useMemo(() => {
    const titles: UniversalTitleItemDto[] = data?.titles ?? [];
    const members: MemberSearchItemDto[] = data?.members ?? [];
    const people: UniversalPersonItemDto[] = data?.people ?? [];
    const clubs: UniversalClubItemDto[] = data?.clubs ?? [];
    const collections: UniversalCollectionItemDto[] = data?.collections ?? [];

    return {
      showMembers: activeTab === "all" || activeTab === "members",
      showTitles: activeTab === "all" || activeTab === "titles",
      showPeople: activeTab === "all" || activeTab === "people",
      showCommunity: activeTab === "all" || activeTab === "community",
      titles,
      members,
      people,
      clubs,
      collections,
      counts: {
        all: titles.length + members.length + people.length + clubs.length + collections.length,
        titles: titles.length,
        members: members.length,
        people: people.length,
        community: clubs.length + collections.length,
      },
    };
  }, [data, activeTab]);

  // Flat list of navigable items in exact visual order for ↑↓ + Enter
  const flatItems = useMemo<NavigableItem[]>(() => {
    const list: NavigableItem[] = [];
    const saveQ = query.trim();

    const addMembers = () => {
      if (!visibleSections.showMembers) return;
      for (const m of visibleSections.members) {
        list.push({
          key: `member:${m.userId}`,
          href: `/u/${encodeURIComponent(m.username)}`,
          saveQuery: saveQ,
        });
      }
    };

    const addTitles = () => {
      if (!visibleSections.showTitles) return;
      for (const t of visibleSections.titles) {
        list.push({
          key: `title:${t.id}`,
          href: `/titles/${t.id}`,
          saveQuery: saveQ,
        });
      }
    };

    // Prioritize Members first when using @ prefix or viewing default suggestions!
    if (isAtMemberMode || data?.isDefaultSuggestions) {
      addMembers();
      addTitles();
    } else {
      addTitles();
      addMembers();
    }

    if (visibleSections.showPeople) {
      for (const p of visibleSections.people) {
        list.push({
          key: `person:${p.id}`,
          href: `/people/${p.id}`,
          saveQuery: saveQ,
        });
      }
    }

    if (visibleSections.showCommunity) {
      for (const c of visibleSections.clubs) {
        list.push({
          key: `club:${c.id}`,
          href: `/clubs/${c.id}`,
          saveQuery: saveQ,
        });
      }
      for (const col of visibleSections.collections) {
        list.push({
          key: `collection:${col.id}`,
          href: `/collections/${col.id}`,
          saveQuery: saveQ,
        });
      }
    }

    return list;
  }, [visibleSections, isAtMemberMode, data?.isDefaultSuggestions, query]);

  const itemIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    flatItems.forEach((item, idx) => map.set(item.key, idx));
    return map;
  }, [flatItems]);

  const navigateToItem = useCallback(
    (href: string, saveQ?: string) => {
      if (saveQ && saveQ.trim().length >= 2) {
        setRecentSearches(persistRecentSearch(saveQ));
      }
      onOpenChange(false);
      router.push(href);
    },
    [onOpenChange, router],
  );

  // Scroll highlighted row into view smoothly
  useEffect(() => {
    if (!open || !listContainerRef.current) return;
    const activeEl = listContainerRef.current.querySelector<HTMLElement>(
      `[data-cmd-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (query.trim().length > 0) {
        setQuery("");
        flushNow("");
        setActiveTab("all");
      } else {
        onOpenChange(false);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const order: CategoryTab[] = ["all", "titles", "members", "people", "community"];
      const idx = order.indexOf(activeTab);
      const next = order[(idx + (e.shiftKey ? -1 : 1) + order.length) % order.length]!;
      setActiveTab(next);
      setActiveIndex(0);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) {
        navigateToItem(target.href, target.saveQuery);
      } else if (query.trim().length >= 1) {
        const clean = query.trim();
        if (isAtMemberMode || activeTab === "members") {
          navigateToItem(`/members?q=${encodeURIComponent(clean.replace(/^@+/, ""))}`, clean);
        } else {
          navigateToItem(`/?q=${encodeURIComponent(clean)}`, clean);
        }
      }
    }
  };

  if (!open) return null;

  const isEmptyQuery = query.trim().length === 0;
  const totalVisibleResults = flatItems.length;

  const renderMembersSection = () => {
    if (!visibleSections.showMembers || visibleSections.members.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            <Users className="h-3 w-3 text-emerald-300" aria-hidden="true" />
            {data?.isDefaultSuggestions
              ? account
                ? "Suggested Taste Twins & Members"
                : "Featured CineBridge Members"
              : "CineBridge Members"}
          </span>
          <button
            type="button"
            onClick={() =>
              navigateToItem(
                query.trim()
                  ? `/members?q=${encodeURIComponent(query.trim().replace(/^@+/, ""))}`
                  : "/members",
              )
            }
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 transition hover:text-amber-200"
          >
            All members
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {visibleSections.members.map((member) => {
          const idx = itemIndexByKey.get(`member:${member.userId}`) ?? -1;
          const isSelected = idx === activeIndex;
          const isFollowing = followOverrides[member.userId] ?? member.viewerIsFollowing;
          const isBusy = followBusyId === member.userId;

          return (
            <div
              key={member.userId}
              data-cmd-index={idx}
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
              onClick={() => navigateToItem(`/u/${encodeURIComponent(member.username)}`, query)}
              className={`group flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition ${
                isSelected
                  ? "bg-white/[0.09] ring-1 ring-amber-400/40"
                  : "hover:bg-white/[0.05]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <AvatarDisplay
                  avatarAssetKey={member.avatarAssetKey}
                  displayName={member.displayName}
                  username={member.username}
                  size="sm"
                  className="shrink-0 !rounded-full"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-white">
                      {member.displayName}
                    </span>
                    <span className="truncate text-xs text-slate-400">@{member.username}</span>
                    {member.isPrivate && (
                      <Lock className="h-3 w-3 shrink-0 text-slate-500" aria-label="Private account" />
                    )}
                    {member.isSelf && (
                      <span className="rounded-full border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                        You
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    {member.sharedFavorites?.length > 0 ? (
                      <span className="truncate font-medium text-emerald-200/90">
                        {formatSharedTitlesLine(member.sharedFavorites)}
                      </span>
                    ) : (
                      <>
                        <span className="truncate font-medium text-amber-200/90">
                          {member.archetype}
                        </span>
                        {!member.isPrivate && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span>{member.watchedCount} watched</span>
                          </>
                        )}
                        <span className="text-slate-600">·</span>
                        <span>
                          {member.followersCount}{" "}
                          {member.followersCount === 1 ? "follower" : "followers"}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {member.tasteMatchPct !== null && (
                  <span
                    title={
                      member.sharedTitlesCount > 0
                        ? `${member.tasteMatchPct}% taste match · ${member.sharedTitlesCount} shared titles`
                        : `${member.tasteMatchPct}% genre taste match`
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${getMatchBadgeClasses(member.tasteMatchPct)}`}
                  >
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    {member.tasteMatchPct}%
                  </span>
                )}

                {!member.isSelf && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => void handleToggleFollow(e, member)}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                      isFollowing
                        ? "border border-white/15 bg-white/[0.07] text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                        : "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm shadow-amber-500/20 hover:brightness-105"
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : isFollowing ? (
                      <>
                        <UserCheck className="h-3 w-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3 w-3" aria-hidden="true" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderTitlesSection = () => {
    if (!visibleSections.showTitles || visibleSections.titles.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            <Film className="h-3 w-3 text-amber-300" aria-hidden="true" />
            {data?.isDefaultSuggestions ? "Trending Movies & Series" : "Movies & Series"}
          </span>
          {query.trim() && (
            <button
              type="button"
              onClick={() => navigateToItem(`/?q=${encodeURIComponent(query.trim())}`, query)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 transition hover:text-amber-200"
            >
              Full catalog
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        {visibleSections.titles.map((title) => {
          const idx = itemIndexByKey.get(`title:${title.id}`) ?? -1;
          const isSelected = idx === activeIndex;
          const poster = optimizePosterUrl(title.posterUrl, "w185");

          return (
            <div
              key={title.id}
              data-cmd-index={idx}
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
              onClick={() => navigateToItem(`/titles/${title.id}`, query)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2 transition ${
                isSelected
                  ? "bg-white/[0.09] ring-1 ring-amber-400/40"
                  : "hover:bg-white/[0.05]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-11 w-8 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]">
                  {poster ? (
                    <img
                      src={poster}
                      alt={title.canonicalTitle}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-600">
                      {title.type === "SERIES" ? (
                        <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{title.canonicalTitle}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                      {title.type === "SERIES" ? "TV" : "Film"}
                    </span>
                    {title.releaseYear && <span>{title.releaseYear}</span>}
                    {title.genres.length > 0 && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="truncate">{title.genres.join(", ")}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <ArrowRight
                className={`h-4 w-4 shrink-0 transition ${
                  isSelected ? "translate-x-0.5 text-amber-300" : "text-slate-600"
                }`}
                aria-hidden="true"
              />
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center sm:px-4 sm:pt-[9vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Universal CineBridge search"
    >
      {/* Dimmed Backdrop */}
      <button
        type="button"
        aria-label="Close search"
        onClick={() => onOpenChange(false)}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
      />

      {/* Command Surface */}
      <div className="relative z-10 flex h-full w-full flex-col overflow-hidden bg-[#0c101a] shadow-2xl shadow-black/90 sm:h-auto sm:max-h-[78vh] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-white/[0.12]">
        {/* Top Search Input Bar */}
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] sm:pt-3.5">
          {loading ? (
            <Loader2
              className="h-5 w-5 shrink-0 animate-spin text-amber-400"
              aria-hidden="true"
            />
          ) : (
            <Search className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
          )}

          {isAtMemberMode && (
            <span className="shrink-0 rounded-full border border-emerald-400/40 bg-emerald-400/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
              @Members
            </span>
          )}

          <input
            ref={inputRef}
            type="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              setActiveIndex(0);
              if (!next.trimStart().startsWith("@") && isAtMemberMode) {
                setActiveTab("all");
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search movies, @members, actors, clubs, or lists..."
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none sm:text-[15px]"
          />

          <div className="flex shrink-0 items-center gap-1.5">
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery("");
                  flushNow("");
                  setActiveTab("all");
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-white/25 hover:text-white"
            >
              <span className="hidden sm:inline">Esc</span>
              <span className="sm:hidden">Done</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#090c14] px-4 py-2">
          {(
            [
              { id: "all", label: "All", count: visibleSections.counts.all },
              { id: "titles", label: "Movies & TV", count: visibleSections.counts.titles },
              { id: "members", label: "Members", count: visibleSections.counts.members },
              { id: "people", label: "Actors", count: visibleSections.counts.people },
              { id: "community", label: "Clubs & Lists", count: visibleSections.counts.community },
            ] as Array<{ id: CategoryTab; label: string; count: number }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setActiveIndex(0);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-sm"
                    : "border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white"
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-400"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Results Area */}
        <div
          ref={listContainerRef}
          role="listbox"
          className="flex-1 space-y-3 overflow-y-auto px-2.5 py-3"
        >
          {/* Recent Searches (only when input is empty) */}
          {isEmptyQuery && recentSearches.length > 0 && (
            <div className="px-2 pb-1">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Recent Searches
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRecentSearches([]);
                    try {
                      window.localStorage.removeItem(RECENT_STORAGE_KEY);
                    } catch {
                      // Ignore
                    }
                  }}
                  className="text-[11px] font-medium text-slate-500 transition hover:text-slate-300"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setQuery(term);
                      flushNow(term);
                      inputRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-amber-400/45 hover:bg-amber-400/10 hover:text-white"
                  >
                    <Search className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Grouped Results — Members first on @ prefix or empty suggestions */}
          {isAtMemberMode || data?.isDefaultSuggestions ? (
            <>
              {renderMembersSection()}
              {renderTitlesSection()}
            </>
          ) : (
            <>
              {renderTitlesSection()}
              {renderMembersSection()}
            </>
          )}

          {/* Actors & Directors */}
          {visibleSections.showPeople && visibleSections.people.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-3 pb-1 pt-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  <Clapperboard className="h-3 w-3 text-rose-300" aria-hidden="true" />
                  Actors &amp; Directors
                </span>
                <button
                  type="button"
                  onClick={() => navigateToItem("/people")}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 transition hover:text-amber-200"
                >
                  All talent
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              {visibleSections.people.map((person) => {
                const idx = itemIndexByKey.get(`person:${person.id}`) ?? -1;
                const isSelected = idx === activeIndex;
                const portrait = optimizePosterUrl(person.profileImageUrl, "w185");

                return (
                  <div
                    key={person.id}
                    data-cmd-index={idx}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                    onClick={() => navigateToItem(`/people/${person.id}`, query)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2 transition ${
                      isSelected
                        ? "bg-white/[0.09] ring-1 ring-amber-400/40"
                        : "hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/10 bg-[#141926]">
                        {portrait ? (
                          <img
                            src={portrait}
                            alt={person.canonicalName}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-500">
                            <User className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {person.canonicalName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {person.knownForDepartment ?? "Talent"} · {person.creditsCount}{" "}
                          {person.creditsCount === 1 ? "credit" : "credits"}
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className={`h-4 w-4 shrink-0 transition ${
                        isSelected ? "translate-x-0.5 text-amber-300" : "text-slate-600"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Clubs & Public Collections */}
          {visibleSections.showCommunity &&
            (visibleSections.clubs.length > 0 || visibleSections.collections.length > 0) && (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-3 pb-1 pt-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    <FolderHeart className="h-3 w-3 text-violet-300" aria-hidden="true" />
                    Clubs &amp; Public Collections
                  </span>
                </div>

                {visibleSections.clubs.map((club) => {
                  const idx = itemIndexByKey.get(`club:${club.id}`) ?? -1;
                  const isSelected = idx === activeIndex;
                  return (
                    <div
                      key={club.id}
                      data-cmd-index={idx}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                      onClick={() => navigateToItem(`/clubs/${club.id}`, query)}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2 transition ${
                        isSelected
                          ? "bg-white/[0.09] ring-1 ring-amber-400/40"
                          : "hover:bg-white/[0.05]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
                          <Users className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-white">{club.name}</p>
                            <span className="rounded bg-teal-400/15 px-1.5 py-0.5 text-[10px] font-bold text-teal-200">
                              Club
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-slate-400">
                            {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
                            {club.focusGenres.length > 0 ? ` · ${club.focusGenres.join(", ")}` : ""}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 transition ${
                          isSelected ? "translate-x-0.5 text-amber-300" : "text-slate-600"
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  );
                })}

                {visibleSections.collections.map((col) => {
                  const idx = itemIndexByKey.get(`collection:${col.id}`) ?? -1;
                  const isSelected = idx === activeIndex;
                  return (
                    <div
                      key={col.id}
                      data-cmd-index={idx}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                      onClick={() => navigateToItem(`/collections/${col.id}`, query)}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2 transition ${
                        isSelected
                          ? "bg-white/[0.09] ring-1 ring-amber-400/40"
                          : "hover:bg-white/[0.05]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-400/15 text-violet-300">
                          <FolderHeart className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-white">{col.name}</p>
                            <span className="rounded bg-violet-400/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                              List
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-slate-400">
                            {col.itemCount} {col.itemCount === 1 ? "title" : "titles"}
                            {col.ownerUsername ? ` · by @${col.ownerUsername}` : ""}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 transition ${
                          isSelected ? "translate-x-0.5 text-amber-300" : "text-slate-600"
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  );
                })}
              </div>
            )}

          {/* Quick Jump Actions when empty */}
          {isEmptyQuery && (
            <div className="border-t border-white/[0.06] px-2 pt-3">
              <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                Quick Actions
              </p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {[
                  {
                    href: "/matchmaker",
                    label: "Swipe Night",
                    icon: Flame,
                    accent: "text-rose-300 bg-rose-500/20",
                  },
                  {
                    href: "/members",
                    label: "Find Members",
                    icon: Users,
                    accent: "text-emerald-300 bg-emerald-400/15",
                  },
                  {
                    href: "/companion",
                    label: "AI Concierge",
                    icon: Sparkles,
                    accent: "text-amber-300 bg-amber-400/15",
                  },
                  {
                    href: "/news",
                    label: "Cinema News",
                    icon: Newspaper,
                    accent: "text-sky-300 bg-sky-400/15",
                  },
                ].map(({ href, label, icon: Icon, accent }) => (
                  <button
                    key={href}
                    type="button"
                    onClick={() => navigateToItem(href)}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2 text-left text-xs font-semibold text-slate-200 transition hover:border-amber-400/35 hover:bg-white/[0.06] hover:text-white"
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${accent}`}>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Empty Search Results State */}
          {!loading && !isEmptyQuery && totalVisibleResults === 0 && (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-slate-400">
                <Search className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-bold text-white">
                No matches for &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Try another movie title, type <span className="font-mono text-emerald-300">@username</span> to find CineBridge members, or search the full TMDB catalog.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateToItem(`/?q=${encodeURIComponent(query.trim())}`, query)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                >
                  <Film className="h-3.5 w-3.5" />
                  Search Full Catalog
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigateToItem(
                      `/members?q=${encodeURIComponent(query.trim().replace(/^@+/, ""))}`,
                      query,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:text-white"
                >
                  <Users className="h-3.5 w-3.5" />
                  Browse Members
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Keyboard Shortcuts Footer */}
        <div className="hidden items-center justify-between border-t border-white/[0.07] bg-[#080b12] px-4 py-2.5 text-[11px] text-slate-400 sm:flex">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
                ↵
              </kbd>
              Open
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
                Tab
              </kbd>
              Filter
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                @
              </kbd>
              Members
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigateToItem("/members")}
            className="inline-flex items-center gap-1 font-semibold text-amber-300 transition hover:text-amber-200"
          >
            Explore Members Directory
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
