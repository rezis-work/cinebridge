"use client";

import { useCallback, useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Calendar,
  Code2,
  CreditCard,
  Flame,
  FolderHeart,
  Gamepad2,
  GitBranch,
  Globe,
  Grid3X3,
  MessageSquare,
  ScanSearch,
  Sparkles,
  Swords,
  Ticket,
  Trophy,
  User,
  Users,
} from "lucide-react";
import { t, type LocaleCode } from "@/lib/i18n";

export type ExploreCategoryId = "ai" | "games" | "personal" | "community";

export interface ExploreCategory {
  id: ExploreCategoryId;
  labelKey: string;
  subtitle: string;
  icon: LucideIcon;
  accent: string;
  badgeColor: string;
}

export interface ExploreFeature {
  id: string;
  href: string;
  labelKey: string;
  description: string;
  keywords: readonly string[];
  category: ExploreCategoryId;
  icon: LucideIcon;
  accent: string;
  badge?: "NEW" | "AI";
}

export interface PlatformLink {
  id: string;
  href: string;
  labelKey: string;
  description: string;
  icon: LucideIcon;
  accent: string;
}

export const EXPLORE_CATEGORIES: readonly ExploreCategory[] = [
  {
    id: "ai",
    labelKey: "nav.cat.ai",
    subtitle: "AI detective, cinema maps & smart pickers",
    icon: Sparkles,
    accent: "text-sky-300 bg-sky-500/20",
    badgeColor: "text-sky-300",
  },
  {
    id: "games",
    labelKey: "nav.cat.games",
    subtitle: "Daily puzzles, 5×5 bingo, brackets & leagues",
    icon: Gamepad2,
    accent: "text-emerald-300 bg-emerald-500/20",
    badgeColor: "text-emerald-300",
  },
  {
    id: "personal",
    labelKey: "nav.cat.personal",
    subtitle: "Wrapped decks, cinema diary, lists & calendar",
    icon: Ticket,
    accent: "text-amber-300 bg-amber-500/20",
    badgeColor: "text-amber-300",
  },
  {
    id: "community",
    labelKey: "nav.cat.community",
    subtitle: "Taste twins, film clubs, feed & talent profiles",
    icon: Users,
    accent: "text-rose-300 bg-rose-500/20",
    badgeColor: "text-rose-300",
  },
] as const;

