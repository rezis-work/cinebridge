"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  LayoutGrid,
  Pin,
  Search,
  Shield,
  X,
} from "lucide-react";
import {
  EXPLORE_CATEGORIES,
  EXPLORE_FEATURES,
  PLATFORM_LINKS,
  filterExploreFeatures,
  useExplorePins,
  useRecentExplore,
  type ExploreCategoryId,
  type ExploreFeature,
} from "@/lib/explore-registry";
import { t, type LocaleCode } from "@/lib/i18n";

type DesktopFilterTab = "all" | "pinned" | ExploreCategoryId;

function FeatureMicroBadge({ badge }: { badge?: ExploreFeature["badge"] }) {
  if (!badge) return null;
  if (badge === "AI") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-md border border-sky-400/35 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-sky-200">
        AI
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-md border border-amber-400/35 bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-200">
      NEW
    </span>
  );
}

interface ExploreDesktopPopoverProps {
  pathname: string;
  locale: LocaleCode;
  userRole?: string;
  onClose: () => void;
}

export function ExploreDesktopPopover({
  pathname,
  locale,
  userRole,
  onClose,
}: ExploreDesktopPopoverProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<DesktopFilterTab>("all");

  const { pinnedFeatures, togglePin, isPinned } = useExplorePins();
  const recentFeatures = useRecentExplore();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  const searchResults = useMemo(
    () => filterExploreFeatures(EXPLORE_FEATURES, query, locale),
    [query, locale],
  );

  const isSearching = query.trim().length > 0;

  const visibleFeatures = useMemo(() => {
    if (isSearching) return searchResults;
    if (activeTab === "all") return [...EXPLORE_FEATURES];
    if (activeTab === "pinned") return pinnedFeatures;
    return EXPLORE_FEATURES.filter((item) => item.category === activeTab);
  }, [isSearching, searchResults, activeTab, pinnedFeatures]);

  const activeCategoryMeta = useMemo(
    () => EXPLORE_CATEGORIES.find((c) => c.id === activeTab) ?? null,
    [activeTab],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && visibleFeatures.length > 0) {
      e.preventDefault();
      const first = visibleFeatures[0];
      onClose();
      router.push(first.href);
    }
  };

  const renderCard = (item: ExploreFeature) => {
    const Icon = item.icon;
    const active = pathname.startsWith(item.href);
    const pinned = isPinned(item.id);
    return (
      <div
        key={item.id}
        className={`group relative flex items-start gap-2.5 rounded-2xl border transition ${
          active
            ? "border-amber-400/40 bg-amber-400/12"
            : "border-white/[0.06] bg-white/[0.02] hover:border-white/[0.14] hover:bg-white/[0.055]"
        }`}
      >
        <Link
          href={item.href}
          role="menuitem"
          onClick={onClose}
          className="flex min-w-0 flex-1 items-start gap-2.5 p-2.5 pr-8"
        >
          <span
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition group-hover:scale-105 ${item.accent}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs font-semibold text-white">
                {t(locale, item.labelKey)}
              </p>
              <FeatureMicroBadge badge={item.badge} />
            </div>
            <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-slate-400">
              {item.description}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            togglePin(item.id);
          }}
          title={pinned ? "Unpin from favorites" : "Pin to favorites"}
          aria-label={pinned ? `Unpin ${t(locale, item.labelKey)}` : `Pin ${t(locale, item.labelKey)}`}
          className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg transition ${
            pinned
              ? "bg-amber-400/20 text-amber-300 opacity-100"
              : "text-slate-500 opacity-0 hover:bg-white/10 hover:text-slate-200 group-hover:opacity-100 focus:opacity-100"
          }`}
        >
          <Pin className={`h-3 w-3 ${pinned ? "fill-amber-300" : ""}`} aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div
      role="menu"
      aria-label="Explore CineBridge features"
      className="fixed left-1/2 top-[4.5rem] z-50 flex w-[min(780px,calc(100vw-2rem))] max-h-[min(560px,calc(100vh-5.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-3xl border border-white/[0.11] bg-[#0c101a] shadow-[0_24px_70px_rgba(0,0,0,0.85)]"
    >
      {/* Top Instant Search Header */}
      <div className="flex items-center gap-2.5 border-b border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
        <Search className="h-4 w-4 shrink-0 text-amber-300/90" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={`Filter ${EXPLORE_FEATURES.length} features (e.g. bingo, map, oscar, ai, clubs)...`}
          className="w-full bg-transparent text-xs font-medium text-white placeholder:text-slate-500 focus:outline-none"
        />
        {isSearching ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Clear filter"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
            {EXPLORE_FEATURES.length} tools
          </span>
        )}
      </div>

      {/* Main 2-Pane Split Body (Scrollable Right Pane, Fixed Compact Height) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Category Rail */}
        <aside className="flex w-[196px] shrink-0 flex-col justify-between border-r border-white/[0.07] bg-white/[0.015] p-2.5">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveTab("all");
              }}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                !isSearching && activeTab === "all"
                  ? "bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/30"
                  : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2">
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, "nav.cat.all")}
              </span>
              <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                {EXPLORE_FEATURES.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveTab("pinned");
              }}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                !isSearching && activeTab === "pinned"
                  ? "bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/30"
                  : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2">
                <Pin
                  className={`h-3.5 w-3.5 ${pinnedFeatures.length > 0 ? "text-amber-300" : "text-slate-500"}`}
                  aria-hidden="true"
                />
                {t(locale, "nav.cat.pinned")}
              </span>
              <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                {pinnedFeatures.length}
              </span>
            </button>

            <div className="my-2 border-t border-white/[0.06]" />

            {EXPLORE_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const count = EXPLORE_FEATURES.filter((f) => f.category === cat.id).length;
              const selected = !isSearching && activeTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveTab(cat.id);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                    selected
                      ? "bg-white/[0.09] text-white ring-1 ring-white/15"
                      : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className={`h-3.5 w-3.5 shrink-0 ${cat.badgeColor}`} aria-hidden="true" />
                    <span className="truncate">{t(locale, cat.labelKey)}</span>
                  </span>
                  <span className="ml-1.5 shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Recently Visited Quick Jumps */}
          {recentFeatures.length > 0 && (
            <div className="mt-3 border-t border-white/[0.07] pt-2.5">
              <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Recent
              </p>
              <div className="space-y-0.5">
                {recentFeatures.slice(0, 3).map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      role="menuitem"
                      onClick={onClose}
                      className="flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <Icon className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate">{t(locale, item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* Right Feature Grid (Internal Scroll, Never Overflows Viewport) */}
        <div className="flex-1 overflow-y-auto p-3.5">
          {isSearching ? (
            visibleFeatures.length > 0 ? (
              <div>
                <p className="mb-2.5 px-0.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  {visibleFeatures.length} matching{" "}
                  {visibleFeatures.length === 1 ? "feature" : "features"} · Press Enter to open
                </p>
                <div className="grid grid-cols-2 gap-2">{visibleFeatures.map(renderCard)}</div>
              </div>
            ) : (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
                <p className="text-sm font-semibold text-white">No features match &ldquo;{query}&rdquo;</p>
                <p className="mt-1 text-xs text-slate-400">
                  Try searching for bingo, map, ai, clubs, oscars, or diary.
                </p>
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="mt-3 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-white/10"
                >
                  Clear filter
                </button>
              </div>
            )
          ) : activeTab === "pinned" ? (
            pinnedFeatures.length > 0 ? (
              <div>
                <div className="mb-3 flex items-center justify-between px-0.5">
                  <div>
                    <p className="text-xs font-bold text-white">{t(locale, "nav.cat.pinned")}</p>
                    <p className="text-[11px] text-slate-400">
                      Your quick-access shortcuts across CineBridge
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">{pinnedFeatures.map(renderCard)}</div>
              </div>
            ) : (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-6 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
                  <Pin className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-white">No pinned features yet</p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">
                  Hover any feature card and click the pin icon to keep your favorite tools right here.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("all")}
                  className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
                >
                  Browse All Features
                </button>
              </div>
            )
          ) : activeTab === "all" ? (
            <div className="space-y-4">
              {pinnedFeatures.length > 0 && (
                <section>
                  <p className="mb-2 flex items-center gap-1.5 px-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-300/90">
                    <Pin className="h-3 w-3 fill-amber-300" aria-hidden="true" />
                    Pinned Favorites
                  </p>
                  <div className="grid grid-cols-2 gap-2">{pinnedFeatures.map(renderCard)}</div>
                </section>
              )}

              {EXPLORE_CATEGORIES.map((cat) => {
                const items = EXPLORE_FEATURES.filter((f) => f.category === cat.id);
                return (
                  <section key={cat.id}>
                    <div className="mb-2 flex items-center justify-between px-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        {t(locale, cat.labelKey)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab(cat.id)}
                        className="text-[10px] font-semibold text-slate-500 transition hover:text-amber-300"
                      >
                        Focus ({items.length})
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">{items.map(renderCard)}</div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div>
              {activeCategoryMeta && (
                <div className="mb-3 px-0.5">
                  <p className="text-xs font-bold text-white">
                    {t(locale, activeCategoryMeta.labelKey)}
                  </p>
                  <p className="text-[11px] text-slate-400">{activeCategoryMeta.subtitle}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">{visibleFeatures.map(renderCard)}</div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Platform & Full Hub Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          {PLATFORM_LINKS.map(({ href, labelKey, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              role="menuitem"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-white/20 hover:text-white"
            >
              <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {t(locale, labelKey)}
            </Link>
          ))}

          {(userRole === "ADMIN" || userRole === "MODERATOR") && (
            <Link
              href="/admin"
              role="menuitem"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-400/20"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              {userRole === "ADMIN" ? t(locale, "nav.admin") : t(locale, "nav.moderation")}
            </Link>
          )}
        </div>

        <Link
          href="/explore"
          role="menuitem"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/12 px-3 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-400/20"
        >
          {t(locale, "nav.exploreAll")}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

interface ExploreMobileBrowserProps {
  pathname: string;
  locale: LocaleCode;
  onNavigate: () => void;
  compact?: boolean;
}

export function ExploreMobileBrowser({
  pathname,
  locale,
  onNavigate,
  compact = false,
}: ExploreMobileBrowserProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<DesktopFilterTab>("all");
  const { pinnedFeatures, togglePin, isPinned } = useExplorePins();

  const isSearching = query.trim().length > 0;
  const filtered = useMemo(() => {
    if (isSearching) return filterExploreFeatures(EXPLORE_FEATURES, query, locale);
    if (category === "pinned") return pinnedFeatures;
    if (category === "all") return [...EXPLORE_FEATURES];
    return EXPLORE_FEATURES.filter((f) => f.category === category);
  }, [isSearching, query, locale, category, pinnedFeatures]);

  const renderMobileTile = (item: ExploreFeature) => {
    const Icon = item.icon;
    const active = pathname.startsWith(item.href);
    const pinned = isPinned(item.id);
    return (
      <div
        key={item.id}
        className={`relative flex items-center rounded-2xl border transition ${
          active
            ? "border-amber-400/45 bg-amber-400/12 text-white"
            : "border-white/[0.07] bg-[#131826] text-slate-200 hover:border-white/20"
        }`}
      >
        <Link
          href={item.href}
          onClick={onNavigate}
          className={`flex min-w-0 flex-1 items-center gap-2.5 ${compact ? "p-2 pr-7" : "p-2.5 pr-8"}`}
        >
          <span
            className={`flex shrink-0 items-center justify-center rounded-xl ${item.accent} ${
              compact ? "h-7 w-7" : "h-8 w-8"
            }`}
          >
            <Icon className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <span className="truncate text-xs font-bold">{t(locale, item.labelKey)}</span>
              {!compact && <FeatureMicroBadge badge={item.badge} />}
            </div>
            {!compact && (
              <p className="mt-0.5 truncate text-[10px] text-slate-400">{item.description}</p>
            )}
          </div>
        </Link>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            togglePin(item.id);
          }}
          aria-label={pinned ? `Unpin ${t(locale, item.labelKey)}` : `Pin ${t(locale, item.labelKey)}`}
          className={`absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg transition ${
            pinned ? "text-amber-300" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          <Pin className={`h-3 w-3 ${pinned ? "fill-amber-300" : ""}`} aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Compact Instant Filter Input */}
      <div className="flex items-center gap-2 rounded-2xl border border-white/[0.09] bg-[#131826] px-3 py-2">
        <Search className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter features..."
          className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
        />
        {isSearching && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="text-slate-400 hover:text-white"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Horizontal Category Filter Pills */}
      {!isSearching && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
              category === "all"
                ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40"
                : "bg-white/[0.05] text-slate-300"
            }`}
          >
            {t(locale, "nav.cat.all")} ({EXPLORE_FEATURES.length})
          </button>

          {pinnedFeatures.length > 0 && (
            <button
              type="button"
              onClick={() => setCategory("pinned")}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                category === "pinned"
                  ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40"
                  : "bg-white/[0.05] text-amber-200/80"
              }`}
            >
              <Pin className="h-3 w-3 fill-amber-300" aria-hidden="true" />
              {t(locale, "nav.cat.pinned")} ({pinnedFeatures.length})
            </button>
          )}

          {EXPLORE_CATEGORIES.map((cat) => {
            const count = EXPLORE_FEATURES.filter((f) => f.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                  category === cat.id
                    ? "bg-white/15 text-white ring-1 ring-white/25"
                    : "bg-white/[0.05] text-slate-300"
                }`}
              >
                {t(locale, cat.labelKey)} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Categorized or Filtered Grid */}
      {isSearching ? (
        filtered.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">{filtered.map(renderMobileTile)}</div>
        ) : (
          <p className="py-4 text-center text-xs text-slate-400">
            No features match &ldquo;{query}&rdquo;.
          </p>
        )
      ) : category === "all" ? (
        <div className="space-y-3.5">
          {EXPLORE_CATEGORIES.map((cat) => {
            const items = EXPLORE_FEATURES.filter((f) => f.category === cat.id);
            return (
              <div key={cat.id}>
                <p className="mb-1.5 px-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t(locale, cat.labelKey)}
                </p>
                <div className="grid grid-cols-2 gap-2">{items.map(renderMobileTile)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">{filtered.map(renderMobileTile)}</div>
      )}

      {/* Platform + Full Hub Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
        <div className="flex items-center gap-1.5">
          {PLATFORM_LINKS.map(({ href, labelKey, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#131826] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300"
            >
              <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {t(locale, labelKey)}
            </Link>
          ))}
        </div>

        <Link
          href="/explore"
          onClick={onNavigate}
          className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-400/12 px-3 py-1.5 text-[11px] font-bold text-amber-200"
        >
          {t(locale, "nav.exploreAll")}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
