"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Calendar,
  ChevronDown,
  Clapperboard,
  Code2,
  Compass,
  CreditCard,
  Download,
  ExternalLink,
  Flame,
  FolderHeart,
  Gamepad2,
  GitBranch,
  Globe,
  Grid3X3,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  Newspaper,
  PanelBottom,
  PanelTop,
  ScanSearch,
  Search,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Ticket,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { AlertsBell } from "./alerts/alerts-bell";
import { useAuth } from "./auth-provider";
import { useNavigationPreferences } from "./navigation-provider";
import { AvatarDisplay } from "./profile/profile-theme";
import { usePwaInstall } from "./pwa-provider";
import { UniversalCommandPalette } from "./search/universal-command-palette";

const CORE_NAV = [
  { href: "/", labelKey: "nav.discover", icon: Compass },
  { href: "/news", labelKey: "nav.news", icon: Newspaper },
  { href: "/companion", labelKey: "nav.companion", icon: Sparkles },
  { href: "/library", labelKey: "nav.library", icon: Bookmark },
] as const;

const PERSONAL_EXPLORE = [
  {
    href: "/detective",
    labelKey: "nav.detective",
    description: "AI 'What Was That Movie?' scene & plot detective",
    icon: ScanSearch,
    accent: "text-sky-300 bg-sky-500/20",
  },
  {
    href: "/atlas",
    labelKey: "nav.atlas",
    description: "Interactive scratch-off World Cinema Map & country passport",
    icon: Globe,
    accent: "text-amber-300 bg-amber-500/20",
  },
  {
    href: "/bingo",
    labelKey: "nav.bingo",
    description: "Interactive 5×5 poster-stamped Film Bingo challenge",
    icon: Grid3X3,
    accent: "text-fuchsia-300 bg-fuchsia-500/20",
  },
  {
    href: "/daily",
    labelKey: "nav.daily",
    description: "Daily mystery movie game, streaks & friend leaderboards",
    icon: Gamepad2,
    accent: "text-emerald-300 bg-emerald-500/20",
  },
  {
    href: "/wrapped",
    labelKey: "nav.wrapped",
    description: "6-card Cinema Story deck & 9:16 PNG export",
    icon: Sparkles,
    accent: "text-amber-300 bg-amber-400/20",
  },
  {
    href: "/matchmaker",
    labelKey: "nav.matchmaker",
    description: "Tinder-style movie night swipe rooms with friends",
    icon: Flame,
    accent: "text-rose-300 bg-rose-500/20",
  },
  {
    href: "/diary",
    labelKey: "nav.diary",
    description: "Private screenings, ticket stubs & cinema visits",
    icon: Ticket,
    accent: "text-amber-300 bg-amber-400/15",
  },
  {
    href: "/collections",
    labelKey: "nav.collections",
    description: "Curated movie shelves & collaborative lists",
    icon: FolderHeart,
    accent: "text-violet-300 bg-violet-400/15",
  },
  {
    href: "/calendar",
    labelKey: "nav.calendar",
    description: "Upcoming episode air dates & premieres",
    icon: Calendar,
    accent: "text-sky-300 bg-sky-400/15",
  },
] as const;

const COMMUNITY_EXPLORE = [
  {
    href: "/connections",
    labelKey: "nav.connections",
    description: "Six Degrees path finder & Link It! movie puzzle",
    icon: GitBranch,
    accent: "text-sky-300 bg-sky-500/20",
  },
  {
    href: "/brackets",
    labelKey: "nav.brackets",
    description: "16-film knockout tournaments & global Elo rankings",
    icon: Swords,
    accent: "text-orange-300 bg-orange-500/20",
  },
  {
    href: "/predictions",
    labelKey: "nav.predictions",
    description: "Oscars, Golden Globes & Box Office prediction leagues",
    icon: Trophy,
    accent: "text-amber-300 bg-amber-500/20",
  },
  {
    href: "/members",
    labelKey: "nav.members",
    description: "Find CineBridge friends, Taste Twins & archetypes",
    icon: Users,
    accent: "text-amber-300 bg-amber-400/15",
  },
  {
    href: "/feed",
    labelKey: "nav.community",
    description: "Cinephile reviews, discussions & activity feed",
    icon: MessageSquare,
    accent: "text-emerald-300 bg-emerald-400/15",
  },
  {
    href: "/people",
    labelKey: "nav.people",
    description: "Actors, directors, filmographies & press",
    icon: User,
    accent: "text-rose-300 bg-rose-400/15",
  },
  {
    href: "/clubs",
    labelKey: "nav.clubs",
    description: "Film clubs, movie night polls & RSVPs",
    icon: Users,
    accent: "text-teal-300 bg-teal-400/15",
  },
] as const;

