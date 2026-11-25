"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Calendar,
  Clapperboard,
  Code2,
  Compass,
  CreditCard,
  FolderHeart,
  LogOut,
  Menu,
  MessageSquare,
  Shield,
  Sparkles,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { useAuth } from "./auth-provider";

const NAV_ITEMS = [
  { href: "/", labelKey: "nav.discover", icon: Compass },
  { href: "/companion", labelKey: "nav.companion", icon: Sparkles },
  { href: "/feed", labelKey: "nav.community", icon: MessageSquare },
  { href: "/clubs", labelKey: "nav.clubs", icon: Users },
  { href: "/diary", labelKey: "nav.diary", icon: Ticket },
  { href: "/collections", labelKey: "nav.collections", icon: FolderHeart },
  { href: "/library", labelKey: "nav.library", icon: Bookmark },
  { href: "/calendar", labelKey: "nav.calendar", icon: Calendar },
  { href: "/billing", labelKey: "nav.plans", icon: CreditCard },
  { href: "/developer", labelKey: "nav.developers", icon: Code2 },
];

export function Navbar() {
  const pathname = usePathname();
  const { account, country, setCountry, locale, setLocale, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#06070b]/85 backdrop-blur-xl">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/25">
              <Clapperboard className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              Cine<span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">Bridge</span>
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden flex-wrap items-center gap-0.5 xl:flex">
            {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-amber-500/15 text-amber-300"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(locale, labelKey)}
                </Link>
              );
            })}
            {(account?.user.role === "ADMIN" || account?.user.role === "MODERATOR") && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  pathname.startsWith("/admin")
                    ? "bg-amber-500/15 text-amber-300"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                }`}
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                {account.user.role === "ADMIN" ? t(locale, "nav.admin") : t(locale, "nav.moderation")}
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLocale(locale === "en" ? "ka" : "en")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-amber-300 hover:border-amber-400"
            aria-label="Switch language between English and Georgian"
          >
            {locale === "en" ? "ქარ" : "EN"}
          </button>

          <label className="sr-only" htmlFor="region-select">
            Region for availability and currency
          </label>
          <select
            id="region-select"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-200"
            aria-label="Region"
          >
            <option value="GE">GE (GEL)</option>
            <option value="US">US (USD)</option>
            <option value="GB">GB (GBP)</option>
            <option value="DE">DE (EUR)</option>
          </select>

          {account ? (
            <div className="hidden items-center gap-2 sm:flex">
              <span className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                @{account.profile.username}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, "nav.signOut")}
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500"
              >
                {t(locale, "nav.signIn")}
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                {t(locale, "nav.signUp")}
              </Link>
            </div>
          )}

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border border-slate-700 p-1.5 text-slate-200 xl:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-slate-800 bg-[#0d1018] px-4 py-3 xl:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(locale, labelKey)}
              </Link>
            ))}
            {account ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void logout();
                }}
                className="mt-2 flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-left text-sm text-slate-200"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {t(locale, "nav.signOut")} (@{account.profile.username})
              </button>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg border border-slate-700 py-2 text-center text-sm text-slate-200"
                >
                  {t(locale, "nav.signIn")}
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg bg-amber-500 py-2 text-center text-sm font-semibold text-slate-950"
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
