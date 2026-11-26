"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Loader2,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { MovieSearchPicker } from "@/components/diary/movie-search-picker";
import { SeatMapPicker } from "@/components/diary/seat-map-picker";
import {
  TicketOcrDrawer,
  type ExtractedTicketDraft,
} from "@/components/diary/ticket-ocr-drawer";
import {
  downloadTicketStubPng,
  TicketStub,
  type TicketStubData,
} from "@/components/diary/ticket-stub";
import {
  FORMAT_META,
  OCCASION_PRESETS,
  SCREENING_FORMAT_ORDER,
  type CinemaDto,
  type CollectionOptionDto,
  type ScreeningFormat,
  type VisitMediaKind,
} from "@/components/diary/types";
import { StarRatingPicker } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { TitleSummaryDto } from "@/lib/types";

interface QueuedPhoto {
  id: string;
  file: File;
  previewUrl: string;
  kind: VisitMediaKind;
  redactTicket: boolean;
  approvedForPublicCover: boolean;
}

interface LastCinemaMemory {
  cinemaId: string;
  manualCinemaName: string;
  city: string;
  currencyCode: string;
  label: string;
}

const LAST_CINEMA_KEY = "cb_diary_last_cinema_v1";

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function NewVisitFlow() {
  const searchParams = useSearchParams();
  const preselectedTitleId = searchParams.get("titleId") ?? "";
  const { account, country } = useAuth();

  // Reference data
  const [quickPicks, setQuickPicks] = useState<TitleSummaryDto[]>([]);
  const [quickPickLabel, setQuickPickLabel] = useState("Trending in Catalog");
  const [cinemas, setCinemas] = useState<CinemaDto[]>([]);
  const [collections, setCollections] = useState<CollectionOptionDto[]>([]);
  const [lastCinema, setLastCinema] = useState<LastCinemaMemory | null>(null);

  // Guided step (1 | 2 | 3)
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: What & Where
  const [selectedTitle, setSelectedTitle] = useState<TitleSummaryDto | null>(null);
  const [cinemaId, setCinemaId] = useState("");
  const [manualCinemaName, setManualCinemaName] = useState("");
  const [city, setCity] = useState(country === "GE" ? "Tbilisi" : "");
  const [visitedAt, setVisitedAt] = useState(() => toLocalDateTimeInput(new Date()));

  // Step 2: Seat, Format & Ticket
  const [format, setFormat] = useState<ScreeningFormat>("IMAX");
  const [auditorium, setAuditorium] = useState("");
  const [seat, setSeat] = useState("");
  const [priceMajor, setPriceMajor] = useState("");
  const [currencyCode, setCurrencyCode] = useState(
    country === "GE" ? "GEL" : country === "GB" ? "GBP" : country === "DE" ? "EUR" : "USD",
  );

  // Step 3: Vibe, Rating, Story & Photos
  const [personalRating, setPersonalRating] = useState<number | null>(4.5);
  const [occasion, setOccasion] = useState("");
  const [story, setStory] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [visibility, setVisibility] = useState("PRIVATE");
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<string[]>([]);
  const [syncToLibrary, setSyncToLibrary] = useState(true);
  const [photos, setPhotos] = useState<QueuedPhoto[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Submission & celebration state
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedVisit, setSavedVisit] = useState<{ id: string; stub: TicketStubData } | null>(null);
  const [downloadingPng, setDownloadingPng] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    photoUrlsRef.current = photos.map((p) => p.previewUrl);
  }, [photos]);

  // Revoke photo object URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of photoUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  // Load Remembered Last Cinema
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LAST_CINEMA_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LastCinemaMemory;
        if (parsed.label) setLastCinema(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Load cinemas, collections, quick picks (Watchlist -> Trending), and preselected title
  useEffect(() => {
    void Promise.all([
      apiRequest<{ items: CinemaDto[] }>("/v1/cinemas?limit=40").catch(() => ({ items: [] })),
      account
        ? apiRequest<{ items: CollectionOptionDto[] }>("/v1/collections?limit=30").catch(() => ({
            items: [],
          }))
        : Promise.resolve({ items: [] }),
      account
        ? apiRequest<{
            items: Array<{ title: TitleSummaryDto | null }>;
          }>("/v1/me/watch-history?status=WATCH_LATER&limit=8").catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
      apiRequest<{ items: TitleSummaryDto[] }>("/v1/catalog/titles/trending?limit=10").catch(
        () => ({ items: [] }),
      ),
      preselectedTitleId
        ? apiRequest<TitleSummaryDto>(`/v1/catalog/titles/${preselectedTitleId}`).catch(() => null)
        : Promise.resolve(null),
    ]).then(([cRes, colRes, wlRes, trendRes, preTitle]) => {
      setCinemas(cRes.items);
      setCollections(colRes.items.filter((c) => c.type !== "SMART"));

      const wlTitles = wlRes.items
        .map((x) => x.title)
        .filter((t): t is TitleSummaryDto => Boolean(t));
      if (wlTitles.length > 0) {
        setQuickPicks(wlTitles);
        setQuickPickLabel("From Your Watchlist");
      } else {
        setQuickPicks(trendRes.items);
        setQuickPickLabel("Trending Films");
      }

      if (preTitle) {
        setSelectedTitle(preTitle);
      }
    });
  }, [account, preselectedTitleId]);

  const addPhotoFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) =>
      ["image/jpeg", "image/png", "image/webp"].includes(f.type),
    );
    if (incoming.length === 0) return;

    setPhotos((prev) => {
      const remaining = Math.max(0, 6 - prev.length);
      const nextBatch = incoming.slice(0, remaining).map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        previewUrl: URL.createObjectURL(file),
        kind: (prev.length === 0 && idx === 0 ? "TICKET" : "PHOTO") as VisitMediaKind,
        redactTicket: true,
        approvedForPublicCover: false,
      }));
      return [...prev, ...nextBatch];
    });
  }, []);

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const applyQuickDate = (preset: "now" | "last-night" | "yesterday") => {
    const d = new Date();
    if (preset === "last-night") {
      d.setDate(d.getDate() - 1);
      d.setHours(20, 30, 0, 0);
    } else if (preset === "yesterday") {
      d.setDate(d.getDate() - 1);
      d.setHours(18, 0, 0, 0);
    }
    setVisitedAt(toLocalDateTimeInput(d));
  };

  const handleApplyOcr = (draft: ExtractedTicketDraft) => {
    if (draft.matchedTitle) setSelectedTitle(draft.matchedTitle);
    if (draft.cinemaName) {
      const match = cinemas.find((c) =>
        c.name.toLowerCase().includes(draft.cinemaName!.toLowerCase()),
      );
      if (match) {
        setCinemaId(match.id);
        setManualCinemaName("");
        setCity(match.city);
      } else {
        setCinemaId("");
        setManualCinemaName(draft.cinemaName);
      }
    }
    if (draft.format) setFormat(draft.format);
    if (draft.auditorium) setAuditorium(draft.auditorium);
    if (draft.seat) setSeat(draft.seat);
    if (draft.visitedAt) {
      const d = new Date(draft.visitedAt);
      if (!Number.isNaN(d.getTime())) setVisitedAt(toLocalDateTimeInput(d));
    }
    if (draft.ticketPriceMinor !== null) {
      setPriceMajor((draft.ticketPriceMinor / 100).toFixed(2));
    }
    if (draft.currencyCode) {
      setCurrencyCode(draft.currencyCode);
    }
  };

  const selectedCinemaObj = useMemo(
    () => cinemas.find((c) => c.id === cinemaId) ?? null,
    [cinemas, cinemaId],
  );

  const liveVenueName = selectedCinemaObj?.name || manualCinemaName.trim() || "";
  const liveCityName = selectedCinemaObj?.city || city.trim() || null;
  const livePriceMinor =
    priceMajor.trim() !== "" && Number.isFinite(Number.parseFloat(priceMajor))
      ? Math.max(0, Math.round(Number.parseFloat(priceMajor) * 100))
      : null;

  const liveStubData: TicketStubData = {
    title: selectedTitle?.canonicalTitle ?? "",
    releaseYear: selectedTitle?.releaseYear ?? null,
    posterUrl: selectedTitle?.posterUrl ?? null,
    venue: liveVenueName,
    city: liveCityName,
    visitedAt: visitedAt ? new Date(visitedAt).toISOString() : new Date().toISOString(),
    format,
    auditorium: auditorium.trim() || null,
    seat: seat.trim() || null,
    ticketPriceMinor: livePriceMinor,
    currencyCode: livePriceMinor !== null ? currencyCode : null,
    personalRating,
    occasion: occasion.trim() || null,
    story: story.trim() || null,
    visibility,
    photoCount: photos.length,
  };

  const toggleCollection = (id: string) => {
    setSelectedCollectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTitle) {
      setError("Please select the movie or series you watched in Step 1.");
      setStep(1);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const visitedIso = new Date(visitedAt).toISOString();
      const created = await apiRequest<{ id: string }>("/v1/cinema-visits", {
        method: "POST",
        body: JSON.stringify({
          titleId: selectedTitle.id,
          cinemaId: cinemaId || null,
          manualCinemaName: !cinemaId ? manualCinemaName.trim() || null : null,
          city: liveCityName,
          countryCode: country,
          visitedAt: visitedIso,
          timezone: country === "GE" ? "Asia/Tbilisi" : "UTC",
          auditorium: auditorium.trim() || null,
          seat: seat.trim() || null,
          format,
          ticketPriceMinor: livePriceMinor,
          currencyCode: livePriceMinor !== null ? currencyCode : null,
          occasion: occasion.trim() || null,
          personalRating,
          story: story.trim() || null,
          privateNotes: privateNotes.trim() || null,
          visibility,
          shareSpending: false,
          shareLocation: false,
          collectionIds: selectedCollectionIds,
        }),
      });

      // Remember last cinema for 1-tap reuse next time
      if (liveVenueName) {
        try {
          const memory: LastCinemaMemory = {
            cinemaId,
            manualCinemaName: !cinemaId ? manualCinemaName.trim() : "",
            city: liveCityName ?? "",
            currencyCode,
            label: `${liveVenueName}${liveCityName ? ` (${liveCityName})` : ""}`,
          };
          window.localStorage.setItem(LAST_CINEMA_KEY, JSON.stringify(memory));
        } catch {
          // Ignore storage failures
        }
      }

      // Upload all queued photos sequentially
      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i]!;
        const dataBase64 = await fileToBase64(photo.file);
        await apiRequest(`/v1/cinema-visits/${created.id}/media`, {
          method: "POST",
          body: JSON.stringify({
            kind: photo.kind,
            mimeType: photo.file.type || "image/jpeg",
            dataBase64,
            isCover: i === 0,
            redactTicket: photo.kind === "TICKET" ? photo.redactTicket : false,
            approvedForPublicCover:
              photo.kind === "TICKET"
                ? photo.redactTicket && photo.approvedForPublicCover
                : photo.approvedForPublicCover,
          }),
        });
      }

      // Optional automatic sync to Personal Library (Watched + Rating)
      if (syncToLibrary) {
        await apiRequest(`/v1/me/watch-history/${selectedTitle.id}`, {
          method: "PUT",
          body: JSON.stringify({
            status: "WATCHED",
            watchedAt: visitedIso,
          }),
        }).catch(() => undefined);

        if (personalRating !== null) {
          await apiRequest(`/v1/me/ratings/${selectedTitle.id}`, {
            method: "PUT",
            body: JSON.stringify({ score: personalRating }),
          }).catch(() => undefined);
        }
      }

      setSavedVisit({
        id: created.id,
        stub: { ...liveStubData, id: created.id },
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save cinema visit.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetForAnother = () => {
    setSavedVisit(null);
    setSelectedTitle(null);
    setSeat("");
    setAuditorium("");
    setOccasion("");
    setStory("");
    setPrivateNotes("");
    setPhotos([]);
    setStep(1);
    setError(null);
  };

  // ============================================================
  // CELEBRATION SCREEN AFTER PRINTING TICKET
  // ============================================================
  if (savedVisit) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-4">
        <div className="relative overflow-hidden rounded-3xl border border-amber-400/35 bg-[#0d111b] p-6 text-center sm:p-8">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_90%_at_50%_0%,rgba(245,184,65,0.18),transparent_65%)]"
            aria-hidden="true"
          />
          <div className="relative space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Ticket Stub Printed &amp; Archived!
            </h1>
            <p className="mx-auto max-w-md text-sm text-slate-400">
              Your cinema memory is safely stored in your private diary
              {syncToLibrary ? " and marked Watched in your Personal Library." : "."}
            </p>
          </div>
        </div>

        <TicketStub data={savedVisit.stub} variant="hero" />

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={downloadingPng}
            onClick={async () => {
              setDownloadingPng(true);
              try {
                await downloadTicketStubPng(savedVisit.stub, {
                  includeSeat: false,
                  includePrice: false,
                  includeStory: Boolean(savedVisit.stub.story),
                });
              } finally {
                setDownloadingPng(false);
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {downloadingPng ? "Rendering PNG…" : "Download Shareable Ticket PNG"}
          </button>

          <Link
            href={`/diary/${savedVisit.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-5 py-2.5 text-xs font-bold text-white transition hover:border-amber-400/50"
          >
            Open Full Memory
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={resetForAnother}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Log Another Visit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/diary"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-amber-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Cinema Diary
          </Link>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Log a Cinema Visit
          </h1>
          <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
            Watch your collectible ticket stub come alive as you build your memory.
          </p>
        </div>

        {/* 3-Step Indicator Pills */}
        <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#0d111b] p-1.5">
          {(
            [
              { num: 1, label: "1. Film & Venue" },
              { num: 2, label: "2. Seat & Format" },
              { num: 3, label: "3. Story & Photos" },
            ] as const
          ).map((s) => {
            const active = step === s.num;
            const done = step > s.num || (s.num === 1 && Boolean(selectedTitle));
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-amber-400 text-slate-950"
                    : done
                      ? "bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      : "text-slate-400 hover:text-white"
                }`}
              >
                {done && !active && <Check className="h-3 w-3" aria-hidden="true" />}
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Feature 3: Smart Ticket Paste / AI Auto-Fill */}
      <TicketOcrDrawer onApply={handleApplyOcr} />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-xs font-medium text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Main Two-Column Studio: Left Guided Form | Right Sticky Live Ticket Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:items-start">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* ============================================================
              STEP 1: WHAT & WHERE
          ============================================================ */}
          {step === 1 && (
            <div className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Step 1 of 3
                </span>
                <h2 className="mt-0.5 text-lg font-extrabold text-white">
                  What did you watch, and where?
                </h2>
              </div>

              {/* Searchable 926+ Movie Picker */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-200">
                  Movie / Series <span className="text-amber-300">*</span>
                </span>
                <MovieSearchPicker
                  selectedTitle={selectedTitle}
                  onSelect={(t) => setSelectedTitle(t)}
                  quickPicks={quickPicks}
                  quickPickLabel={quickPickLabel}
                />
              </div>

              {/* Screening Date & Quick Date Chips */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="visit-date" className="text-xs font-semibold text-slate-200">
                    Screening Date &amp; Time
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "now", label: "Just Now" },
                        { id: "last-night", label: "Last Night 20:30" },
                        { id: "yesterday", label: "Yesterday" },
                      ] as const
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => applyQuickDate(q.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
                      >
                        <Calendar className="h-3 w-3 text-amber-300" aria-hidden="true" />
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="visit-date"
                  type="datetime-local"
                  required
                  value={visitedAt}
                  onChange={(e) => setVisitedAt(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white focus:border-amber-400"
                />
              </div>

              {/* Venue Picker + Remember Last Cinema */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <MapPin className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    Cinema Venue
                  </span>
                  {lastCinema && (
                    <button
                      type="button"
                      onClick={() => {
                        setCinemaId(lastCinema.cinemaId);
                        setManualCinemaName(lastCinema.manualCinemaName);
                        setCity(lastCinema.city);
                        setCurrencyCode(lastCinema.currencyCode);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25"
                    >
                      <History className="h-3 w-3" aria-hidden="true" />
                      Last used: {lastCinema.label}
                    </button>
                  )}
                </div>

                {/* Quick Verified Cinema Pills */}
                {cinemas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {cinemas.slice(0, 6).map((c) => {
                      const active = cinemaId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setCinemaId(active ? "" : c.id);
                            if (!active) {
                              setManualCinemaName("");
                              setCity(c.city);
                            }
                          }}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-amber-400 bg-amber-400 text-slate-950"
                              : "border-white/10 bg-[#141926] text-slate-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          {c.name} <span className="opacity-70">({c.city})</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="visit-manual-cinema"
                      className="block text-[11px] font-medium text-slate-400"
                    >
                      Or enter any cinema name
                    </label>
                    <input
                      id="visit-manual-cinema"
                      value={selectedCinemaObj ? selectedCinemaObj.name : manualCinemaName}
                      onChange={(e) => {
                        setCinemaId("");
                        setManualCinemaName(e.target.value);
                      }}
                      placeholder="Cavea Galleria Tbilisi, AMC Lincoln Square…"
                      className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="visit-city"
                      className="block text-[11px] font-medium text-slate-400"
                    >
                      City
                    </label>
                    <input
                      id="visit-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Tbilisi"
                      className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedTitle) {
                      setError("Pick a movie or series first to continue.");
                      return;
                    }
                    setError(null);
                    setStep(2);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                >
                  Next: Seat &amp; Format
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================
              STEP 2: SEAT, FORMAT & TICKET
          ============================================================ */}
          {step === 2 && (
            <div className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Step 2 of 3
                </span>
                <h2 className="mt-0.5 text-lg font-extrabold text-white">
                  Choose your format, seat &amp; ticket
                </h2>
              </div>

              {/* Visual Format Foil Cards */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-200">
                  Screening Format (changes your ticket foil!)
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SCREENING_FORMAT_ORDER.map((fmt) => {
                    const meta = FORMAT_META[fmt];
                    const active = format === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormat(fmt)}
                        className={`rounded-xl border p-3 text-left transition ${
                          active
                            ? `${meta.pillClass} ring-1 ring-white/25`
                            : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-extrabold">{meta.shortLabel}</span>
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.accentHex }}
                          />
                        </div>
                        <p className="mt-0.5 text-[11px] opacity-75">{meta.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Mini Auditorium Seat Selector */}
              <SeatMapPicker value={seat} onChange={setSeat} />

              {/* Custom Seat / Auditorium / Ticket Price */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="visit-hall" className="block text-xs font-semibold text-slate-200">
                    Auditorium / Hall
                  </label>
                  <input
                    id="visit-hall"
                    value={auditorium}
                    onChange={(e) => setAuditorium(e.target.value)}
                    placeholder="Hall 1"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="visit-seat"
                    className="flex items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    Seat <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  </label>
                  <input
                    id="visit-seat"
                    value={seat}
                    onChange={(e) => setSeat(e.target.value)}
                    placeholder="Row F, Seat 6"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="visit-price"
                    className="flex items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    Ticket Price <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      id="visit-price"
                      type="number"
                      step="0.01"
                      min="0"
                      value={priceMajor}
                      onChange={(e) => setPriceMajor(e.target.value)}
                      placeholder="29.00"
                      className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                    />
                    <select
                      aria-label="Currency"
                      value={currencyCode}
                      onChange={(e) => setCurrencyCode(e.target.value)}
                      className="rounded-xl border border-white/15 bg-[#141926] px-2.5 text-xs font-bold text-white"
                    >
                      <option value="GEL">GEL</option>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                >
                  Next: Rating, Story &amp; Photos
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================
              STEP 3: VIBE, RATING, STORY & PHOTOS
          ============================================================ */}
          {step === 3 && (
            <div className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Step 3 of 3
                </span>
                <h2 className="mt-0.5 text-lg font-extrabold text-white">
                  Capture the vibe, rating &amp; photos
                </h2>
              </div>

              {/* Rating */}
              <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#080b12] p-4">
                <span className="block text-xs font-semibold text-slate-200">
                  How was the screening?
                </span>
                <StarRatingPicker value={personalRating} onChange={setPersonalRating} />
              </div>

              {/* Quick Occasion / Vibe Chips */}
              <div className="space-y-2">
                <label htmlFor="visit-occasion" className="block text-xs font-semibold text-slate-200">
                  Occasion / Vibe
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {OCCASION_PRESETS.map((preset) => {
                    const active = occasion === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setOccasion(active ? "" : preset)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "border-amber-400 bg-amber-400 text-slate-950"
                            : "border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/45 hover:text-white"
                        }`}
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {preset}
                      </button>
                    );
                  })}
                </div>
                <input
                  id="visit-occasion"
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  placeholder="Or type your own occasion…"
                  className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400"
                />
              </div>

              {/* Story & Private Notes */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="visit-story" className="block text-xs font-semibold text-slate-200">
                    Memory Story
                  </label>
                  <textarea
                    id="visit-story"
                    rows={3}
                    value={story}
                    onChange={(e) => setStory(e.target.value)}
                    placeholder="The sound during the docking scene shook the whole room…"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] p-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="visit-private-notes"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-200"
                  >
                    Private Notes
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                      Never public
                    </span>
                  </label>
                  <textarea
                    id="visit-private-notes"
                    rows={3}
                    value={privateNotes}
                    onChange={(e) => setPrivateNotes(e.target.value)}
                    placeholder="Personal reflections kept strictly private…"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] p-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
                  />
                </div>
              </div>

              {/* Drag-and-Drop Multi-Photo Memory Strip */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <Upload className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    Ticket Stub &amp; Cinema Photos (up to 6)
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    EXIF stripped &amp; private vault
                  </span>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files) addPhotoFiles(e.dataTransfer.files);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition ${
                    isDragging
                      ? "border-amber-400 bg-amber-500/10"
                      : "border-white/15 bg-[#111623] hover:border-amber-400/50"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      if (e.target.files) addPhotoFiles(e.target.files);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                  <Upload className="mx-auto h-5 w-5 text-amber-300" aria-hidden="true" />
                  <p className="mt-1.5 text-xs font-semibold text-white">
                    Drag &amp; drop ticket stubs, popcorn pics, or selfies — or click to browse
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    JPG, PNG, or WebP · QR &amp; barcode zones auto-redacted for tickets
                  </p>
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {photos.map((photo) => (
                      <div
                        key={photo.id}
                        className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#111623] p-2.5"
                      >
                        <img
                          src={photo.previewUrl}
                          alt="Preview"
                          decoding="async"
                          className="h-16 w-16 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <select
                              aria-label="Photo kind"
                              value={photo.kind}
                              onChange={(e) =>
                                setPhotos((prev) =>
                                  prev.map((p) =>
                                    p.id === photo.id
                                      ? { ...p, kind: e.target.value as VisitMediaKind }
                                      : p,
                                  ),
                                )
                              }
                              className="rounded-md border border-white/10 bg-[#080b12] px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              <option value="TICKET">Ticket Stub</option>
                              <option value="PHOTO">Cinema Photo</option>
                              <option value="SNACK">Popcorn / Snack</option>
                              <option value="SELFIE">Selfie</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => removePhoto(photo.id)}
                              aria-label="Remove photo"
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          {photo.kind === "TICKET" && (
                            <label className="flex items-center gap-1.5 text-[10px] text-slate-300">
                              <input
                                type="checkbox"
                                checked={photo.redactTicket}
                                onChange={(e) =>
                                  setPhotos((prev) =>
                                    prev.map((p) =>
                                      p.id === photo.id
                                        ? { ...p, redactTicket: e.target.checked }
                                        : p,
                                    ),
                                  )
                                }
                              />
                              Auto-redact QR &amp; barcode
                            </label>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Visibility, Collections & Library Sync */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="visit-visibility"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Visibility
                  </label>
                  <select
                    id="visit-visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <option value="PRIVATE">Private (Only me)</option>
                    <option value="FRIENDS">Friends (Sanitized card)</option>
                    <option value="UNLISTED">Unlisted (Sanitized card)</option>
                    <option value="PUBLIC">Public (Sanitized card)</option>
                  </select>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                  <input
                    type="checkbox"
                    checked={syncToLibrary}
                    onChange={(e) => setSyncToLibrary(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  <span>
                    <strong className="inline-flex items-center gap-1 text-white">
                      <BookmarkCheck className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      Sync to My Library
                    </strong>
                    <span className="block text-[11px] text-slate-300">
                      Also mark as Watched &amp; save rating
                    </span>
                  </span>
                </label>
              </div>

              {collections.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-200">
                    Attach to Collections (optional)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {collections.map((c) => {
                      const active = selectedCollectionIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleCollection(c.id)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            active
                              ? "border-amber-400 bg-amber-400/20 text-amber-200"
                              : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Printing Ticket…
                    </>
                  ) : (
                    <>
                      <Ticket className="h-4 w-4" aria-hidden="true" />
                      Print &amp; Save Cinema Memory
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </form>

        {/* ============================================================
            FEATURE 1: STICKY LIVE INTERACTIVE TICKET PREVIEW
        ============================================================ */}
        <aside className="space-y-3 lg:sticky lg:top-20">
          <div className="flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Live Ticket Preview
            </span>
            <span className="text-[11px] text-slate-400">
              Updates as you type
            </span>
          </div>

          <TicketStub data={liveStubData} variant="preview" />

          <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-3.5 text-[11px] text-slate-400">
            <p className="flex items-center gap-1.5 font-semibold text-slate-200">
              <Lock className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              Privacy Built In
            </p>
            <p className="mt-1 leading-relaxed">
              Seat numbers, ticket prices, original ticket photos, and private notes stay locked to
              your account by default — even when you download or share a sanitized stub card.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function NewDiaryVisitPage() {
  return (
    <Suspense fallback={<div className="cb-shimmer h-96 rounded-3xl" />}>
      <NewVisitFlow />
    </Suspense>
  );
}
