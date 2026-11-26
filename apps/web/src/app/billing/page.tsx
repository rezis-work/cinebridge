"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Crown,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  Terminal,
  Ticket,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest, ApiClientError } from "@/lib/api-client";

interface PlanDto {
  tier: "FREE" | "PREMIUM" | "DEVELOPER" | "BUSINESS";
  name: string;
  monthlyPriceMinor: number | null;
  currencyCode: string;
  tagline: string;
  features: string[];
}

interface BillingMeDto {
  subscription: {
    tier: string;
    status: string;
    provider: string;
    cancelAtPeriodEnd: boolean;
  };
  entitlements: Array<{
    key: string;
    enabled: boolean;
    limitValue: number | null;
  }>;
}

interface PartnerBookingDto {
  id: string;
  partnerProvider: string;
  partnerShowtimeId: string;
  partnerReference: string | null;
  referralUrl: string;
  seatSummary: string | null;
  ticketCount: number;
  status: string;
  partnerConfirmedAt: string | null;
  createdAt: string;
}

const COMPARISON_ROWS: Array<{
  feature: string;
  free: string;
  premium: string;
  developer: string;
  business: string;
}> = [
  {
    feature: "Personal Watch Library & Collections",
    free: "Unlimited",
    premium: "Unlimited + Smart & Challenges",
    developer: "Unlimited + Smart & Challenges",
    business: "Org-wide",
  },
  {
    feature: "Private Cinema Diary & Ticket PNGs",
    free: "Included",
    premium: "Expanded Photo Vault",
    developer: "Expanded Photo Vault",
    business: "Custom Retention",
  },
  {
    feature: "LangGraph + Vector RAG AI Companion",
    free: "Daily Starter Quota",
    premium: "Priority Higher Daily Quota",
    developer: "Priority Higher Daily Quota",
    business: "Dedicated Limits",
  },
  {
    feature: "Film Clubs & Movie Night Outings",
    free: "Join & Host",
    premium: "Unlimited Clubs & AI Polls",
    developer: "Unlimited Clubs & AI Polls",
    business: "Branded Partner Clubs",
  },
  {
    feature: "Developer Catalog API (Rights-Cleared)",
    free: "1,000 req / mo",
    premium: "1,000 req / mo",
    developer: "50,000+ req / mo",
    business: "Custom SLA & Volume",
  },
  {
    feature: "Signed Outbound Webhooks & SDKs",
    free: "Sandbox",
    premium: "Sandbox",
    developer: "Production HMAC Webhooks",
    business: "Dedicated Delivery Queue",
  },
];

const FAQS = [
  {
    q: "Can I cancel or switch plans anytime?",
    a: "Yes. You can upgrade, downgrade, or cancel directly from the Stripe Billing Portal in one click — your watch library, collections, and private cinema diary always stay yours.",
  },
  {
    q: "Is my private cinema diary ever used for training or shared?",
    a: "Never. Your Cinema Diary, ticket spending, and personal notes are private by default and stay excluded from AI prompts unless you explicitly opt in on the AI Companion page.",
  },
  {
    q: "What makes the Developer API rights-cleared?",
    a: "Every Developer API response passes through CineBridge's strict FieldProvenance rights gate so only redistributable metadata is emitted, backed by OpenAPI 3.1 and TypeScript/Python SDKs.",
  },
  {
    q: "How do verified cinema partner bookings work?",
    a: "When you initiate a partner booking, CineBridge tracks the referral securely and only upgrades status to Partner Confirmed after verifying a signed webhook from the cinema partner.",
  },
] as const;

