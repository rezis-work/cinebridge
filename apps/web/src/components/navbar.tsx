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
  FolderHeart,
  Globe,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Shield,
  Sparkles,
  Ticket,
  User,
  Users,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { useAuth } from "./auth-provider";
import { usePwaInstall } from "./pwa-provider";

const PRIMARY_NAV = [
  { href: "/", labelKey: "nav.discover", icon: Compass },
  { href: "/library", labelKey: "nav.library", icon: Bookmark },
  { href: "/diary", labelKey: "nav.diary", icon: Ticket },
  { href: "/collections", labelKey: "nav.collections", icon: FolderHeart },
  { href: "/feed", labelKey: "nav.community", icon: MessageSquare },
];

const EXPLORE_NAV = [
  {
    href: "/people",
    labelKey: "nav.people",
    description: "Browse actors, directors & full filmographies",
    icon: User,
    accent: "text-rose-300 bg-rose-400/15",
  },
  {
    href: "/companion",
    labelKey: "nav.companion",
    description: "Grounded AI recommendations & ticket parser",
    icon: Sparkles,
    accent: "text-amber-300 bg-amber-400/15",
  },
  {
    href: "/clubs",
    labelKey: "nav.clubs",
    description: "Film clubs, movie night polls & RSVPs",
    icon: Users,
    accent: "text-teal-300 bg-teal-400/15",
  },
  {
    href: "/calendar",
    labelKey: "nav.calendar",
    description: "Upcoming episode air dates & schedule",
    icon: Calendar,
    accent: "text-sky-300 bg-sky-400/15",
  },
  {
    href: "/billing",
    labelKey: "nav.plans",
    description: "Memberships, entitlements & cinema partners",
    icon: CreditCard,
    accent: "text-violet-300 bg-violet-400/15",
  },
  {
    href: "/developer",
    labelKey: "nav.developers",
    description: "Licensed API keys, webhooks & SDKs",
    icon: Code2,
    accent: "text-emerald-300 bg-emerald-400/15",
  },
];

const REGIONS = [
  { code: "GE", label: "Georgia", currency: "GEL" },
  { code: "US", label: "United States", currency: "USD" },
  { code: "GB", label: "United Kingdom", currency: "GBP" },
  { code: "DE", label: "Germany", currency: "EUR" },
];

