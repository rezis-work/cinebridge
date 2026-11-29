"use client";

import React from "react";
import { Check, Play, ShoppingBag } from "lucide-react";
import { getServiceVisual, type TitleWatchBadgesDto } from "@/lib/streaming-services";

interface WatchProviderBadgesProps {
  badges?: TitleWatchBadgesDto | null;
  compact?: boolean;
  maxStream?: number;
}

export function WatchProviderBadges({
  badges,
  compact = false,
  maxStream = 2,
}: WatchProviderBadgesProps) {
  if (!badges) return null;

  const streamItems = badges.stream.slice(0, maxStream);
  const extraStreamCount = Math.max(0, badges.stream.length - streamItems.length);
  const hasRentOrBuy = badges.rent.length > 0 || badges.buy.length > 0;

  if (streamItems.length === 0 && !hasRentOrBuy) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {streamItems.map((item) => {
        const visual = getServiceVisual(item.serviceKey);
        const label = visual?.shortName ?? item.serviceName;
        const isMyApp = Boolean(item.matchesUserSubscription);

        return (
          <span
            key={`stream-${item.serviceKey}`}
            title={
              isMyApp
                ? `Included in your ${item.serviceName} subscription`
                : `Stream on ${item.serviceName}`
            }
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold leading-none ${
              isMyApp
                ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-100 shadow-sm shadow-emerald-950/40"
                : visual?.badgeColor ?? "border-teal-400/35 bg-teal-500/12 text-teal-200"
            }`}
          >
            {item.logoUrl ? (
              <img
                src={item.logoUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-3 w-3 rounded-[3px] object-cover"
              />
            ) : isMyApp ? (
              <Check className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
            )}
            <span className="max-w-[76px] truncate">{label}</span>
          </span>
        );
      })}

      {extraStreamCount > 0 && (
        <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
          +{extraStreamCount}
        </span>
      )}

      {streamItems.length === 0 && hasRentOrBuy && (
        <span
          title={`Available to ${badges.rent.length > 0 ? "rent" : "buy"} on ${
            (badges.rent[0] ?? badges.buy[0])?.serviceName ?? "digital stores"
          }`}
          className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300"
        >
          <ShoppingBag className="h-2.5 w-2.5 text-amber-300/80" aria-hidden="true" />
          {compact
            ? badges.rent.length > 0
              ? "Rent"
              : "Buy"
            : badges.rent.length > 0 && badges.buy.length > 0
              ? "Rent / Buy"
              : badges.rent.length > 0
                ? "Rent"
                : "Buy"}
        </span>
      )}
    </div>
  );
}