const PLATFORM_EXPLORE = [
  {
    href: "/billing",
    labelKey: "nav.plans",
    description: "Memberships & cinema partners",
    icon: CreditCard,
    accent: "text-indigo-300 bg-indigo-400/15",
  },
  {
    href: "/developer",
    labelKey: "nav.developers",
    description: "API keys, webhooks & SDKs",
    icon: Code2,
    accent: "text-cyan-300 bg-cyan-400/15",
  },
] as const;

const ALL_EXPLORE_LINKS = [...PERSONAL_EXPLORE, ...COMMUNITY_EXPLORE, ...PLATFORM_EXPLORE];

const REGIONS = [
  { code: "GE", label: "Georgia", currency: "GEL" },
  { code: "US", label: "United States", currency: "USD" },
  { code: "GB", label: "United Kingdom", currency: "GBP" },
  { code: "DE", label: "Germany", currency: "EUR" },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const { account, country, setCountry, locale, setLocale, logout } = useAuth();
  const { canInstall, promptInstall } = usePwaInstall();
  const { mobileNavMode, setMobileNavMode } = useNavigationPreferences();

  const [openMenu, setOpenMenu] = useState<"explore" | "locale" | "account" | null>(null);
  const [mobileTopMenuOpen, setMobileTopMenuOpen] = useState(false);
  const [bottomSheetOpen, setBottomSheetOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // Close menus/sheets automatically on route change
  useEffect(() => {
    setOpenMenu(null);
    setMobileTopMenuOpen(false);
    setBottomSheetOpen(false);
    setCommandOpen(false);
  }, [pathname]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileTopMenuOpen(false);
        setBottomSheetOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const isExploreActive =
    ALL_EXPLORE_LINKS.some((item) => pathname.startsWith(item.href)) ||
    pathname.startsWith("/admin");

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#06070b] pt-[env(safe-area-inset-top)]"
      >
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
          {/* Brand */}
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/25 transition group-hover:scale-105 lg:h-9 lg:w-9">
              <Clapperboard className="h-4 w-4 lg:h-4.5 lg:w-4.5" aria-hidden="true" />
            </span>
            <span className="text-[16px] tracking-tight lg:text-[17px]">
              Cine
              <span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">
                Bridge
              </span>
            </span>
          </Link>

          {/* Streamlined Center Pill Nav (Desktop — ONLY 4 core destinations + Explore) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-1 lg:flex"
          >
            {CORE_NAV.map(({ href, labelKey, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                    active
                      ? "bg-gradient-to-r from-amber-400/20 to-orange-400/15 text-amber-200 ring-1 ring-amber-400/35"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-amber-300" : "text-slate-400"}`}
                    aria-hidden="true"
                  />
                  {t(locale, labelKey)}
                </Link>
              );
            })}

            {/* Grouped 2-Column Explore Popover */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={openMenu === "explore"}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((prev) => (prev === "explore" ? null : "explore"))}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  isExploreActive || openMenu === "explore"
                    ? "bg-white/[0.1] text-white"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <span>{t(locale, "nav.explore")}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    openMenu === "explore" ? "rotate-180 text-amber-300" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {openMenu === "explore" && (
                <div
                  role="menu"
                  className="absolute left-1/2 top-full mt-3 w-[540px] -translate-x-1/2 overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0e121c] p-4 shadow-2xl shadow-black/80"
                >
                  <div className="grid grid-cols-2 gap-4">
                    {/* Column 1: Personal */}
                    <div>
                      <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        Personal &amp; Tracking
                      </p>
                      <div className="space-y-1">
                        {PERSONAL_EXPLORE.map(({ href, labelKey, description, icon: Icon, accent }) => {
                          const active = pathname.startsWith(href);
                          return (
                            <Link
                              key={href}
                              href={href}
                              role="menuitem"
                              onClick={() => setOpenMenu(null)}
                              className={`flex items-start gap-2.5 rounded-xl px-2.5 py-2 transition ${
                                active
                                  ? "bg-amber-400/15 ring-1 ring-amber-400/30"
                                  : "hover:bg-white/[0.06]"
                              }`}
                            >
                              <span
                                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${accent}`}
                              >
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white">
                                  {t(locale, labelKey)}
                                </p>
                                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                                  {description}
                                </p>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    {/* Column 2: Community & Talent */}
                    <div>
                      <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        Community &amp; Talent
                      </p>
                      <div className="space-y-1">
                        {COMMUNITY_EXPLORE.map(({ href, labelKey, description, icon: Icon, accent }) => {
                          const active = pathname.startsWith(href);
                          return (
                            <Link
                              key={href}
                              href={href}
                              role="menuitem"
                              onClick={() => setOpenMenu(null)}
                              className={`flex items-start gap-2.5 rounded-xl px-2.5 py-2 transition ${
                                active
                                  ? "bg-amber-400/15 ring-1 ring-amber-400/30"
                                  : "hover:bg-white/[0.06]"
                              }`}
                            >
                              <span
                                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${accent}`}
                              >
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white">
                                  {t(locale, labelKey)}
                                </p>
                                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                                  {description}
                                </p>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Compact Platform Footer Strip */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                    <div className="flex items-center gap-1.5">
                      {PLATFORM_EXPLORE.map(({ href, labelKey, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          role="menuitem"
                          onClick={() => setOpenMenu(null)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-white/20 hover:text-white"
                        >
                          <Icon className="h-3.5 w-3.5 text-slate-400" />
                          {t(locale, labelKey)}
                        </Link>
                      ))}
                    </div>

                    {(account?.user.role === "ADMIN" || account?.user.role === "MODERATOR") && (
                      <Link
                        href="/admin"
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-400/20"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        {account.user.role === "ADMIN"
                          ? t(locale, "nav.admin")
                          : t(locale, "nav.moderation")}
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Right Controls: Universal ⌘K Search + Locale/Region Pill + User Avatar + Optional Top Mobile Trigger */}
          <div className="flex items-center gap-2">
            {/* Universal Command Search Trigger (⌘K on Desktop, Search Icon on Mobile) */}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setBottomSheetOpen(false);
                setCommandOpen(true);
              }}
              aria-label="Open universal search (⌘K)"
              className="group inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.11] bg-white/[0.04] px-2.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/45 hover:bg-white/[0.08] hover:text-white active:scale-95 sm:h-8 sm:px-3"
            >
              <Search
                className="h-3.5 w-3.5 text-amber-300 transition group-hover:scale-105"
                aria-hidden="true"
              />
              <span className="hidden text-slate-300 sm:inline">{t(locale, "nav.search")}</span>
              <kbd className="hidden rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 lg:inline-block">
                ⌘K
              </kbd>
            </button>

            {/* Real PWA Push & Release Radar Alerts Bell */}
            <AlertsBell />

            {/* Locale, Region & Mobile Nav Preference Popover */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={openMenu === "locale"}
                aria-label="Language and region settings"
                onClick={() => setOpenMenu((prev) => (prev === "locale" ? null : "locale"))}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-400/40 hover:bg-white/[0.08] sm:px-3"
              >
                <Globe className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span className="font-semibold">{locale === "en" ? "EN" : "ქარ"}</span>
                <span className="hidden text-slate-600 sm:inline">·</span>
                <span className="hidden text-slate-300 sm:inline">{country}</span>
              </button>

              {openMenu === "locale" && (
                <div className="absolute right-0 top-full mt-3 w-64 rounded-2xl border border-white/[0.1] bg-[#0e121c] p-3.5 shadow-2xl shadow-black/75">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Language
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLocale("en")}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        locale === "en"
                          ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-white/[0.03] text-slate-300 hover:text-white"
                      }`}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocale("ka")}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        locale === "ka"
                          ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-white/[0.03] text-slate-300 hover:text-white"
                      }`}
                    >
                      ქართული
                    </button>
                  </div>

                  <p className="mt-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Region
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {REGIONS.map((reg) => (
                      <button
                        key={reg.code}
                        type="button"
                        onClick={() => {
                          setCountry(reg.code);
                          setOpenMenu(null);
                        }}
                        className={`rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                          country === reg.code
                            ? "border-amber-400/50 bg-amber-400/15 font-semibold text-amber-200"
                            : "border-white/10 bg-white/[0.03] text-slate-300 hover:text-white"
                        }`}
                      >
                        <span className="font-mono text-[11px]">{reg.code}</span>{" "}
                        <span className="text-slate-400">{reg.currency}</span>
                      </button>
                    ))}
                  </div>

                  {/* Mobile Nav Style Preference (visible on mobile/tablet!) */}
                  <div className="mt-3.5 border-t border-white/[0.07] pt-3 lg:hidden">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Mobile Navigation Bar
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileNavMode("bottom");
                          setOpenMenu(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          mobileNavMode === "bottom"
                            ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                            : "border-white/10 bg-white/[0.03] text-slate-300"
                        }`}
                      >
                        <PanelBottom className="h-3.5 w-3.5" />
                        Bottom
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileNavMode("top");
                          setOpenMenu(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          mobileNavMode === "top"
                            ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                            : "border-white/10 bg-white/[0.03] text-slate-300"
                        }`}
                      >
                        <PanelTop className="h-3.5 w-3.5" />
                        Top Menu
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="hidden items-center gap-1.5 rounded-full border border-teal-400/35 bg-teal-500/15 px-3 py-1.5 text-xs font-semibold text-teal-200 transition hover:bg-teal-500/25 xl:inline-flex"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Install
              </button>
            )}

            {/* Authenticated Account Dropdown OR Sign In / Sign Up */}
            {account ? (
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={openMenu === "account"}
                  aria-haspopup="menu"
                  onClick={() => setOpenMenu((prev) => (prev === "account" ? null : "account"))}
                  className={`flex items-center gap-2 rounded-full border p-1 pr-2.5 transition ${
                    pathname.startsWith("/profile") || openMenu === "account"
                      ? "border-amber-400/50 bg-amber-400/15"
                      : "border-white/[0.1] bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]"
                  }`}
                >
                  <AvatarDisplay
                    avatarAssetKey={account.profile.avatarAssetKey}
                    displayName={account.profile.displayName}
                    username={account.profile.username}
                    size="xs"
                    className="!h-7 !w-7 !rounded-full"
                  />
                  <span className="hidden max-w-[100px] truncate text-xs font-semibold text-white sm:inline">
                    {account.profile.displayName}
                  </span>
                  <ChevronDown
                    className={`hidden h-3.5 w-3.5 text-slate-400 transition-transform sm:inline ${
                      openMenu === "account" ? "rotate-180 text-amber-300" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {openMenu === "account" && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-3 w-64 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0e121c] shadow-2xl shadow-black/80"
                  >
                    <div className="border-b border-white/[0.07] bg-white/[0.02] px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <AvatarDisplay
                          avatarAssetKey={account.profile.avatarAssetKey}
                          displayName={account.profile.displayName}
                          username={account.profile.username}
                          size="sm"
                          className="!rounded-full"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-white">
                            {account.profile.displayName}
                          </p>
                          <p className="truncate text-xs text-slate-400">
                            @{account.profile.username}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="p-1.5">
                      <Link
                        href="/profile"
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        <User className="h-4 w-4 text-amber-300" />
                        {t(locale, "nav.profile")}
                      </Link>
                      <Link
                        href={`/u/${encodeURIComponent(account.profile.username)}`}
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        <ExternalLink className="h-4 w-4 text-rose-300" />
                        Public Showcase
                      </Link>
                      <Link
                        href="/profile?tab=settings"
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        <Settings className="h-4 w-4 text-slate-400" />
                        {t(locale, "nav.settings")}
                      </Link>
                      <Link
                        href="/diary"
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        <Ticket className="h-4 w-4 text-slate-400" />
                        {t(locale, "nav.diary")}
                      </Link>
                    </div>

                    <div className="border-t border-white/[0.07] p-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null);
                          void logout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/15"
                      >
                        <LogOut className="h-4 w-4" />
                        {t(locale, "nav.signOut")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.07] hover:text-white"
                >
                  {t(locale, "nav.signIn")}
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105"
                >
                  {t(locale, "nav.signUp")}
                </Link>
              </div>
            )}

            {/* Classic Top Hamburger Button (shown ONLY when user chooses Top Menu mode on mobile!) */}
            {mobileNavMode === "top" && (
              <button
                type="button"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileTopMenuOpen}
                onClick={() => setMobileTopMenuOpen((prev) => !prev)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 lg:hidden"
              >
                {mobileTopMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            )}
          </div>
        </div>

        {/* Classic Mobile Top Drawer (active ONLY when mobileNavMode === "top") */}
        {mobileNavMode === "top" && mobileTopMenuOpen && (
          <div className="border-t border-white/[0.08] bg-[#0a0d15] px-4 py-4 lg:hidden">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {CORE_NAV.map(({ href, labelKey, icon: Icon }) => {
                  const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileTopMenuOpen(false)}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold ${
                        active
                          ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/35"
                          : "bg-white/[0.03] text-slate-200 hover:bg-white/[0.07]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {t(locale, labelKey)}
                    </Link>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {ALL_EXPLORE_LINKS.map(({ href, labelKey, icon: Icon, accent }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileTopMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                  >
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${accent}`}>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="truncate">{t(locale, labelKey)}</span>
                  </Link>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileNavMode("bottom");
                  setMobileTopMenuOpen(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-400/12 px-3 py-2.5 text-xs font-bold text-amber-200"
              >
                <PanelBottom className="h-4 w-4" />
                Switch to Bottom App Bar
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ============================================================
          NATIVE MOBILE / PWA BOTTOM TAB BAR (Default on < lg screens)
      ============================================================ */}
      {mobileNavMode === "bottom" && (
        <>
          <nav
            aria-label="Mobile bottom navigation"
            className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.1] bg-[#080b13]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_rgba(0,0,0,0.65)] lg:hidden"
          >
            <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-1.5">
              {CORE_NAV.map(({ href, labelKey, icon: Icon }) => {
                const active =
                  !bottomSheetOpen &&
                  (href === "/" ? pathname === "/" : pathname.startsWith(href));
                const isAi = href === "/companion";
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setBottomSheetOpen(false)}
                    className={`group flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 transition-transform active:scale-90 touch-manipulation ${
                      active ? "text-amber-300" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                        active
                          ? "bg-gradient-to-r from-amber-400/25 to-orange-400/20 text-amber-300 ring-1 ring-amber-400/40"
                          : isAi
                            ? "bg-amber-400/10 text-amber-200/90"
                            : "bg-transparent"
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                    </span>
                    <span className="text-[10px] font-bold leading-none tracking-tight">
                      {t(locale, labelKey)}
                    </span>
                  </Link>
                );
              })}

              {/* 5th Tab: More / All Features Bottom Sheet */}
              <button
                type="button"
                aria-expanded={bottomSheetOpen}
                onClick={() => setBottomSheetOpen((v) => !v)}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 transition-transform active:scale-90 touch-manipulation ${
                  bottomSheetOpen || isExploreActive
                    ? "text-amber-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span
                  className={`flex h-8 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                    bottomSheetOpen || isExploreActive
                      ? "bg-gradient-to-r from-amber-400/25 to-orange-400/20 text-amber-300 ring-1 ring-amber-400/40"
                      : "bg-transparent"
                  }`}
                >
                  {bottomSheetOpen ? (
                    <X className="h-[19px] w-[19px]" aria-hidden="true" />
                  ) : (
                    <LayoutGrid className="h-[19px] w-[19px]" aria-hidden="true" />
                  )}
                </span>
                <span className="text-[10px] font-bold leading-none tracking-tight">
                  {t(locale, "nav.explore")}
                </span>
              </button>
            </div>
          </nav>

          {/* Native Slide-Up "More" Bottom Sheet */}
          {bottomSheetOpen && (
            <div className="fixed inset-0 z-40 flex flex-col justify-end lg:hidden">
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setBottomSheetOpen(false)}
                className="absolute inset-0 bg-black/70"
              />
              <div className="cb-sheet-enter relative z-10 max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-white/[0.12] bg-[#0c101a] px-5 pb-24 pt-3 shadow-2xl">
                {/* Drag Handle */}
                <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />

                <div className="flex items-center justify-between">
                  <p className="text-sm font-extrabold text-white">Explore CineBridge</p>
                  <button
                    type="button"
                    onClick={() => setBottomSheetOpen(false)}
                    className="rounded-xl border border-white/10 p-1.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Personal & Community Grid */}
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  {ALL_EXPLORE_LINKS.map(({ href, labelKey, icon: Icon, accent }) => {
                    const active = pathname.startsWith(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setBottomSheetOpen(false)}
                        className={`flex items-center gap-2.5 rounded-2xl border p-3 transition active:scale-[0.98] ${
                          active
                            ? "border-amber-400/45 bg-amber-400/12 text-white"
                            : "border-white/[0.07] bg-[#131826] text-slate-200 hover:border-white/20"
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="truncate text-xs font-bold">{t(locale, labelKey)}</span>
                      </Link>
                    );
                  })}

                  {account && (
                    <Link
                      href="/profile"
                      onClick={() => setBottomSheetOpen(false)}
                      className="flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-[#131826] p-3 text-slate-200"
                    >
                      <AvatarDisplay
                        avatarAssetKey={account.profile.avatarAssetKey}
                        displayName={account.profile.displayName}
                        username={account.profile.username}
                        size="sm"
                      />
                      <span className="truncate text-xs font-bold">{t(locale, "nav.profile")}</span>
                    </Link>
                  )}

                  {(account?.user.role === "ADMIN" || account?.user.role === "MODERATOR") && (
                    <Link
                      href="/admin"
                      onClick={() => setBottomSheetOpen(false)}
                      className="flex items-center gap-2.5 rounded-2xl border border-rose-400/25 bg-rose-500/10 p-3 text-rose-200"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-400/20">
                        <Shield className="h-4 w-4" />
                      </span>
                      <span className="truncate text-xs font-bold">
                        {account.user.role === "ADMIN"
                          ? t(locale, "nav.admin")
                          : t(locale, "nav.moderation")}
                      </span>
                    </Link>
                  )}
                </div>

                {/* Mobile Navigation Layout Switcher */}
                <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#131826]/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Navigation Bar Position
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMobileNavMode("bottom")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/20 px-3 py-2 text-xs font-bold text-amber-200"
                    >
                      <PanelBottom className="h-3.5 w-3.5" />
                      Bottom Dock
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileNavMode("top");
                        setBottomSheetOpen(false);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-300"
                    >
                      <PanelTop className="h-3.5 w-3.5" />
                      Top Menu
                    </button>
                  </div>
                </div>

                {canInstall && (
                  <button
                    type="button"
                    onClick={() => {
                      setBottomSheetOpen(false);
                      void promptInstall();
                    }}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-teal-400/35 bg-teal-500/15 py-3 text-xs font-bold text-teal-200"
                  >
                    <Download className="h-4 w-4" />
                    Install CineBridge App (PWA)
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Global Universal Command Search Palette (⌘K / Ctrl+K) */}
      <UniversalCommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </>
  );
}
