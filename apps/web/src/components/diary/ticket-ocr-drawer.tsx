"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import type { TitleSummaryDto } from "@/lib/types";
import type { ScreeningFormat } from "./types";

export interface ExtractedTicketDraft {
  matchedTitle: TitleSummaryDto | null;
  titleGuess: string | null;
  cinemaName: string | null;
  auditorium: string | null;
  seat: string | null;
  format: ScreeningFormat | null;
  visitedAt: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  redactedFields: string[];
  source: "ai" | "smart-local";
}

interface TicketOcrDrawerProps {
  onApply: (draft: ExtractedTicketDraft) => void;
}

const SAMPLE_SMS = `Cavea Galleria Tbilisi - Booking Confirmed!
Movie: Interstellar (IMAX)
Date: 2026-11-24 20:30
Hall 1 | Row G, Seat 8
Total Paid: 29.00 GEL
Order #994182`;

interface ApiOcrResponse {
  extractedTitleGuess: string | null;
  matchedCanonicalTitleId: string | null;
  matchedCanonicalTitle: string | null;
  cinemaName: string | null;
  auditorium: string | null;
  seat: string | null;
  format: ScreeningFormat | null;
  visitedAt: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  redactedFields: string[];
}

function parseLocally(raw: string): Omit<ExtractedTicketDraft, "matchedTitle" | "source"> {
  const formatMatch = raw.match(/\b(IMAX|DOLBY|4DX|3D|2D)\b/i);
  let format: ScreeningFormat | null = null;
  if (formatMatch) {
    const token = formatMatch[1]!.toUpperCase();
    if (token === "IMAX") format = "IMAX";
    else if (token === "DOLBY") format = "DOLBY";
    else if (token === "4DX") format = "FOUR_DX";
    else if (token === "3D") format = "THREE_D";
    else if (token === "2D") format = "TWO_D";
  }

  const hallMatch = raw.match(/\b(?:Hall|Auditorium|Screen|Room)\s*#?\s*([A-Z0-9-]{1,12})/i);
  const auditorium = hallMatch ? `Hall ${hallMatch[1]}` : null;

  const seatMatch =
    raw.match(/\b(Row\s*[A-Z0-9]+(?:\s*,?\s*Seat\s*\d{1,3})?)\b/i) ||
    raw.match(/\bSeat\s*[:#]?\s*([A-Z]?\s*\d{1,3})\b/i);
  const seat = seatMatch ? seatMatch[1]!.trim() : null;

  const priceMatch =
    raw.match(/(\d+(?:[.,]\d{1,2})?)\s*(GEL|USD|EUR|GBP|₾|\$|€|£)/i) ||
    raw.match(/(GEL|USD|EUR|GBP|₾|\$|€|£)\s*(\d+(?:[.,]\d{1,2})?)/i);
  let ticketPriceMinor: number | null = null;
  let currencyCode: string | null = null;
  if (priceMatch) {
    const p1 = priceMatch[1]!;
    const p2 = priceMatch[2]!;
    const isFirstNum = /^\d/.test(p1);
    const numStr = (isFirstNum ? p1 : p2).replace(",", ".");
    const curRaw = (isFirstNum ? p2 : p1).toUpperCase();
    const num = Number.parseFloat(numStr);
    if (Number.isFinite(num)) {
      ticketPriceMinor = Math.round(num * 100);
      currencyCode =
        curRaw === "₾" || curRaw === "GEL"
          ? "GEL"
          : curRaw === "$" || curRaw === "USD"
            ? "USD"
            : curRaw === "€" || curRaw === "EUR"
              ? "EUR"
              : curRaw === "£" || curRaw === "GBP"
                ? "GBP"
                : null;
    }
  }

  const dateMatch = raw.match(/(\d{4}-\d{2}-\d{2})(?:[T\s]+(\d{2}:\d{2}))?/);
  let visitedAt: string | null = null;
  if (dateMatch) {
    const isoAttempt = `${dateMatch[1]}T${dateMatch[2] ?? "20:00"}`;
    const parsedDate = new Date(isoAttempt);
    if (!Number.isNaN(parsedDate.getTime())) {
      visitedAt = parsedDate.toISOString();
    }
  }

  const titleLine =
    raw.match(/(?:Movie|Film|Title)\s*:\s*([^\n(|]+)/i)?.[1]?.trim() ?? null;
  const cinemaLine =
    raw.match(/(?:Cinema|Theater|Theatre|Venue)\s*:\s*([^\n|]+)/i)?.[1]?.trim() ??
    raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /cavea|amc|regal|cineworld|ode[o0]n|imax|cinema|kino|theater/i.test(l))
      ?.split(/[-|•]/)[0]
      ?.trim() ??
    null;

  return {
    titleGuess: titleLine,
    cinemaName: cinemaLine,
    auditorium,
    seat,
    format,
    visitedAt,
    ticketPriceMinor,
    currencyCode,
    redactedFields: [],
  };
}

export function TicketOcrDrawer({ onApply }: TicketOcrDrawerProps) {
  const [open, setOpen] = useState(false);
  const [rawText, setRawText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [preview, setPreview] = useState<ExtractedTicketDraft | null>(null);
  const [applied, setApplied] = useState(false);

  const handleExtract = async () => {
    const cleaned = rawText.trim();
    if (cleaned.length < 5) return;
    setParsing(true);
    setApplied(false);

    try {
      let draft: ExtractedTicketDraft;
      try {
        const res = await apiRequest<ApiOcrResponse>("/v1/ai/diary/ocr", {
          method: "POST",
          body: JSON.stringify({ rawTicketText: cleaned }),
        });

        let matchedTitle: TitleSummaryDto | null = null;
        if (res.matchedCanonicalTitleId) {
          const searchRes = await apiRequest<{ items: TitleSummaryDto[] }>(
            `/v1/catalog/titles?q=${encodeURIComponent(res.matchedCanonicalTitle || res.extractedTitleGuess || "")}&limit=5`,
          ).catch(() => ({ items: [] }));
          matchedTitle =
            searchRes.items.find((t) => t.id === res.matchedCanonicalTitleId) ??
            searchRes.items[0] ??
            null;
        }

        draft = {
          matchedTitle,
          titleGuess: res.matchedCanonicalTitle || res.extractedTitleGuess,
          cinemaName: res.cinemaName,
          auditorium: res.auditorium,
          seat: res.seat,
          format: res.format,
          visitedAt: res.visitedAt,
          ticketPriceMinor: res.ticketPriceMinor,
          currencyCode: res.currencyCode,
          redactedFields: res.redactedFields ?? [],
          source: "ai",
        };
      } catch {
        // Fallback: instant client-side smart parser + catalog lookup
        const local = parseLocally(cleaned);
        let matchedTitle: TitleSummaryDto | null = null;
        if (local.titleGuess) {
          const searchRes = await apiRequest<{ items: TitleSummaryDto[] }>(
            `/v1/catalog/titles?q=${encodeURIComponent(local.titleGuess)}&limit=3`,
          ).catch(() => ({ items: [] }));
          matchedTitle = searchRes.items[0] ?? null;
        }
        draft = {
          ...local,
          matchedTitle,
          source: "smart-local",
        };
      }

      setPreview(draft);
    } finally {
      setParsing(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-amber-400/25 bg-[#0d111b]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] sm:px-5"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
            <Wand2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-white">
              Smart Ticket Paste &amp; Auto-Fill
            </p>
            <p className="text-xs text-slate-400">
              Paste a cinema booking SMS or confirmation email — auto-fills movie, hall, seat,
              format &amp; price.
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-white/10 bg-[#080b12] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Order IDs, emails &amp; payment details are auto-redacted before parsing
            </span>
            <button
              type="button"
              onClick={() => {
                setRawText(SAMPLE_SMS);
                setPreview(null);
                setApplied(false);
              }}
              className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Try sample ticket
            </button>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setApplied(false);
            }}
            rows={4}
            placeholder="Paste your cinema SMS / email confirmation here…"
            className="w-full rounded-xl border border-white/10 bg-[#111623] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={parsing || rawText.trim().length < 5}
              onClick={() => void handleExtract()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {parsing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Extracting…
                </>
              ) : (
                <>
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Extract Ticket Details
                </>
              )}
            </button>
            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText("");
                  setPreview(null);
                  setApplied(false);
                }}
                className="text-xs font-medium text-slate-400 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          {preview && (
            <div className="space-y-3 rounded-xl border border-amber-400/30 bg-[#0d111b] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-200">
                  Extracted Preview ({preview.source === "ai" ? "AI Grounded" : "Instant Parser"})
                </span>
                {applied ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Applied to ticket!
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onApply(preview);
                      setApplied(true);
                    }}
                    className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
                  >
                    Apply to Form
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {(preview.matchedTitle?.canonicalTitle || preview.titleGuess) && (
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-white">
                    Film:{" "}
                    <strong>{preview.matchedTitle?.canonicalTitle || preview.titleGuess}</strong>
                  </span>
                )}
                {preview.cinemaName && (
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                    Venue: <strong>{preview.cinemaName}</strong>
                  </span>
                )}
                {preview.format && (
                  <span className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-1 font-bold text-amber-200">
                    {preview.format.replace("_", " ")}
                  </span>
                )}
                {preview.auditorium && (
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                    {preview.auditorium}
                  </span>
                )}
                {preview.seat && (
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                    Seat: <strong>{preview.seat}</strong>
                  </span>
                )}
                {preview.ticketPriceMinor !== null && (
                  <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2 py-1 text-emerald-200">
                    {(preview.ticketPriceMinor / 100).toFixed(2)} {preview.currencyCode ?? ""}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
