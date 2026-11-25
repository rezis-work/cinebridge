"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, ExternalLink, Ticket } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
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

export default function BillingPage() {
  const { account } = useAuth();
  const [plans, setPlans] = useState<PlanDto[]>([]);
  const [billing, setBilling] = useState<BillingMeDto | null>(null);
  const [bookings, setBookings] = useState<PartnerBookingDto[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyTier, setBusyTier] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const planRes = await apiRequest<{ plans: PlanDto[] }>("/v1/billing/plans");
      setPlans(planRes.plans);

      if (account) {
        const [me, bk] = await Promise.all([
          apiRequest<BillingMeDto>("/v1/billing/me"),
          apiRequest<{ items: PartnerBookingDto[] }>("/v1/partners/bookings"),
        ]);
        setBilling(me);
        setBookings(bk.items);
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
    try {
      const res = await apiRequest<{ sessionId: string; checkoutUrl: string }>(
        "/v1/billing/checkout",
        {
          method: "POST",
          body: JSON.stringify({ tier }),
        },
      );
      setNotice(`Checkout session ${res.sessionId} initialized. Redirect URL ready.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Checkout failed");
    } finally {
      setBusyTier(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="h-6 w-6 text-amber-400" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-white">Plans, Entitlements &amp; Bookings</h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Transparent consumer &amp; developer tiers plus verified cinema partner bookings.
          </p>
        </div>

        {billing && (
          <div className="rounded-xl border border-slate-800 bg-[#111521] px-4 py-2 text-xs text-slate-300">
            Active plan:{" "}
            <strong className="text-amber-400">{billing.subscription.tier}</strong> (
            {billing.subscription.status})
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const isCurrent = billing?.subscription.tier === plan.tier;
          const priceLabel =
            plan.monthlyPriceMinor === null
              ? "Custom"
              : plan.monthlyPriceMinor === 0
                ? "$0 / mo"
                : `$${(plan.monthlyPriceMinor / 100).toFixed(2)} / mo`;

          return (
            <div
              key={plan.tier}
              className={`flex flex-col justify-between rounded-2xl border p-5 ${
                isCurrent
                  ? "border-amber-400/70 bg-amber-950/15"
                  : "border-slate-800 bg-[#111521]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold text-white">{plan.name}</h2>
                  {isCurrent && <Badge variant="gold">Current</Badge>}
                </div>
                <p className="mt-2 text-2xl font-bold text-amber-300">{priceLabel}</p>
                <p className="mt-2 text-xs text-slate-400">{plan.tagline}</p>

                <ul className="mt-4 space-y-2 text-xs text-slate-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5">
                {plan.tier === "PREMIUM" || plan.tier === "DEVELOPER" ? (
                  <button
                    type="button"
                    disabled={isCurrent || busyTier === plan.tier}
                    onClick={() => void handleCheckout(plan.tier as "PREMIUM" | "DEVELOPER")}
                    className="w-full rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    {isCurrent
                      ? "Active Plan"
                      : busyTier === plan.tier
                        ? "Starting Checkout..."
                        : `Choose ${plan.name}`}
                  </button>
                ) : plan.tier === "BUSINESS" ? (
                  <span className="block rounded-xl border border-slate-700 px-3 py-2 text-center text-xs text-slate-400">
                    Contact Partnerships
                  </span>
                ) : (
                  <span className="block rounded-xl border border-slate-800 px-3 py-2 text-center text-xs text-slate-400">
                    Included for all accounts
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {account && billing && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-base font-semibold text-white">Your Active Entitlements</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {billing.entitlements.map((e) => (
              <div
                key={e.key}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs"
              >
                <span className="font-mono text-slate-300">{e.key}</span>
                <Badge variant={e.enabled ? "emerald" : "slate"}>
                  {e.enabled ? (e.limitValue !== null ? `Limit: ${e.limitValue}` : "Enabled") : "Off"}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}

      {account ? (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <div className="flex items-center gap-2">
            <Ticket className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">
              Cinema Partner Bookings ({bookings.length})
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Bookings are only marked confirmed after receiving an authenticated confirmation
            directly from the cinema partner.
          </p>

          {bookings.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No partner bookings initiated yet.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs">
              {bookings.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          b.status === "CONFIRMED"
                            ? "emerald"
                            : b.status === "FAILED" || b.status === "CANCELED"
                              ? "rose"
                              : "gold"
                        }
                      >
                        {b.status === "CONFIRMED"
                          ? "Partner Confirmed"
                          : b.status === "REDIRECTED"
                            ? "Pending Partner Confirmation"
                            : b.status}
                      </Badge>
                      <span className="font-semibold text-white">
                        {b.ticketCount} ticket(s) • {b.partnerProvider}
                      </span>
                    </div>
                    {b.partnerReference && (
                      <p className="mt-1 text-slate-400">
                        Partner Ref: {b.partnerReference}
                        {b.seatSummary ? ` • ${b.seatSummary}` : ""}
                      </p>
                    )}
                  </div>
                  <a
                    href={b.referralUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-slate-300 hover:border-amber-400 hover:text-white"
                  >
                    Partner Link
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-4 text-sm text-slate-300">
          <Link href="/login" className="font-semibold text-amber-400 hover:underline">
            Sign in
          </Link>{" "}
          to manage your plan entitlements and partner bookings.
        </div>
      )}
    </div>
  );
}