export const EXPLORE_FEATURES: readonly ExploreFeature[] = [
  // AI & Discovery
  {
    id: "detective",
    href: "/detective",
    labelKey: "nav.detective",
    description: "AI 'What Was That Movie?' scene & plot detective",
    keywords: ["ai", "scene", "detective", "what was that movie", "remember", "find", "plot", "ending"],
    category: "ai",
    icon: ScanSearch,
    accent: "text-sky-300 bg-sky-500/20",
    badge: "AI",
  },
  {
    id: "atlas",
    href: "/atlas",
    labelKey: "nav.atlas",
    description: "Interactive scratch-off World Cinema Map & country passport",
    keywords: ["world", "atlas", "map", "country", "passport", "globe", "international", "geography"],
    category: "ai",
    icon: Globe,
    accent: "text-amber-300 bg-amber-500/20",
    badge: "NEW",
  },
  {
    id: "matchmaker",
    href: "/matchmaker",
    labelKey: "nav.matchmaker",
    description: "Tinder-style movie night swipe rooms with friends",
    keywords: ["swipe", "matchmaker", "movie night", "friends", "pick", "decide", "tinder", "room"],
    category: "ai",
    icon: Flame,
    accent: "text-rose-300 bg-rose-500/20",
  },

  // Games & Challenges
  {
    id: "bingo",
    href: "/bingo",
    labelKey: "nav.bingo",
    description: "Interactive 5×5 poster-stamped Film Bingo challenge",
    keywords: ["bingo", "5x5", "challenge", "board", "poster", "yearly", "game", "grid"],
    category: "games",
    icon: Grid3X3,
    accent: "text-fuchsia-300 bg-fuchsia-500/20",
    badge: "NEW",
  },
  {
    id: "daily",
    href: "/daily",
    labelKey: "nav.daily",
    description: "Daily mystery movie game, streaks & friend leaderboards",
    keywords: ["daily", "wordle", "framed", "guess", "streak", "puzzle", "trivia", "game"],
    category: "games",
    icon: Gamepad2,
    accent: "text-emerald-300 bg-emerald-500/20",
  },
  {
    id: "connections",
    href: "/connections",
    labelKey: "nav.connections",
    description: "Six Degrees path finder & Link It! movie puzzle",
    keywords: ["six degrees", "kevin bacon", "connections", "link it", "actor", "graph", "path", "puzzle"],
    category: "games",
    icon: GitBranch,
    accent: "text-sky-300 bg-sky-500/20",
  },
  {
    id: "brackets",
    href: "/brackets",
    labelKey: "nav.brackets",
    description: "16-film knockout tournaments & global Elo rankings",
    keywords: ["bracket", "tournament", "knockout", "elo", "versus", "duel", "vote", "rank"],
    category: "games",
    icon: Swords,
    accent: "text-orange-300 bg-orange-500/20",
  },
  {
    id: "predictions",
    href: "/predictions",
    labelKey: "nav.predictions",
    description: "Oscars, Golden Globes & Box Office prediction leagues",
    keywords: ["oscars", "awards", "box office", "predictions", "league", "golden globes", "bet"],
    category: "games",
    icon: Trophy,
    accent: "text-amber-300 bg-amber-500/20",
  },

  // Personal & Stats
  {
    id: "wrapped",
    href: "/wrapped",
    labelKey: "nav.wrapped",
    description: "6-card Cinema Story deck & 9:16 PNG export",
    keywords: ["wrapped", "stats", "recap", "year in review", "story", "share", "export", "analytics"],
    category: "personal",
    icon: Sparkles,
    accent: "text-amber-300 bg-amber-400/20",
  },
  {
    id: "diary",
    href: "/diary",
    labelKey: "nav.diary",
    description: "Private screenings, ticket stubs & cinema visits",
    keywords: ["diary", "journal", "ticket", "stub", "theater", "cinema", "log", "screening"],
    category: "personal",
    icon: Ticket,
    accent: "text-amber-300 bg-amber-400/15",
  },
  {
    id: "collections",
    href: "/collections",
    labelKey: "nav.collections",
    description: "Curated movie shelves & collaborative lists",
    keywords: ["collections", "lists", "shelves", "curated", "bookmarks", "playlists"],
    category: "personal",
    icon: FolderHeart,
    accent: "text-violet-300 bg-violet-400/15",
  },
  {
    id: "calendar",
    href: "/calendar",
    labelKey: "nav.calendar",
    description: "Upcoming episode air dates & premieres",
    keywords: ["calendar", "schedule", "release", "premiere", "episodes", "upcoming", "dates"],
    category: "personal",
    icon: Calendar,
    accent: "text-sky-300 bg-sky-400/15",
  },

  // Social & People
  {
    id: "members",
    href: "/members",
    labelKey: "nav.members",
    description: "Find CineBridge friends, Taste Twins & archetypes",
    keywords: ["members", "friends", "taste twins", "match", "users", "social", "follow"],
    category: "community",
    icon: Users,
    accent: "text-amber-300 bg-amber-400/15",
  },
  {
    id: "feed",
    href: "/feed",
    labelKey: "nav.community",
    description: "Cinephile reviews, watch-along threads & activity feed",
    keywords: ["feed", "community", "reviews", "activity", "discussions", "timeline", "spoiler"],
    category: "community",
    icon: MessageSquare,
    accent: "text-emerald-300 bg-emerald-400/15",
  },
  {
    id: "clubs",
    href: "/clubs",
    labelKey: "nav.clubs",
    description: "Film clubs, movie night polls & RSVPs",
    keywords: ["clubs", "groups", "polls", "rsvp", "outings", "watch party", "nights"],
    category: "community",
    icon: Users,
    accent: "text-teal-300 bg-teal-400/15",
  },
  {
    id: "people",
    href: "/people",
    labelKey: "nav.people",
    description: "Actors, directors, filmographies & press",
    keywords: ["people", "actors", "directors", "cast", "crew", "filmography", "talent"],
    category: "community",
    icon: User,
    accent: "text-rose-300 bg-rose-400/15",
  },
] as const;

