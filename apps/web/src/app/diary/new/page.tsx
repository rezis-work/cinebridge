"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, ShieldCheck, Upload } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge, StarRatingPicker } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { TitleSummaryDto } from "@/lib/types";

interface CinemaDto {
  id: string;
  name: string;
  city: string;
  countryCode: string;
}

interface CollectionOptionDto {
  id: string;
  name: string;
  type: string;
}

function NewVisitForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedTitleId = searchParams.get("titleId") ?? "";
  const { account, country } = useAuth();

  const [titles, setTitles] = useState<TitleSummaryDto[]>([]);
  const [cinemas, setCinemas] = useState<CinemaDto[]>([]);
  const [collections, setCollections] = useState<CollectionOptionDto[]>([]);

  const [titleId, setTitleId] = useState(preselectedTitleId);
  const [cinemaId, setCinemaId] = useState("");
  const [manualCinemaName, setManualCinemaName] = useState("");
  const [city, setCity] = useState(country === "GE" ? "Tbilisi" : "");
  const [visitedAt, setVisitedAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [format, setFormat] = useState("IMAX");
  const [auditorium, setAuditorium] = useState("");
  const [seat, setSeat] = useState("");
  const [priceMajor, setPriceMajor] = useState("");
  const [currencyCode, setCurrencyCode] = useState(country === "GE" ? "GEL" : "USD");
  const [occasion, setOccasion] = useState("");
  const [personalRating, setPersonalRating] = useState<number | null>(4.5);
  const [story, setStory] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [visibility, setVisibility] = useState("PRIVATE");
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<string[]>([]);

  // Optional media upload
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaKind, setMediaKind] = useState<"PHOTO" | "TICKET" | "SNACK" | "SELFIE">("PHOTO");
  const [redactTicket, setRedactTicket] = useState(true);
  const [approvedForPublicCover, setApprovedForPublicCover] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void Promise.all([
      apiRequest<{ items: TitleSummaryDto[] }>("/v1/catalog/titles?limit=30"),
      apiRequest<{ items: CinemaDto[] }>("/v1/cinemas?limit=30"),
      account
        ? apiRequest<{ items: CollectionOptionDto[] }>("/v1/collections")
        : Promise.resolve({ items: [] }),
    ]).then(([tRes, cRes, colRes]) => {
      setTitles(tRes.items);
      if (!preselectedTitleId && tRes.items[0]) setTitleId(tRes.items[0].id);
      setCinemas(cRes.items);
      setCollections(colRes.items.filter((c) => c.type !== "SMART"));
    });
  }, [account, preselectedTitleId]);

  const toggleCollection = (id: string) => {
    setSelectedCollectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const priceMinor =
        priceMajor.trim() !== "" ? Math.round(Number.parseFloat(priceMajor) * 100) : null;

      const created = await apiRequest<{ id: string }>("/v1/cinema-visits", {
        method: "POST",
        body: JSON.stringify({
          titleId,
          cinemaId: cinemaId || null,
          manualCinemaName: !cinemaId ? manualCinemaName.trim() || null : null,
          city: city.trim() || null,
          countryCode: country,
          visitedAt: new Date(visitedAt).toISOString(),
          timezone: country === "GE" ? "Asia/Tbilisi" : "UTC",
          auditorium: auditorium.trim() || null,
          seat: seat.trim() || null,
          format,
          ticketPriceMinor: priceMinor,
          currencyCode: priceMinor !== null ? currencyCode : null,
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

      if (mediaFile) {
        const buffer = await mediaFile.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]!);
        }
        const dataBase64 = btoa(binary);
        await apiRequest(`/v1/cinema-visits/${created.id}/media`, {
          method: "POST",
          body: JSON.stringify({
            kind: mediaKind,
            mimeType: mediaFile.type || "image/jpeg",
            dataBase64,
            isCover: true,
            redactTicket: mediaKind === "TICKET" ? redactTicket : false,
            approvedForPublicCover:
              mediaKind === "TICKET" ? redactTicket && approvedForPublicCover : approvedForPublicCover,
          }),
        });
      }

      router.push(`/diary/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save cinema visit");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Log a Cinema Visit</h1>
        <p className="mt-1 text-sm text-slate-400">
          Every screening creates a distinct memory record. Seat, spending, and original ticket
          photos stay strictly private by default.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-800 bg-[#111521] p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="visit-title" className="block text-xs font-medium text-slate-200">
              Movie / Title
            </label>
            <select
              id="visit-title"
              required
              value={titleId}
              onChange={(e) => setTitleId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {titles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.canonicalTitle} {t.releaseYear ? `(${t.releaseYear})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="visit-date" className="block text-xs font-medium text-slate-200">
              Screening Date &amp; Time
            </label>
            <input
              id="visit-date"
              type="datetime-local"
              required
              value={visitedAt}
              onChange={(e) => setVisitedAt(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="visit-cinema" className="block text-xs font-medium text-slate-200">
              Cinema Venue
            </label>
            <select
              id="visit-cinema"
              value={cinemaId}
              onChange={(e) => setCinemaId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">Enter manually...</option>
              {cinemas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
          </div>
          {!cinemaId && (
            <div>
              <label htmlFor="visit-manual-cinema" className="block text-xs font-medium text-slate-200">
                Manual Cinema Name
              </label>
              <input
                id="visit-manual-cinema"
                value={manualCinemaName}
                onChange={(e) => setManualCinemaName(e.target.value)}
                placeholder="Cavea Galleria Tbilisi"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          )}
          <div>
            <label htmlFor="visit-city" className="block text-xs font-medium text-slate-200">
              City
            </label>
            <input
              id="visit-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Tbilisi"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="visit-format" className="block text-xs font-medium text-slate-200">
              Format
            </label>
            <select
              id="visit-format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="TWO_D">2D</option>
              <option value="THREE_D">3D</option>
              <option value="IMAX">IMAX</option>
              <option value="DOLBY">Dolby</option>
              <option value="FOUR_DX">4DX</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label htmlFor="visit-hall" className="block text-xs font-medium text-slate-200">
              Auditorium
            </label>
            <input
              id="visit-hall"
              value={auditorium}
              onChange={(e) => setAuditorium(e.target.value)}
              placeholder="Hall 1"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="visit-seat" className="flex items-center gap-1 text-xs font-medium text-slate-200">
              Seat <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
            </label>
            <input
              id="visit-seat"
              value={seat}
              onChange={(e) => setSeat(e.target.value)}
              placeholder="Row G, 14"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="visit-price" className="flex items-center gap-1 text-xs font-medium text-slate-200">
              Price ({currencyCode}) <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
            </label>
            <div className="mt-1 flex gap-1">
              <input
                id="visit-price"
                type="number"
                step="0.01"
                min="0"
                value={priceMajor}
                onChange={(e) => setPriceMajor(e.target.value)}
                placeholder="29.00"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
              />
              <select
                aria-label="Currency"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
              >
                <option value="GEL">GEL</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-200">Personal Rating</span>
          <StarRatingPicker value={personalRating} onChange={setPersonalRating} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="visit-occasion" className="block text-xs font-medium text-slate-200">
              Occasion
            </label>
            <input
              id="visit-occasion"
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder="Saturday IMAX night with friends"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="visit-visibility" className="block text-xs font-medium text-slate-200">
              Visit Visibility (Private by default)
            </label>
            <select
              id="visit-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="PRIVATE">Private (Only me)</option>
              <option value="FRIENDS">Friends (Sanitized card)</option>
              <option value="UNLISTED">Unlisted (Sanitized card)</option>
              <option value="PUBLIC">Public (Sanitized card)</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="visit-story" className="block text-xs font-medium text-slate-200">
            Memory Story
          </label>
          <textarea
            id="visit-story"
            rows={2}
            value={story}
            onChange={(e) => setStory(e.target.value)}
            placeholder="How was the screening experience?"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label htmlFor="visit-private-notes" className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
            Private Notes <Badge variant="slate">Never shared publicly</Badge>
          </label>
          <textarea
            id="visit-private-notes"
            rows={2}
            value={privateNotes}
            onChange={(e) => setPrivateNotes(e.target.value)}
            placeholder="Personal notes kept strictly private..."
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        {collections.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-200">
              Attach to Collections (optional)
            </legend>
            <div className="flex flex-wrap gap-2">
              {collections.map((c) => {
                const checked = selectedCollectionIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleCollection(c.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      checked
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-950 text-slate-300"
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
              <Upload className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Attach Photo or Ticket (optional)
            </span>
            <Badge variant="emerald">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              EXIF stripped &amp; private bucket
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              aria-label="Media kind"
              value={mediaKind}
              onChange={(e) =>
                setMediaKind(e.target.value as "PHOTO" | "TICKET" | "SNACK" | "SELFIE")
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="PHOTO">Cinema Photo</option>
              <option value="TICKET">Ticket Stub</option>
              <option value="SNACK">Popcorn / Snack</option>
              <option value="SELFIE">Selfie</option>
            </select>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Upload visit photo or ticket image"
              onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
              className="text-xs text-slate-300"
            />
          </div>
          {mediaKind === "TICKET" && (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={redactTicket}
                onChange={(e) => setRedactTicket(e.target.checked)}
              />
              Auto-redact QR codes, barcodes &amp; booking zones on sanitized copy
            </label>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={approvedForPublicCover}
              onChange={(e) => setApprovedForPublicCover(e.target.checked)}
            />
            Approve sanitized copy as public visit cover
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
        >
          {submitting ? "Saving cinema memory..." : "Save Cinema Visit"}
        </button>
      </form>
    </div>
  );
}

export default function NewDiaryVisitPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-900/50" />}>
      <NewVisitForm />
    </Suspense>
  );
}