function getInitials(displayName: string, username: string): string {
  const source = displayName.trim() || username.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Navbar() {
  const pathname = usePathname();
  const { account, country, setCountry, locale, setLocale, logout } = useAuth();
  const { canInstall, promptInstall } = usePwaInstall();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<"explore" | "locale" | "account" | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  // Close menus on route change
  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [pathname]);

  // Close menus on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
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
    EXPLORE_NAV.some((item) => pathname.startsWith(item.href)) || pathname.startsWith("/admin");

  const initials = account
    ? getInitials(account.profile.displayName, account.profile.username)
    : "";

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#06070b]/95 lg:bg-[#06070b]/85 lg:backdrop-blur-md"
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight text-white"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/25 transition group-hover:scale-105">
            <Clapperboard className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="text-[17px] tracking-tight">
            Cine
            <span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">
              Bridge
            </span>
          </span>
        </Link>

        {/* Center Floating Glass Pill Nav (Desktop) */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-1 lg:flex"
        >
          {PRIMARY_NAV.map(({ href, labelKey, icon: Icon }) => {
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

          {/* Explore Popover Trigger */}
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
                className="absolute left-1/2 top-full mt-3 w-80 -translate-x-1/2 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0e121c] p-2 shadow-2xl shadow-black/75"
              >
                <div className="space-y-1">
                  {EXPLORE_NAV.map(({ href, labelKey, description, icon: Icon, accent }) => {
                    const active = pathname.startsWith(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        role="menuitem"
                        className={`flex items-start gap-3 rounded-xl px-3 py-2.5 transition ${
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
                          <p className="text-xs font-semibold text-white">{t(locale, labelKey)}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                            {description}
                          </p>
                        </div>
                      </Link>
                    );
                  })}

                  {(account?.user.role === "ADMIN" || account?.user.role === "MODERATOR") && (
                    <Link
                      href="/admin"
                      role="menuitem"
                      className="flex items-start gap-3 rounded-xl border-t border-white/[0.07] px-3 py-2.5 pt-3 transition hover:bg-white/[0.06]"
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-400/15 text-rose-300">
                        <Shield className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-white">
                          {account.user.role === "ADMIN"
                            ? t(locale, "nav.admin")
                            : t(locale, "nav.moderation")}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Catalog sync, rights gate &amp; moderation queue
                        </p>
                      </div>
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Right Controls: Install PWA + Locale/Region Pill + User Avatar Menu */}
        <div className="flex items-center gap-2">
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="hidden items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25 md:inline-flex"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Install App
            </button>
          )}

          {/* Locale & Region Popover */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "locale"}
              aria-label="Language and region settings"
              onClick={() => setOpenMenu((prev) => (prev === "locale" ? null : "locale"))}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-400/40 hover:bg-white/[0.08]"
            >
              <Globe className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span className="font-semibold">{locale === "en" ? "EN" : "ქარ"}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">{country}</span>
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
                  Region &amp; Currency
                </p>
                <div className="mt-2 space-y-1">
                  {REGIONS.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => {
                        setCountry(r.code);
                        setOpenMenu(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition ${
                        country === r.code
                          ? "bg-amber-400/15 font-semibold text-amber-200"
                          : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {r.code} ({r.currency})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account Menu / Auth CTAs */}
          {account ? (
            <div className="relative hidden sm:block">
              <button
                type="button"
                aria-expanded={openMenu === "account"}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((prev) => (prev === "account" ? null : "account"))}
                className={`inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs font-medium transition ${
                  pathname.startsWith("/profile") || openMenu === "account"
                    ? "border-amber-400/50 bg-amber-400/15 text-white"
                    : "border-white/[0.1] bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.08]"
                }`}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-[11px] font-extrabold text-slate-950 shadow-sm">
                  {initials}
                </span>
                <span className="max-w-28 truncate font-semibold">
                  {account.profile.displayName}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    openMenu === "account" ? "rotate-180 text-amber-300" : ""
                  }`}
                />
              </button>

              {openMenu === "account" && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-3 w-64 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0e121c] shadow-2xl shadow-black/75"
                >
                  <div className="border-b border-white/[0.07] bg-gradient-to-r from-amber-500/10 to-transparent px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-xs font-extrabold text-slate-950">
                        {initials}
                      </span>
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
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <User className="h-4 w-4 text-amber-300" />
                      {t(locale, "nav.profile")}
                    </Link>
                    <Link
                      href="/profile?tab=settings"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <Settings className="h-4 w-4 text-slate-400" />
                      {t(locale, "nav.settings")}
                    </Link>
                    <Link
                      href="/library"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <Bookmark className="h-4 w-4 text-slate-400" />
                      {t(locale, "nav.library")}
                    </Link>
                    <Link
                      href="/diary"
                      role="menuitem"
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
                      onClick={() => void logout()}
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
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
              >
                {t(locale, "nav.signIn")}
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105"
              >
                {t(locale, "nav.signUp")}
              </Link>
            </div>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-slate-200 transition hover:border-amber-400/40 lg:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
          </button>
        </div>
      </div>

      {/* Mobile Slide-Down Sheet */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-white/[0.08] bg-[#0a0d15] px-4 py-4 lg:hidden"
        >
          <div className="mx-auto max-w-7xl space-y-4">
            {account && (
              <Link
                href="/profile"
                className="flex items-center justify-between rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-500/15 to-transparent p-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-xs font-extrabold text-slate-950">
                    {initials}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">{account.profile.displayName}</p>
                    <p className="text-xs text-slate-400">
                      @{account.profile.username} · View profile
                    </p>
                  </div>
                </div>
                <Settings className="h-4 w-4 text-amber-300" />
              </Link>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {PRIMARY_NAV.map(({ href, labelKey, icon: Icon }) => {
                const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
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

            <div>
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {t(locale, "nav.explore")}
              </p>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {EXPLORE_NAV.map(({ href, labelKey, icon: Icon, accent }) => (
                  <Link
                    key={href}
                    href={href}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                  >
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${accent}`}>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    {t(locale, labelKey)}
                  </Link>
                ))}
                {(account?.user.role === "ADMIN" || account?.user.role === "MODERATOR") && (
                  <Link
                    href="/admin"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-200 hover:bg-white/[0.06]"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-400/15 text-rose-300">
                      <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    {account.user.role === "ADMIN"
                      ? t(locale, "nav.admin")
                      : t(locale, "nav.moderation")}
                  </Link>
                )}
              </div>
            </div>

            {canInstall && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void promptInstall();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 py-2.5 text-xs font-bold text-amber-200"
              >
                <Download className="h-4 w-4" />
                Install CineBridge App
              </button>
            )}

            {account ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-200"
              >
                <LogOut className="h-4 w-4" />
                {t(locale, "nav.signOut")}
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  className="rounded-xl border border-white/15 py-2.5 text-center text-xs font-semibold text-slate-200"
                >
                  {t(locale, "nav.signIn")}
                </Link>
                <Link
                  href="/signup"
                  className="rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 py-2.5 text-center text-xs font-bold text-slate-950"
                >
                  {t(locale, "nav.signUp")}
                </Link>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
