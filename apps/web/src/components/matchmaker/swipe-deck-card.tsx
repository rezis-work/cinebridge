"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Clock,
  ExternalLink,
  Film,
  Heart,
  Info,
  Sparkles,
  Star,
  Tv,
  X,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import {
  formatRuntime,
  type HydratedDeckCardDto,
  type ReasonKind,
  type SwipeDecision,
} from "./types";

function getReasonStyle(kind: ReasonKind): string {
  switch (kind) {
    case "BOTH_WATCHLIST":
      return "border-amber-300/60 bg-amber-400/25 text-amber-100";
    case "TASTE_BLEND":
      return "border-emerald-300/55 bg-emerald-400/20 text-emerald-100";
    case "HOST_WATCHLIST":
    case "PARTNER_WATCHLIST":
      return "border-sky-300/50 bg-sky-400/20 text-sky-100";
    default:
      return "border-white/25 bg-black/60 text-slate-100";
  }
}

interface SwipeDeckCardProps {
  card: HydratedDeckCardDto;
  nextCard: HydratedDeckCardDto | null;
  flyingDirection: SwipeDecision | null;
  disabled?: boolean;
  onSwipe: (decision: SwipeDecision) => void;
}

export function SwipeDeckCard({
  card,
  nextCard,
  flyingDirection,
  disabled = false,
  onSwipe,
}: SwipeDeckCardProps) {
  const [drag, setDrag] = useState({ x: 0, y: 0, dragging: false });
  const [showFullOverview, setShowFullOverview] = useState(false);
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  // Reset drag & synopsis expansion whenever the active card changes
  useEffect(() => {
    setDrag({ x: 0, y: 0, dragging: false });
    setShowFullOverview(false);
    startRef.current = null;
  }, [card.id]);

  const poster = optimizePosterUrl(card.posterUrl, "w780") ?? card.posterUrl;
  const nextPoster = nextCard
    ? (optimizePosterUrl(nextCard.posterUrl, "w500") ?? nextCard.posterUrl)
    : null;
  const runtimeStr = formatRuntime(card.runtimeMinutes);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || flyingDirection) return;
    // Don't hijack clicks on buttons or links inside the card
    if ((e.target as HTMLElement).closest("button, a")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setDrag({ x: 0, y: 0, dragging: true });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    setDrag({ x: dx, y: dy, dragging: true });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    startRef.current = null;

    const swipeXThreshold = 95;
    const swipeUpThreshold = -95;

    if (dx >= swipeXThreshold) {
      setDrag({ x: 0, y: 0, dragging: false });
      onSwipe("WATCH");
    } else if (dx <= -swipeXThreshold) {
      setDrag({ x: 0, y: 0, dragging: false });
      onSwipe("PASS");
    } else if (dy <= swipeUpThreshold && Math.abs(dx) < 85) {
      setDrag({ x: 0, y: 0, dragging: false });
      onSwipe("SUPER_LIKE");
    } else {
      // Snap cleanly back to center
      setDrag({ x: 0, y: 0, dragging: false });
    }
  };

  // Compute transform for either active drag or programmatic fly-out
  let tx = drag.x;
  let ty = drag.y;
  let rot = drag.x * 0.045;
  let opacity = 1;

  if (flyingDirection === "WATCH") {
    tx = 460;
    ty = -30;
    rot = 20;
    opacity = 0;
  } else if (flyingDirection === "PASS") {
    tx = -460;
    ty = -20;
    rot = -20;
    opacity = 0;
  } else if (flyingDirection === "SUPER_LIKE") {
    tx = 0;
    ty = -520;
    rot = 0;
    opacity = 0;
  }

  const watchStampOpacity =
    flyingDirection === "WATCH"
      ? 1
      : drag.x > 18
        ? Math.min(1, (drag.x - 18) / 85)
        : 0;
  const passStampOpacity =
    flyingDirection === "PASS"
      ? 1
      : drag.x < -18
        ? Math.min(1, (-drag.x - 18) / 85)
        : 0;
  const superStampOpacity =
    flyingDirection === "SUPER_LIKE"
      ? 1
      : drag.y < -25 && Math.abs(drag.x) < 80
        ? Math.min(1, (-drag.y - 25) / 80)
        : 0;

  return (
    <div className="relative mx-auto h-[500px] w-full max-w-[380px] select-none sm:h-[540px]">
      {/* Next Card Peek Behind Active Card */}
      {nextCard && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scale-[0.94] translate-y-3 overflow-hidden rounded-[2rem] border border-white/10 bg-[#0d111b] opacity-65 shadow-xl transition-transform duration-300"
        >
          {nextPoster ? (
            <img
              src={nextPoster}
              alt=""
              className="h-full w-full object-cover opacity-80"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#141926] text-slate-600">
              <Film className="h-12 w-12" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#06080e] via-[#06080e]/40 to-transparent" />
        </div>
      )}

      {/* Active Draggable Card */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translate3d(${tx}px, ${ty}px, 0) rotate(${rot}deg)`,
          opacity,
          transition: drag.dragging
            ? "none"
            : "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease",
          touchAction: "none",
        }}
        className="absolute inset-0 cursor-grab overflow-hidden rounded-[2rem] border border-white/15 bg-[#0c101a] shadow-[0_24px_60px_rgba(0,0,0,0.75)] active:cursor-grabbing"
      >
        {/* Full-bleed Movie Poster */}
        {poster ? (
          <img
            src={poster}
            alt={card.canonicalTitle}
            draggable={false}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#171e30] to-[#0a0d16] text-slate-500">
            <Film className="h-14 w-14" />
            <span className="px-6 text-center text-base font-bold text-slate-300">
              {card.canonicalTitle}
            </span>
          </div>
        )}

        {/* Cinematic Bottom & Top Gradients */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 via-black/35 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#06080e] via-[#06080e]/90 to-transparent" />

        {/* Dynamic Drag Stamps */}
        {watchStampOpacity > 0 && (
          <div
            style={{ opacity: watchStampOpacity }}
            className="pointer-events-none absolute left-5 top-16 -rotate-12 rounded-2xl border-4 border-emerald-400 bg-emerald-500/20 px-4 py-1.5 backdrop-blur-sm"
          >
            <span className="inline-flex items-center gap-1.5 text-xl font-black tracking-widest text-emerald-300">
              <Heart className="h-5 w-5 fill-emerald-300" />
              WATCH
            </span>
          </div>
        )}

        {passStampOpacity > 0 && (
          <div
            style={{ opacity: passStampOpacity }}
            className="pointer-events-none absolute right-5 top-16 rotate-12 rounded-2xl border-4 border-rose-400 bg-rose-500/20 px-4 py-1.5 backdrop-blur-sm"
          >
            <span className="inline-flex items-center gap-1.5 text-xl font-black tracking-widest text-rose-300">
              <X className="h-5 w-5" />
              PASS
            </span>
          </div>
        )}

        {superStampOpacity > 0 && (
          <div
            style={{ opacity: superStampOpacity }}
            className="pointer-events-none absolute inset-x-0 top-24 flex justify-center"
          >
            <div className="rounded-2xl border-4 border-amber-300 bg-amber-400/25 px-5 py-1.5 backdrop-blur-sm">
              <span className="inline-flex items-center gap-1.5 text-lg font-black tracking-widest text-amber-200">
                <Star className="h-5 w-5 fill-amber-300 text-amber-300" />
                SUPER LIKE
              </span>
            </div>
          </div>
        )}

        {/* Top Provenance Badge + Title Page Shortcut */}
        <div className="absolute inset-x-4 top-4 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold backdrop-blur-md ${getReasonStyle(card.reasonKind)}`}
          >
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{card.reasonBadge}</span>
          </span>

          <Link
            href={`/titles/${card.id}`}
            target="_blank"
            title="Inspect title details"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/55 text-slate-200 backdrop-blur-md transition hover:border-amber-400/60 hover:text-amber-200"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Bottom Metadata Overlay */}
        <div className="absolute inset-x-0 bottom-0 p-5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-200">
            <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-sm">
              {card.type === "SERIES" ? (
                <Tv className="h-3 w-3 text-amber-300" />
              ) : (
                <Film className="h-3 w-3 text-amber-300" />
              )}
              {card.type === "SERIES" ? "Series" : "Movie"}
            </span>
            {card.releaseYear && (
              <span className="rounded-md bg-black/45 px-2 py-0.5 text-[11px]">
                {card.releaseYear}
              </span>
            )}
            {runtimeStr && (
              <span className="inline-flex items-center gap-1 rounded-md bg-black/45 px-2 py-0.5 text-[11px] text-amber-200">
                <Clock className="h-3 w-3" />
                {runtimeStr}
              </span>
            )}
          </div>

          <h2 className="mt-2 text-2xl font-black leading-tight tracking-tight text-white drop-shadow">
            {card.canonicalTitle}
          </h2>

          {card.genres.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {card.genres.map((g) => (
                <span
                  key={g}
                  className="rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-bold text-slate-100 backdrop-blur-sm"
                >
                  {g}
                </span>
              ))}
            </div>
          )}

          {card.overview && (
            <div className="mt-2.5">
              <p
                className={`text-xs leading-relaxed text-slate-200/90 ${
                  showFullOverview ? "max-h-28 overflow-y-auto pr-1" : "line-clamp-2"
                }`}
              >
                {card.overview}
              </p>
              {card.overview.length > 110 && (
                <button
                  type="button"
                  onClick={() => setShowFullOverview((v) => !v)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:text-amber-200"
                >
                  <Info className="h-3 w-3" />
                  {showFullOverview ? "Show less" : "Read synopsis"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
