"use client";

import React from "react";
import Link from "next/link";
import { Calendar, Camera, Clock, Film, Lock, MapPin, Sparkles, Star, Ticket } from "lucide-react";
import { formatMinorCurrency, optimizePosterUrl } from "@/lib/api-client";
import {
  FORMAT_META,
  formatTicketDateParts,
  generateBarcodePattern,
  generateTicketSerial,
  type ScreeningFormat,
} from "./types";

export interface TicketStubData {
  id?: string;
  title: string;
  releaseYear?: number | null;
  posterUrl?: string | null;
  venue: string;
  city?: string | null;
  visitedAt: string;
  format: ScreeningFormat;
  auditorium?: string | null;
  seat?: string | null;
  ticketPriceMinor?: number | null;
  currencyCode?: string | null;
  personalRating?: number | null;
  occasion?: string | null;
  story?: string | null;
  visibility?: string;
  photoCount?: number;
}

interface TicketStubProps {
  data: TicketStubData;
  href?: string;
  variant?: "card" | "preview" | "hero";
  hideSpending?: boolean;
  hidePrivateDetails?: boolean;
}

export function TicketStub({
  data,
  href,
  variant = "card",
  hideSpending = false,
  hidePrivateDetails = false,
}: TicketStubProps) {
  const formatMeta = FORMAT_META[data.format] ?? FORMAT_META.TWO_D;
  const dateParts = formatTicketDateParts(data.visitedAt);
  const serial = generateTicketSerial(data.id || `${data.title}-${data.visitedAt}-${data.venue}`);
  const barcode = generateBarcodePattern(serial, variant === "hero" ? 34 : 24);
  const poster = optimizePosterUrl(data.posterUrl, "w342");

  const priceDisplay = hideSpending
    ? "••••"
    : data.ticketPriceMinor !== null && data.ticketPriceMinor !== undefined
      ? formatMinorCurrency(data.ticketPriceMinor, data.currencyCode)
      : "—";

  const content = (
    <div
      className={`cb-card group relative overflow-hidden rounded-2xl border bg-[#0e121c] transition ${
        formatMeta.borderAccent
      } ${href ? "hover:-translate-y-0.5 hover:border-amber-400/60" : ""}`}
    >
      {/* Subtle foil radial accent (no blur!) */}
      <div className={`pointer-events-none absolute inset-0 ${formatMeta.glowBg}`} aria-hidden="true" />

      {/* Top Foil Accent Bar */}
      <div
        className="h-1 w-full"
        style={{
          background: `linear-gradient(90deg, ${formatMeta.accentHex}, rgba(255,255,255,0.18))`,
        }}
      />

      <div
        className={`relative flex flex-col ${
          variant === "hero" ? "md:flex-row" : variant === "card" ? "sm:flex-row" : ""
        }`}
      >
        {/* Left/Main Ticket Section */}
        <div className="flex flex-1 gap-3.5 p-4 sm:gap-4 sm:p-5">
          {/* 2:3 Poster */}
          <div
            className={`relative shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926] ${
              variant === "hero"
                ? "aspect-[2/3] w-28 sm:w-36"
                : variant === "preview"
                  ? "aspect-[2/3] w-20 sm:w-24"
                  : "aspect-[2/3] w-20 sm:w-24"
            }`}
          >
            {poster ? (
              <img
                src={poster}
                alt={data.title}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-2 text-center text-slate-500">
                <Film className="h-6 w-6" aria-hidden="true" />
                <span className="line-clamp-2 text-[10px] font-medium text-slate-400">
                  {data.title || "Select a film"}
                </span>
              </div>
            )}

            {data.personalRating !== null && data.personalRating !== undefined && (
              <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                {data.personalRating}
              </span>
            )}
          </div>

          {/* Ticket Header + Metadata */}
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  <Ticket className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  Admit One
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold tracking-wider ${formatMeta.pillClass}`}
                >
                  {formatMeta.shortLabel}
                </span>
                {data.occasion && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                    <Sparkles className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                    {data.occasion}
                  </span>
                )}
              </div>

              <h3
                className={`mt-1.5 truncate font-extrabold tracking-tight text-white ${
                  variant === "hero" ? "text-xl sm:text-2xl" : "text-base sm:text-lg"
                }`}
              >
                {data.title || "Pick a movie to print your stub"}
                {data.releaseYear ? (
                  <span className="ml-1.5 text-xs font-medium text-slate-400">
                    ({data.releaseYear})
                  </span>
                ) : null}
              </h3>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1 truncate">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span className="truncate font-medium">
                    {data.venue || "Choose cinema venue"}
                    {data.city ? `, ${data.city}` : ""}
                  </span>
                </span>
              </div>

              {/* Ticket Grid Metadata */}
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#080b12] p-2.5 text-[11px] sm:grid-cols-3">
                <div>
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    Date
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-bold text-slate-100">
                    <Calendar className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    {dateParts.monthDay} {dateParts.year}
                  </span>
                </div>
                <div>
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    Showtime
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-bold text-slate-100">
                    <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    {dateParts.time}
                  </span>
                </div>
                {!hidePrivateDetails && (
                  <div className="col-span-2 sm:col-span-1">
                    <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Hall / Seat
                    </span>
                    <span className="mt-0.5 block truncate font-bold text-amber-200">
                      {[data.auditorium, data.seat].filter(Boolean).join(" · ") || "General"}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {data.story && variant !== "preview" && (
              <p className="mt-2.5 line-clamp-2 text-xs italic text-slate-400">
                &ldquo;{data.story}&rdquo;
              </p>
            )}
          </div>
        </div>

        {/* Perforated Tear Line Divider with Authentic Circular Cutouts */}
        {variant === "preview" ? (
          <div className="relative flex items-center px-4">
            <span
              className="absolute -left-2.5 h-5 w-5 rounded-full border border-white/10 bg-[#06070b]"
              aria-hidden="true"
            />
            <div className="w-full border-t border-dashed border-white/20" />
            <span
              className="absolute -right-2.5 h-5 w-5 rounded-full border border-white/10 bg-[#06070b]"
              aria-hidden="true"
            />
          </div>
        ) : (
          <div className="relative flex items-center justify-center sm:w-5 sm:flex-col">
            {/* Horizontal divider on mobile */}
            <div className="w-full border-t border-dashed border-white/20 sm:hidden" />
            {/* Vertical divider on desktop */}
            <div className="hidden h-full border-l border-dashed border-white/20 sm:block" />
            {/* Cutout notches */}
            <span
              className="absolute -left-2.5 h-5 w-5 rounded-full border border-white/10 bg-[#06070b] sm:-top-2.5 sm:left-1/2 sm:-translate-x-1/2"
              aria-hidden="true"
            />
            <span
              className="absolute -right-2.5 h-5 w-5 rounded-full border border-white/10 bg-[#06070b] sm:-bottom-2.5 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
              aria-hidden="true"
            />
          </div>
        )}

        {/* Right / Bottom Tear-Off Stub */}
        <div
          className={`flex items-center justify-between gap-3 bg-[#090c14]/90 p-4 ${
            variant === "preview"
              ? "flex-row"
              : "flex-row sm:w-40 sm:shrink-0 sm:flex-col sm:justify-between sm:text-center"
          }`}
        >
          <div className={variant === "preview" ? "text-left" : "text-left sm:text-center"}>
            <span className="block text-[9px] font-semibold uppercase tracking-widest text-slate-500">
              {hidePrivateDetails ? "Format" : "Admission"}
            </span>
            <span className="mt-0.5 block text-sm font-extrabold text-emerald-300">
              {hidePrivateDetails ? formatMeta.shortLabel : priceDisplay}
            </span>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400 sm:justify-center">
              {data.visibility === "PRIVATE" && (
                <span className="inline-flex items-center gap-0.5 text-slate-400">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  Private
                </span>
              )}
              {(data.photoCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Camera className="h-2.5 w-2.5" aria-hidden="true" />
                  {data.photoCount}
                </span>
              )}
            </div>
          </div>

          {/* Crisp CSS Barcode + Serial */}
          <div className="flex flex-col items-end sm:items-center">
            <div
              className="flex h-8 items-stretch gap-[2px] rounded bg-white/[0.04] px-2 py-1"
              aria-hidden="true"
            >
              {barcode.map((w, idx) => (
                <span
                  key={idx}
                  style={{ width: `${w}px` }}
                  className={idx % 2 === 0 ? "bg-slate-200/80" : "bg-slate-500/45"}
                />
              ))}
            </div>
            <span className="mt-1 font-mono text-[9px] tracking-widest text-slate-500">
              {serial}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none">
        {content}
      </Link>
    );
  }
  return content;
}

/**
 * Generates and downloads a crisp high-DPI collectible PNG Cinema Ticket Stub card
 * for saving or sharing on Instagram / Stories.
 */
export async function downloadTicketStubPng(
  data: TicketStubData,
  options: { includeSeat?: boolean; includePrice?: boolean; includeStory?: boolean } = {},
): Promise<void> {
  const width = 1200;
  const height = 640;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const formatMeta = FORMAT_META[data.format] ?? FORMAT_META.TWO_D;
  const dateParts = formatTicketDateParts(data.visitedAt);
  const serial = generateTicketSerial(data.id || `${data.title}-${data.visitedAt}`);
  const barcode = generateBarcodePattern(serial, 42);

  // Outer canvas dark luxury frame
  ctx.fillStyle = "#06070b";
  ctx.fillRect(0, 0, width, height);

  // Ambient foil glow
  const glow = ctx.createRadialGradient(width * 0.85, 40, 20, width * 0.85, 40, 560);
  glow.addColorStop(0, `${formatMeta.accentHex}33`);
  glow.addColorStop(1, "rgba(6,7,11,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Ticket card container
  const pad = 44;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  const splitX = cardX + cardW - 250;

  const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  drawRoundedRect(cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = "#0e121c";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = `${formatMeta.accentHex}70`;
  ctx.stroke();

  // Top foil stripe (clipped to card)
  ctx.save();
  drawRoundedRect(cardX, cardY, cardW, cardH, 28);
  ctx.clip();
  const barGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
  barGrad.addColorStop(0, formatMeta.accentHex);
  barGrad.addColorStop(1, "#ffffff33");
  ctx.fillStyle = barGrad;
  ctx.fillRect(cardX, cardY, cardW, 10);

  // Tear-off right panel tint
  ctx.fillStyle = "#090c14";
  ctx.fillRect(splitX, cardY + 10, cardX + cardW - splitX, cardH - 10);
  ctx.restore();

  // Poster frame (attempt CORS load, fall back gracefully to gold monogram)
  const posterX = cardX + 36;
  const posterY = cardY + 46;
  const posterW = 240;
  const posterH = 360;

  ctx.save();
  drawRoundedRect(posterX, posterY, posterW, posterH, 18);
  ctx.fillStyle = "#141926";
  ctx.fill();
  ctx.clip();

  let drewPoster = false;
  if (data.posterUrl) {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Poster load blocked"));
        img.src = optimizePosterUrl(data.posterUrl, "w500") || data.posterUrl!;
      });
      ctx.drawImage(img, posterX, posterY, posterW, posterH);
      drewPoster = true;
    } catch {
      drewPoster = false;
    }
  }

  if (!drewPoster) {
    const monGrad = ctx.createLinearGradient(posterX, posterY, posterX + posterW, posterY + posterH);
    monGrad.addColorStop(0, "#1c2336");
    monGrad.addColorStop(1, "#0d111b");
    ctx.fillStyle = monGrad;
    ctx.fillRect(posterX, posterY, posterW, posterH);

    ctx.fillStyle = formatMeta.accentHex;
    ctx.font = "800 72px Inter, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CB", posterX + posterW / 2, posterY + posterH / 2 + 12);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 14px Inter, -apple-system, sans-serif";
    ctx.fillText("CINEMA ARCHIVE", posterX + posterW / 2, posterY + posterH / 2 + 46);
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Poster border
  drawRoundedRect(posterX, posterY, posterW, posterH, 18);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Main text column
  const textX = posterX + posterW + 36;
  const maxTextW = splitX - textX - 32;

  ctx.fillStyle = formatMeta.accentHex;
  ctx.font = "700 14px Inter, -apple-system, sans-serif";
  ctx.fillText(`CINEBRIDGE  ·  ADMIT ONE  ·  ${formatMeta.shortLabel}`, textX, cardY + 72);

  // Film Title (wrap up to 2 lines)
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 38px Inter, -apple-system, sans-serif";
  const words = (data.title || "Cinema Visit").split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxTextW && line) {
      lines.push(line);
      line = w;
      if (lines.length === 2) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < 2) lines.push(line);
  lines.forEach((l, i) => {
    ctx.fillText(l, textX, cardY + 126 + i * 44);
  });

  const afterTitleY = cardY + 126 + lines.length * 44;

  // Venue + City
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 19px Inter, -apple-system, sans-serif";
  const venueText = `${data.venue}${data.city ? ` · ${data.city}` : ""}`;
  ctx.fillText(venueText.slice(0, 48), textX, afterTitleY + 12);

  // Rating + Occasion pill line
  let pillY = afterTitleY + 46;
  if (data.personalRating !== null && data.personalRating !== undefined) {
    ctx.fillStyle = "#f5b841";
    ctx.font = "800 22px Inter, -apple-system, sans-serif";
    ctx.fillText(`★ ${data.personalRating} / 5`, textX, pillY);
    if (data.occasion) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 16px Inter, -apple-system, sans-serif";
      ctx.fillText(`·  ${data.occasion}`, textX + 122, pillY);
    }
    pillY += 34;
  } else if (data.occasion) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 16px Inter, -apple-system, sans-serif";
    ctx.fillText(data.occasion, textX, pillY);
    pillY += 34;
  }

  // Metadata box
  const metaY = Math.max(pillY + 12, cardY + 290);
  drawRoundedRect(textX, metaY, maxTextW, 114, 16);
  ctx.fillStyle = "#080b12";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const colW = maxTextW / 3;
  const drawMetaCell = (idx: number, label: string, val: string, color = "#f8fafc") => {
    const cx = textX + 20 + idx * colW;
    ctx.fillStyle = "#64748b";
    ctx.font = "700 11px Inter, -apple-system, sans-serif";
    ctx.fillText(label.toUpperCase(), cx, metaY + 34);
    ctx.fillStyle = color;
    ctx.font = "700 19px Inter, -apple-system, sans-serif";
    ctx.fillText(val.slice(0, 16), cx, metaY + 72);
  };

  drawMetaCell(0, "DATE", `${dateParts.monthDay} ${dateParts.year}`);
  drawMetaCell(1, "SHOWTIME", dateParts.time);
  drawMetaCell(
    2,
    options.includeSeat ? "SEAT" : "FORMAT",
    options.includeSeat ? data.seat || data.auditorium || "General" : formatMeta.shortLabel,
    formatMeta.accentHex,
  );

  // Optional story quote below poster/meta
  if (options.includeStory && data.story) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "italic 16px Inter, -apple-system, sans-serif";
    const snippet =
      data.story.length > 96 ? `"${data.story.slice(0, 93)}..."` : `"${data.story}"`;
    ctx.fillText(snippet, posterX, cardY + cardH - 42);
  } else {
    ctx.fillStyle = "#64748b";
    ctx.font = "600 14px Inter, -apple-system, sans-serif";
    ctx.fillText("Logged on CineBridge · Personal Cinema Diary", posterX, cardY + cardH - 42);
  }

  // Perforated dashed vertical line + semicircular notches
  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(splitX, cardY + 26);
  ctx.lineTo(splitX, cardY + cardH - 26);
  ctx.stroke();
  ctx.restore();

  for (const ny of [cardY, cardY + cardH]) {
    ctx.beginPath();
    ctx.arc(splitX, ny, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#06070b";
    ctx.fill();
  }

  // Right stub content
  const stubCenterX = splitX + (cardX + cardW - splitX) / 2;
  ctx.textAlign = "center";

  ctx.fillStyle = formatMeta.accentHex;
  ctx.font = "800 28px Inter, -apple-system, sans-serif";
  ctx.fillText(formatMeta.shortLabel, stubCenterX, cardY + 100);

  ctx.fillStyle = "#64748b";
  ctx.font = "700 12px Inter, -apple-system, sans-serif";
  ctx.fillText(options.includePrice ? "ADMISSION" : "YEAR", stubCenterX, cardY + 150);

  ctx.fillStyle = "#34d399";
  ctx.font = "800 22px Inter, -apple-system, sans-serif";
  const rightVal =
    options.includePrice && data.ticketPriceMinor !== null && data.ticketPriceMinor !== undefined
      ? formatMinorCurrency(data.ticketPriceMinor, data.currencyCode)
      : dateParts.year || "2026";
  ctx.fillText(rightVal, stubCenterX, cardY + 184);

  // Vertical-style barcode block
  const bcX = splitX + 36;
  const bcY = cardY + cardH - 170;
  const bcW = cardX + cardW - splitX - 72;
  const bcH = 92;
  let curX = bcX;
  barcode.forEach((w, idx) => {
    const barW = w * 1.4;
    if (curX + barW > bcX + bcW) return;
    ctx.fillStyle = idx % 2 === 0 ? "#e2e8f0" : "#475569";
    ctx.fillRect(curX, bcY, barW, bcH);
    curX += barW + 2.2;
  });

  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 13px monospace";
  ctx.fillText(serial, stubCenterX, cardY + cardH - 46);

  const safeSlug = (data.title || "cinema-ticket")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);

  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `cinebridge-ticket-${safeSlug || "stub"}.png`;
  a.click();
}
