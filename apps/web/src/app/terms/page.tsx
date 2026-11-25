import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { ArrowLeft, Cookie, FileText, Scale, Shield } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Service — CineBridge",
  description:
    "Terms and conditions governing your use of CineBridge, community reviews, collections, API access, and memberships.",
};

const LAST_UPDATED = "November 25, 2026";

export default function TermsOfServicePage() {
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
          <Link href="/privacy" className="text-slate-400 hover:text-amber-300">
            Privacy Policy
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
            <Scale className="h-3 w-3" aria-hidden="true" />
            Platform Agreement
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Terms of Service
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
            By accessing or using CineBridge, you agree to these Terms of Service. Please read them
            carefully so you understand your rights, responsibilities, and how our legal film
            discovery platform operates.
          </p>
          <p className="text-xs text-slate-500">Last updated: {LAST_UPDATED}</p>
        </div>
      </header>

      <div className="space-y-6 text-sm leading-relaxed text-slate-300">
        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">1. Legal Film Discovery Only</h2>
          <p>
            CineBridge is a legal film &amp; series discovery companion, personal library, and
            cinema visit diary. We do <strong className="text-white">not</strong> host, stream, or
            link to unauthorized or pirated video files. Streaming availability links point strictly
            to authorized third-party legal services and official trailers.
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">2. Accounts &amp; Security</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              You must provide accurate account information and keep your credentials confidential.
            </li>
            <li>
              You are responsible for all activity occurring under your account and must notify us
              promptly if you suspect unauthorized access.
            </li>
            <li>
              We reserve the right to suspend or terminate accounts that violate these Terms or
              threaten platform integrity.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">3. User Content &amp; Community Conduct</h2>
          <p>
            You retain ownership of the reviews, comments, lists, notes, and cinema diary photos you
            post on CineBridge. By publishing public content (such as public reviews, collections,
            or film club discussions), you grant CineBridge a non-exclusive license to display that
            content within the service.
          </p>
          <p>You agree not to:</p>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>Post unlawful, abusive, harassing, hateful, or spam content.</li>
            <li>
              Intentionally post unmarked major plot spoilers without using the spoiler shield flag.
            </li>
            <li>
              Attempt to scrape, bypass rate limits, reverse-engineer private APIs, or distribute
              piracy links.
            </li>
            <li>Upload content you do not have the right to share.</li>
          </ul>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">
            4. Third-Party Metadata &amp; Intellectual Property
          </h2>
          <p>
            Title details, artwork, cast biographies, showtimes, and streaming availability are
            provided by third-party services including TMDB, TVmaze, Watchmode, and YouTube. All
            trademarks, posters, and copyrighted works remain the property of their respective
            owners. CineBridge uses the TMDB API and TVmaze API but is not endorsed or certified by
            TMDB or TVmaze.
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">
            5. Developer APIs &amp; Paid Memberships
          </h2>
          <p>
            Use of CineBridge developer API keys, webhooks, and SDKs is subject to assigned quota
            limits and strict compliance with third-party data redistribution rights (Rights Gate).
            Paid plans, entitlements, and partner perks are governed by the plan terms displayed at
            checkout on the{" "}
            <Link href="/billing" className="text-amber-300 hover:underline">
              Plans &amp; Billing
            </Link>{" "}
            page.
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">6. Disclaimers &amp; Liability</h2>
          <p>
            CineBridge is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
            While we strive for high accuracy, streaming catalogs, theatrical schedules, and
            third-party metadata change frequently and may occasionally be incomplete or delayed. To
            the fullest extent permitted by law, CineBridge is not liable for indirect, incidental,
            or consequential damages arising from use of the service.
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">7. Updates to These Terms</h2>
          <p>
            We may update these Terms periodically to reflect new features or legal requirements.
            Material updates will be reflected by updating the &ldquo;Last updated&rdquo; date above.
            Continued use of CineBridge after changes take effect constitutes acceptance of the
            updated Terms.
          </p>
        </section>

        <section className="rounded-2xl border border-amber-400/20 bg-[#0d111b] p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <FileText className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Related Policies
            </h2>
            <p className="text-xs text-slate-400">
              See how we protect your personal viewing history and manage cookies.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/privacy"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Privacy Policy
            </Link>
            <Link
              href="/cookies"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30"
            >
              <Cookie className="h-3.5 w-3.5" aria-hidden="true" />
              Cookie Policy
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
