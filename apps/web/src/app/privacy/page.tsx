import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { ArrowLeft, Cookie, FileText, Lock, Shield } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy — CineBridge",
  description:
    "How CineBridge collects, uses, stores, and protects your personal data, watch history, cinema diary, and cookies.",
};

const LAST_UPDATED = "November 25, 2026";

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Discover
        </Link>
        <div className="flex items-center gap-3 text-xs">
          <Link href="/terms" className="text-slate-400 hover:text-amber-300">
            Terms of Service
          </Link>
          <span className="text-slate-600">·</span>
          <Link href="/cookies" className="text-slate-400 hover:text-amber-300">
            Cookie Policy
          </Link>
        </div>
      </div>

      {/* Hero Header */}
      <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] p-6 sm:p-8">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(245,184,65,0.13),transparent_60%)]"
          aria-hidden="true"
        />
        <div className="relative space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            <Shield className="h-3 w-3" aria-hidden="true" />
            Privacy &amp; Data Protection
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
            CineBridge is built around your personal film life — your watchlist, ratings, reviews,
            and private cinema memories. We treat your data as yours first: minimal collection,
            zero third-party ad tracking, and full first-party export at any time.
          </p>
          <p className="text-xs text-slate-500">Last updated: {LAST_UPDATED}</p>
        </div>
      </header>

      {/* Policy Sections */}
      <div className="space-y-6 text-sm leading-relaxed text-slate-300">
        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">1. Information We Collect</h2>
          <p>We collect only the information needed to deliver and personalize CineBridge:</p>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              <strong className="text-white">Account Information:</strong> Email address, username,
              display name, hashed password, and optional profile bio or avatar.
            </li>
            <li>
              <strong className="text-white">Personal Viewing Library &amp; Ratings:</strong> Watch
              status, favorites, rewatch counts, half-star ratings, personal notes, episode
              progress, and custom collections you create.
            </li>
            <li>
              <strong className="text-white">Private Cinema Diary:</strong> Optional theatrical
              visit records (venue, date, seat, ticket price, companion notes, and privately stored
              ticket/memory photos).
            </li>
            <li>
              <strong className="text-white">Community Activity:</strong> Public reviews, spoiler
              flags, comments, club memberships, and poll votes when you choose to participate.
            </li>
            <li>
              <strong className="text-white">Preferences &amp; Cookies:</strong> Language, country,
              currency, layout preferences, and first-party session cookies as described in our{" "}
              <Link href="/cookies" className="text-amber-300 hover:underline">
                Cookie Policy
              </Link>
              .
            </li>
          </ul>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">2. How We Use Your Information</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>Authenticate your sessions and protect your account against unauthorized access.</li>
            <li>
              Compute your personal watch-time ledger, backlog estimates, taste histograms, and
              regional legal streaming availability.
            </li>
            <li>
              Deliver optional AI Companion recommendations or ticket parsing — strictly respecting
              your <strong className="text-white">AI Diary Usage</strong> privacy toggle in Profile
              Settings.
            </li>
            <li>
              Maintain platform reliability, prevent abuse, and enforce community moderation
              standards.
            </li>
          </ul>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">3. Private Media &amp; Visibility Controls</h2>
          <p>
            Cinema Diary ticket scans and personal memory photos are stored in private object
            storage and served exclusively via short-lived signed URLs to authorized viewers. You
            control visibility (Private, Followers, or Public) on collections and diary entries, and
            you may revoke any collection share link immediately.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">4. Cookies &amp; Local Storage</h2>
          <p>
            CineBridge uses strictly necessary cookies for authentication and security, plus
            optional first-party cookies for preferences (language, region, library layout) and
            lightweight first-party session analytics. We do{" "}
            <strong className="text-white">not</strong> sell your data or embed third-party
            advertising pixels. You can adjust or revoke optional cookies at any time on our{" "}
            <Link href="/cookies" className="text-amber-300 hover:underline">
              Cookie Policy
            </Link>{" "}
            page or via &ldquo;Manage Cookie Preferences&rdquo; in the footer.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">5. Third-Party Data Providers</h2>
          <p>
            Film, television, cast, trailer, and legal availability metadata are sourced from
            licensed third-party APIs including TMDB, TVmaze, Watchmode, and YouTube. When optional
            AI Companion features are explicitly triggered by you, relevant prompt context is sent
            to our AI inference provider (OpenAI) solely to generate your response. We never share
            your private diary entries with AI unless you opt in via Profile Settings.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">6. Your Rights &amp; Data Portability</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              <strong className="text-white">Export Anytime:</strong> Download your complete
              first-party watch history, ratings, and notes in JSON format directly from{" "}
              <Link href="/library" className="text-amber-300 hover:underline">
                My Library
              </Link>
              .
            </li>
            <li>
              <strong className="text-white">Correction &amp; Deletion:</strong> Update your profile
              or delete individual watch entries, ratings, reviews, diary visits, or collections at
              any time.
            </li>
            <li>
              <strong className="text-white">Consent Control:</strong> Opt out of optional cookies
              or AI diary personalization with immediate effect.
            </li>
          </ul>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0d111b] p-6">
          <h2 className="text-lg font-bold text-white">7. Security &amp; Retention</h2>
          <p>
            Passwords are stored using strong cryptographic hashing, session tokens use secure
            transport and HttpOnly cookies, and access controls enforce ownership on every private
            resource. We retain your data while your account remains active and remove deleted items
            promptly from active systems.
          </p>
        </section>

        <section className="flex flex-col gap-4 rounded-2xl border border-amber-400/20 bg-[#0d111b] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Lock className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Questions about your privacy?
            </h2>
            <p className="text-xs text-slate-400">
              Review our Terms of Service or inspect every cookie stored by CineBridge.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/cookies"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <Cookie className="h-3.5 w-3.5" aria-hidden="true" />
              Cookie Policy
            </Link>
            <Link
              href="/terms"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Terms of Service
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
