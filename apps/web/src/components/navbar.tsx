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
  X,
} from "lucide-react";
import { useAuth } from "./auth-provider";

const NAV_ITEMS = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/companion", label: "AI Companion", icon: Sparkles },
  { href: "/feed", label: "Community", icon: MessageSquare },
  { href: "/diary", label: "Cinema Diary", icon: Ticket },
  { href: "/collections", label: "Collections", icon: FolderHeart },
  { href: "/library", label: "Library", icon: Bookmark },
  { href: "/calendar", label: "Calendar", icon: Calendar },
  { href: "/billing", label: "Plans", icon: CreditCard },
  { href: "/developer", label: "Developers", icon: Code2 },
];

export function Navbar() {
  const pathname = usePathname();
  const { account, country, setCountry, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#090b10]/95 backdrop-blur-md">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
              <Clapperboard className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              Cine<span className="text-amber-400">Bridge</span>
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-amber-500/15 text-amber-300"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
            {(account?.user.role === "ADMIN" || account?.user.role === "MODERATOR") && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  pathname.startsWith("/admin")
                    ? "bg-amber-500/15 text-amber-300"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                }`}
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                {account.user.role === "ADMIN" ? "Admin" : "Moderation"}
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="sr-only" htmlFor="region-select">
            Region for availability and currency
          </label>
          <select
            id="region-select"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                Create account
              </Link>
            </div>
          )}

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border border-slate-700 p-1.5 text-slate-200 md:hidden"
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
          className="border-t border-slate-800 bg-[#0d1018] px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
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
                Sign out (@{account.profile.username})
              </button>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg border border-slate-700 py-2 text-center text-sm text-slate-200"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg bg-amber-500 py-2 text-center text-sm font-semibold text-slate-950"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
