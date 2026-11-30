"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Clock,
  Compass,
  Pin,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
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
import { t } from "@/lib/i18n";

type HubFilter = "all" | "pinned" | ExploreCategoryId;

export default function ExploreHubPage() {
  const { locale } = useAuth();
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<HubFilter>("all");
  const { pinnedFeatures, togglePin, isPinned } = useExplorePins();
  const recentFeatures = useRecentExplore();

  const isSearching = query.trim().length > 0;

  const filteredFeatures = useMemo(() => {
    if (isSearching) return filterExploreFeatures(EXPLORE_FEATURES, query, locale);
    if (activeCategory === "pinned") return pinnedFeatures;
    if (activeCategory === "all") return [...EXPLORE_FEATURES];
    return EXPLORE_FEATURES.filter((item) => item.category === activeCategory);
  }, [isSearching, query, locale, activeCategory, pinnedFeatures]);

  const spotlightFeatures = useMemo(
    () => EXPLORE_FEATURES.filter((f) => f.badge === "AI" || f.badge === "NEW").slice(0, 3),
    [],
  );

  const renderFeatureCard = (item: ExploreFeature) => {
    const Icon = item.icon;
    const pinned = isPinned(item.id);
    const catMeta = EXPLORE_CATEGORIES.find((c) => c.id === item.category);
    return (
      <div
        key={item.id}
        className="group relative flex flex-col justify-between rounded-3xl border border-white/[0.08] bg-gradient-to-b from-[#111626] to-[#0b0f19] p-5 transition duration-200 hover:-translate-y-0.5 hover:border-amber-400/35 hover:shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
      >
        <button
          type="button"
          onClick={() => togglePin(item.id)}
          title={pinned ? "Unpin from Explore favorites" : "Pin to Explore favorites"}
          aria-label={pinned ? `Unpin ${t(locale, item.labelKey)}` : `Pin ${t(locale, item.labelKey)}`}
          className={`absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-xl border transition ${
            pinned
              ? "border-amber-400/40 bg-amber-400/20 text-amber-300"
              : "border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white"
          }`}
        >
          <Pin className={`h-3.5 w-3.5 ${pinned ? "fill-amber-300" : ""}`} aria-hidden="true" />
        </button>

        <Link href={item.href} className="flex flex-1 flex-col">
          <div className="flex items-center gap-3 pr-10">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition group-hover:scale-105 ${item.accent}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-base font-bold text-white group-hover:text-amber-200">
                  {t(locale, item.labelKey)}
                </h3>
                {item.badge === "AI" && (
                  <span className="rounded-md border border-sky-400/35 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-200">
                    AI
                  </span>
                )}
                {item.badge === "NEW" && (
                  <span className="rounded-md border border-amber-400/35 bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                    NEW
                  </span>
                )}
              </div>
              {catMeta && (
                <p className="mt-0.5 text-[11px] font-medium text-slate-400">
                  {t(locale, catMeta.labelKey)}
                </p>
              )}
            </div>
          </div>

          <p className="mt-3.5 flex-1 text-sm leading-relaxed text-slate-300">
            {item.description}
          </p>

          <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs font-semibold text-amber-300/90">
            <span>Open feature</span>
            <ArrowUpRight className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </Link>
      </div>
    );
  };

  return (
    <main className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#121829] via-[#0c101b] to-[#0a0d16] p-6 sm:p-8">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-500/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              CineBridge Directory · {EXPLORE_FEATURES.length} Features &amp; Growing
            </div>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Explore Everything in CineBridge
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
              Browse every AI studio tool, daily cinema game, interactive map, tracking deck, and
              community club. Pin your favorites to keep them at the top of your Explore menu.
            </p>
          </div>

          {/* Search Bar */}
          <div className="w-full lg:w-96">
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.12] bg-black/35 px-4 py-3 focus-within:border-amber-400/50">
              <Search className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search features, games, AI tools..."
                className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="relative mt-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActiveCategory("all");
            }}
            className={`rounded-full px-4 py-2 text-xs font-bold transition ${
              !isSearching && activeCategory === "all"
                ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-md shadow-amber-500/20"
                : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {t(locale, "nav.cat.all")} ({EXPLORE_FEATURES.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActiveCategory("pinned");
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
              !isSearching && activeCategory === "pinned"
                ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/50"
                : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            <Pin className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            {t(locale, "nav.cat.pinned")} ({pinnedFeatures.length})
          </button>

          {EXPLORE_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const count = EXPLORE_FEATURES.filter((f) => f.category === cat.id).length;
            const active = !isSearching && activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveCategory(cat.id);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-white/15 text-white ring-1 ring-white/25"
                    : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${cat.badgeColor}`} aria-hidden="true" />
                {t(locale, cat.labelKey)} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* New & Spotlight Strip (when viewing All with no search) */}
      {!isSearching && activeCategory === "all" && (
        <section className="mt-8 grid gap-4 md:grid-cols-2">
          {/* Recently Visited */}
          {recentFeatures.length > 0 && (
            <div className="rounded-3xl border border-white/[0.08] bg-[#0e1320] p-5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <Clock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Jump Back In
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {recentFeatures.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="flex items-center gap-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/35 hover:text-white"
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${item.accent}`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="truncate">{t(locale, item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Latest Launches */}
          <div
            className={`rounded-3xl border border-amber-400/20 bg-gradient-to-br from-amber-500/10 via-[#0e1320] to-[#0e1320] p-5 ${
              recentFeatures.length === 0 ? "md:col-span-2" : ""
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Latest Releases
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {spotlightFeatures.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-black/25 px-3 py-2.5 text-xs font-bold text-white transition hover:border-amber-400/40 hover:bg-black/40"
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="truncate">{t(locale, item.labelKey)}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Main Content */}
      <div className="mt-8 space-y-10">
        {isSearching ? (
          filteredFeatures.length > 0 ? (
            <section>
              <p className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                {filteredFeatures.length} matching{" "}
                {filteredFeatures.length === 1 ? "feature" : "features"}
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredFeatures.map(renderFeatureCard)}
              </div>
            </section>
          ) : (
            <div className="rounded-3xl border border-white/[0.08] bg-[#0e1320] p-12 text-center">
              <p className="text-base font-bold text-white">No features found for &ldquo;{query}&rdquo;</p>
              <p className="mt-1 text-sm text-slate-400">
                Try keywords like bingo, map, oscars, detective, diary, or clubs.
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/25"
              >
                Reset Search
              </button>
            </div>
          )
        ) : activeCategory === "pinned" ? (
          pinnedFeatures.length > 0 ? (
            <section>
              <div className="mb-4 flex items-center gap-2">
                <Pin className="h-4 w-4 fill-amber-300 text-amber-300" />
                <h2 className="text-xl font-bold text-white">Pinned Favorites</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pinnedFeatures.map(renderFeatureCard)}
              </div>
            </section>
          ) : (
            <div className="rounded-3xl border border-white/[0.08] bg-[#0e1320] p-12 text-center">
              <p className="text-base font-bold text-white">No pinned features yet</p>
              <p className="mt-1 text-sm text-slate-400">
                Click the pin icon on any card below to add it to your quick-launch favorites.
              </p>
              <button
                type="button"
                onClick={() => setActiveCategory("all")}
                className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/15 px-4 py-2 text-xs font-bold text-amber-200"
              >
                View All Features
              </button>
            </div>
          )
        ) : activeCategory === "all" ? (
          <>
            {pinnedFeatures.length > 0 && (
              <section>
                <div className="mb-4 flex items-center gap-2">
                  <Pin className="h-4 w-4 fill-amber-300 text-amber-300" aria-hidden="true" />
                  <h2 className="text-lg font-extrabold text-white">Pinned Favorites</h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {pinnedFeatures.map(renderFeatureCard)}
                </div>
              </section>
            )}

            {EXPLORE_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const items = EXPLORE_FEATURES.filter((f) => f.category === cat.id);
              return (
                <section key={cat.id}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${cat.accent}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="text-lg font-extrabold text-white">
                          {t(locale, cat.labelKey)}
                        </h2>
                        <p className="text-xs text-slate-400">{cat.subtitle}</p>
                      </div>
                    </div>
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs font-semibold text-slate-400">
                      {items.length} tools
                    </span>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map(renderFeatureCard)}
                  </div>
                </section>
              );
            })}
          </>
        ) : (
          <section>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredFeatures.map(renderFeatureCard)}
            </div>
          </section>
        )}

        {/* Platform & Developer Section */}
        <section className="border-t border-white/[0.08] pt-8">
          <p className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-400">
            Platform &amp; Ecosystem
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {PLATFORM_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="group flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0e1320] p-4 transition hover:border-white/20 hover:bg-[#13192b]"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.accent}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-white">{t(locale, item.labelKey)}</p>
                      <p className="text-xs text-slate-400">{item.description}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition group-hover:text-amber-300" />
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