function formatEntitlementLabel(key: string): string {
  return key
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function BillingPage() {
  const { account } = useAuth();
  const [plans, setPlans] = useState<PlanDto[]>([]);
  const [billing, setBilling] = useState<BillingMeDto | null>(null);
  const [bookings, setBookings] = useState<PartnerBookingDto[]>([]);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const [notice, setNotice] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [cancelingBookingId, setCancelingBookingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const planRes = await apiRequest<{ plans: PlanDto[] }>("/v1/billing/plans");
      setPlans(planRes.plans ?? []);

      if (account) {
        const [me, bk] = await Promise.all([
          apiRequest<BillingMeDto>("/v1/billing/me"),
          apiRequest<{ items: PartnerBookingDto[] }>("/v1/partners/bookings"),
        ]);
        setBilling(me);
        setBookings(bk.items ?? []);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load billing details");
    }
  }, [account]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCheckout = async (tier: "PREMIUM" | "DEVELOPER") => {
    if (!account) {
      setError("Sign in to upgrade your subscription.");
      return;
    }
    setBusyTier(tier);
    setError(null);
    setNotice(null);
    setCheckoutUrl(null);
    try {
      const res = await apiRequest<{ sessionId: string; checkoutUrl: string }>(
        "/v1/billing/checkout",
        {
          method: "POST",
          body: JSON.stringify({ tier }),
        },
      );
      setCheckoutUrl(res.checkoutUrl);
      setNotice(`Checkout session ${res.sessionId} initialized and ready.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Checkout failed");
    } finally {
      setBusyTier(null);
    }
  };

  const handleOpenPortal = async () => {
    if (!account || portalBusy) return;
    setPortalBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ portalUrl: string }>("/v1/billing/portal", {
        method: "POST",
      });
      setNotice("Billing portal session ready.");
      if (res.portalUrl) {
        window.open(res.portalUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not open billing portal");
    } finally {
      setPortalBusy(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setCancelingBookingId(bookingId);
    setError(null);
    try {
      await apiRequest(`/v1/partners/bookings/${bookingId}/cancel`, { method: "POST" });
      setNotice("Partner booking canceled.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not cancel booking");
    } finally {
      setCancelingBookingId(null);
    }
  };

  const tierStyle = (tier: PlanDto["tier"]) => {
    if (tier === "PREMIUM") {
      return {
        icon: Crown,
        badge: "Most Popular",
        accentText: "text-amber-300",
        cardClass: "border-amber-400/55 bg-[#12100a]",
        btnClass: "bg-amber-400 text-slate-950 hover:bg-amber-300",
      };
    }
    if (tier === "DEVELOPER") {
      return {
        icon: Terminal,
        badge: "For Builders",
        accentText: "text-teal-300",
        cardClass: "border-teal-400/35 bg-[#0a1216]",
        btnClass: "bg-teal-400 text-slate-950 hover:bg-teal-300",
      };
    }
    if (tier === "BUSINESS") {
      return {
        icon: Building2,
        badge: "Cinemas & Studios",
        accentText: "text-violet-300",
        cardClass: "border-violet-400/30 bg-[#0e0c18]",
        btnClass: "border border-violet-400/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25",
      };
    }
    return {
      icon: Sparkles,
      badge: "Starter",
      accentText: "text-slate-300",
      cardClass: "border-white/10 bg-[#0d111b]",
      btnClass: "border border-white/15 bg-[#080b12] text-slate-300",
    };
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-8">
      {/* Hero Header */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b] p-6 sm:p-8">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.18),transparent_60%),radial-gradient(ellipse_55%_90%_at_0%_100%,rgba(45,212,191,0.09),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              CineBridge Membership &amp; API Tiers
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Simple, Transparent Cinema Plans
            </h1>
            <p className="max-w-2xl text-xs text-slate-400 sm:text-sm">
              Start free forever for your Watch Library, Cinema Diary &amp; Clubs — upgrade for
              higher LangGraph AI quotas, expanded media vaults, or rights-cleared Developer API
              scale.
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 lg:items-end">
            {/* Monthly / Annual Billing Toggle */}
            <div className="inline-flex items-center rounded-2xl border border-white/15 bg-[#080b12] p-1 text-xs">
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={`rounded-xl px-3.5 py-1.5 font-extrabold transition ${
                  billingCycle === "monthly"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle("annual")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-extrabold transition ${
                  billingCycle === "annual"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Annual
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold ${
                    billingCycle === "annual"
                      ? "bg-slate-950 text-amber-300"
                      : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  Save 20%
                </span>
              </button>
            </div>

            {billing && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-2xl border border-white/10 bg-[#080b12] px-3.5 py-2 text-xs text-slate-300">
                  Current:{" "}
                  <strong className="text-amber-300">{billing.subscription.tier}</strong>{" "}
                  <span className="text-slate-500">({billing.subscription.status})</span>
                </div>
                <button
                  type="button"
                  disabled={portalBusy}
                  onClick={() => void handleOpenPortal()}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs font-bold text-white transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-50"
                >
                  {portalBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  )}
                  Manage Billing
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
          <span>{notice}</span>
          {checkoutUrl && (
            <a
              href={checkoutUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-extrabold text-amber-300 underline"
            >
              Open Checkout Session
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* 4 Luxury Pricing Tier Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const isCurrent = billing?.subscription.tier === plan.tier;
          const style = tierStyle(plan.tier);
          const Icon = style.icon;
          const rawDollars =
            plan.monthlyPriceMinor !== null ? plan.monthlyPriceMinor / 100 : null;
          const displayDollars =
            rawDollars === null
              ? null
              : rawDollars === 0
                ? 0
                : billingCycle === "annual"
                  ? rawDollars * 0.8
                  : rawDollars;

          return (
            <article
              key={plan.tier}
              className={`cb-card relative flex flex-col justify-between rounded-3xl border p-5 transition hover:border-amber-400/60 ${
                isCurrent ? "border-amber-400 ring-1 ring-amber-400/40" : style.cardClass
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider ${style.accentText}`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {style.badge}
                  </span>
                  {isCurrent && (
                    <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                      Active
                    </span>
                  )}
                </div>

                <h2 className="mt-2 text-lg font-extrabold text-white">{plan.name}</h2>

                <div className="mt-3 flex items-baseline gap-1">
                  {displayDollars === null ? (
                    <span className="text-3xl font-extrabold text-white">Custom</span>
                  ) : (
                    <>
                      <span className="text-3xl font-extrabold text-white">
                        ${displayDollars === 0 ? "0" : displayDollars.toFixed(2)}
                      </span>
                      <span className="text-xs text-slate-400">/ mo</span>
                    </>
                  )}
                </div>
                {billingCycle === "annual" && displayDollars !== null && displayDollars > 0 && (
                  <p className="mt-0.5 text-[10px] font-semibold text-emerald-300">
                    Billed annually (${(displayDollars * 12).toFixed(0)}/yr)
                  </p>
                )}

                <p className="mt-2.5 text-xs leading-relaxed text-slate-400">{plan.tagline}</p>

                <ul className="mt-5 space-y-2.5 border-t border-white/10 pt-4 text-xs text-slate-200">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${style.accentText}`}
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6">
                {plan.tier === "PREMIUM" || plan.tier === "DEVELOPER" ? (
                  <button
                    type="button"
                    disabled={isCurrent || busyTier === plan.tier}
                    onClick={() => void handleCheckout(plan.tier as "PREMIUM" | "DEVELOPER")}
                    className={`w-full rounded-2xl px-4 py-2.5 text-xs font-extrabold transition disabled:opacity-50 ${style.btnClass}`}
                  >
                    {isCurrent
                      ? "Current Plan"
                      : busyTier === plan.tier
                        ? "Initializing Checkout..."
                        : `Choose ${plan.name}`}
                  </button>
                ) : plan.tier === "BUSINESS" ? (
                  <Link
                    href="/developer"
                    className={`block w-full rounded-2xl px-4 py-2.5 text-center text-xs font-extrabold transition ${style.btnClass}`}
                  >
                    Explore Enterprise API
                  </Link>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-[#080b12] px-4 py-2.5 text-center text-xs font-bold text-slate-400">
                    Included with every account
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Feature Comparison Matrix */}
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b]">
        <div className="border-b border-white/10 px-5 py-4">
          <h2 className="text-base font-extrabold text-white">Plan Comparison</h2>
          <p className="text-xs text-slate-400">
            Side-by-side breakdown of CineBridge consumer and developer capabilities.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#080b12] text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3">Capability</th>
                <th className="px-4 py-3">Free</th>
                <th className="px-4 py-3 text-amber-300">Premium</th>
                <th className="px-4 py-3 text-teal-300">Developer</th>
                <th className="px-4 py-3 text-violet-300">Business</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-300">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-3.5 font-bold text-white">{row.feature}</td>
                  <td className="px-4 py-3.5">{row.free}</td>
                  <td className="px-4 py-3.5 font-semibold text-amber-200">{row.premium}</td>
                  <td className="px-4 py-3.5 font-semibold text-teal-200">{row.developer}</td>
                  <td className="px-4 py-3.5 text-violet-200">{row.business}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Entitlements Dashboard */}
      {account && billing && (
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Live Account Permissions
              </div>
              <h2 className="mt-0.5 text-lg font-extrabold text-white">Your Active Entitlements</h2>
            </div>
            <span className="rounded-full border border-white/10 bg-[#080b12] px-3 py-1 text-xs font-bold text-slate-300">
              {billing.entitlements.filter((e) => e.enabled).length} of{" "}
              {billing.entitlements.length} enabled
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {billing.entitlements.map((e) => (
              <div
                key={e.key}
                className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                  e.enabled
                    ? "border-emerald-400/25 bg-[#080b12]"
                    : "border-white/10 bg-[#080b12]/60 opacity-75"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-white">{formatEntitlementLabel(e.key)}</p>
                  <p className="truncate font-mono text-[10px] text-slate-500">{e.key}</p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                    e.enabled
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                      : "border-white/10 bg-white/5 text-slate-400"
                  }`}
                >
                  {e.enabled && <Check className="h-3 w-3" aria-hidden="true" />}
                  {e.enabled
                    ? e.limitValue !== null
                      ? `Limit ${e.limitValue.toLocaleString()}`
                      : "Enabled"
                    : "Locked"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cinema Partner Bookings Vault */}
      {account ? (
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                Verified Partner Referrals
              </div>
              <h2 className="mt-0.5 text-lg font-extrabold text-white">
                Cinema Partner Bookings ({bookings.length})
              </h2>
              <p className="text-xs text-slate-400">
                Bookings only show as Partner Confirmed after a signed confirmation webhook from the
                cinema partner.
              </p>
            </div>
            <Link
              href="/diary/new"
              className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-500/25"
            >
              Log a Cinema Visit →
            </Link>
          </div>

          {bookings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-6 text-center text-xs text-slate-400">
              No cinema partner bookings initiated yet.
            </div>
          ) : (
            <ul className="space-y-3">
              {bookings.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#080b12] p-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                          b.status === "CONFIRMED"
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : b.status === "FAILED" || b.status === "CANCELED"
                              ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                              : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {b.status === "CONFIRMED"
                          ? "Partner Confirmed"
                          : b.status === "REDIRECTED"
                            ? "Pending Confirmation"
                            : b.status}
                      </span>
                      <span className="font-extrabold text-white">
                        {b.ticketCount} ticket{b.ticketCount === 1 ? "" : "s"} · {b.partnerProvider}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {b.partnerReference ? `Ref: ${b.partnerReference}` : `Showtime #${b.partnerShowtimeId}`}
                      {b.seatSummary ? ` · Seats: ${b.seatSummary}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={b.referralUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#0d111b] px-3 py-1.5 font-bold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                    >
                      Partner Link
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    {b.status !== "CANCELED" && b.status !== "FAILED" && (
                      <button
                        type="button"
                        disabled={cancelingBookingId === b.id}
                        onClick={() => void handleCancelBooking(b.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 px-2.5 py-1.5 font-bold text-rose-300 hover:bg-rose-950/40 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-6 text-center text-sm text-slate-300">
          <Link href="/login" className="font-extrabold text-amber-300 hover:underline">
            Sign in
          </Link>{" "}
          to manage your active plan, entitlements, and verified cinema partner bookings.
        </div>
      )}

      {/* FAQ Accordion */}
      <section className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
        <h2 className="text-lg font-extrabold text-white">Frequently Asked Questions</h2>
        <div className="space-y-2">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-white/10 bg-[#080b12]"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-extrabold text-white sm:text-sm"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-amber-300 transition-transform ${
                      isOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <p className="border-t border-white/5 px-4 py-3 text-xs leading-relaxed text-slate-400">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