export const PLATFORM_LINKS: readonly PlatformLink[] = [
  {
    id: "billing",
    href: "/billing",
    labelKey: "nav.plans",
    description: "Memberships & cinema partners",
    icon: CreditCard,
    accent: "text-indigo-300 bg-indigo-400/15",
  },
  {
    id: "developer",
    href: "/developer",
    labelKey: "nav.developers",
    description: "API keys, webhooks & SDKs",
    icon: Code2,
    accent: "text-cyan-300 bg-cyan-400/15",
  },
] as const;

const PINS_STORAGE_KEY = "cb_explore_pinned_v1";
const RECENT_STORAGE_KEY = "cb_explore_recent_v1";
const PINS_EVENT = "cb:explore-pins-changed";
const RECENT_EVENT = "cb:explore-recent-changed";
const MAX_PINS = 8;
const MAX_RECENT = 4;

const VALID_FEATURE_IDS = new Set(EXPLORE_FEATURES.map((f) => f.id));

function readStoredIds(key: string, max: number): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === "string" && VALID_FEATURE_IDS.has(id))
      .slice(0, max);
  } catch {
    return [];
  }
}

export function filterExploreFeatures(
  features: readonly ExploreFeature[],
  query: string,
  locale: LocaleCode,
): ExploreFeature[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...features];

  const terms = q.split(/\s+/).filter(Boolean);
  return features.filter((item) => {
    const label = t(locale, item.labelKey).toLowerCase();
    const haystack = `${label} ${item.description.toLowerCase()} ${item.keywords.join(" ")} ${item.category}`;
    return terms.every((term) => haystack.includes(term));
  });
}

export function useExplorePins() {
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setPinnedIds(readStoredIds(PINS_STORAGE_KEY, MAX_PINS));
    sync();
    window.addEventListener(PINS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PINS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const togglePin = useCallback((featureId: string) => {
    if (typeof window === "undefined" || !VALID_FEATURE_IDS.has(featureId)) return;
    const current = readStoredIds(PINS_STORAGE_KEY, MAX_PINS);
    const next = current.includes(featureId)
      ? current.filter((id) => id !== featureId)
      : [featureId, ...current].slice(0, MAX_PINS);
    try {
      window.localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    setPinnedIds(next);
    window.dispatchEvent(new Event(PINS_EVENT));
  }, []);

  const isPinned = useCallback((featureId: string) => pinnedIds.includes(featureId), [pinnedIds]);

  const pinnedFeatures = pinnedIds
    .map((id) => EXPLORE_FEATURES.find((f) => f.id === id))
    .filter((f): f is ExploreFeature => Boolean(f));

  return { pinnedIds, pinnedFeatures, togglePin, isPinned };
}

export function recordExploreVisit(pathname: string) {
  if (typeof window === "undefined") return;
  const matched = EXPLORE_FEATURES.find((f) => pathname.startsWith(f.href));
  if (!matched) return;
  const current = readStoredIds(RECENT_STORAGE_KEY, MAX_RECENT);
  if (current[0] === matched.id) return;
  const next = [matched.id, ...current.filter((id) => id !== matched.id)].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(RECENT_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function useRecentExplore() {
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setRecentIds(readStoredIds(RECENT_STORAGE_KEY, MAX_RECENT));
    sync();
    window.addEventListener(RECENT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(RECENT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return recentIds
    .map((id) => EXPLORE_FEATURES.find((f) => f.id === id))
    .filter((f): f is ExploreFeature => Boolean(f));
}
