"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Check,
  Download,
  Edit3,
  ExternalLink,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { SeatMapPicker } from "@/components/diary/seat-map-picker";
import {
  downloadTicketStubPng,
  TicketStub,
  type TicketStubData,
} from "@/components/diary/ticket-stub";
import {
  FORMAT_META,
  getCityLabel,
  getVenueLabel,
  OCCASION_PRESETS,
  SCREENING_FORMAT_ORDER,
  type PrivateVisitDto,
  type ScreeningFormat,
  type VisitEnvelopeDto,
  type VisitMediaKind,
} from "@/components/diary/types";
import { StarRatingPicker } from "@/components/ui";
import { apiRequest, ApiClientError, formatMinorCurrency } from "@/lib/api-client";

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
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

export default function DiaryVisitDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<VisitEnvelopeDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // PNG Shareable Ticket Studio options (sanitized by default!)
  const [pngIncludeSeat, setPngIncludeSeat] = useState(false);
  const [pngIncludePrice, setPngIncludePrice] = useState(false);
  const [pngIncludeStory, setPngIncludeStory] = useState(true);
  const [downloadingPng, setDownloadingPng] = useState(false);

  // In-page Edit Mode
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editManualCinema, setEditManualCinema] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editVisitedAt, setEditVisitedAt] = useState("");
  const [editFormat, setEditFormat] = useState<ScreeningFormat>("TWO_D");
  const [editAuditorium, setEditAuditorium] = useState("");
  const [editSeat, setEditSeat] = useState("");
  const [editPriceMajor, setEditPriceMajor] = useState("");
  const [editCurrency, setEditCurrency] = useState("GEL");
  const [editOccasion, setEditOccasion] = useState("");
  const [editRating, setEditRating] = useState<number | null>(null);
  const [editStory, setEditStory] = useState("");
  const [editPrivateNotes, setEditPrivateNotes] = useState("");
  const [editVisibility, setEditVisibility] = useState("PRIVATE");

  // Multi-photo upload & Lightbox
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadKind, setUploadKind] = useState<VisitMediaKind>("PHOTO");
  const [uploadRedact, setUploadRedact] = useState(true);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Companion invite
  const [inviteUsername, setInviteUsername] = useState("");
  const [inviting, setInviting] = useState(false);

  // Confirm delete
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadVisit = useCallback(async () => {
    try {
      const res = await apiRequest<VisitEnvelopeDto>(`/v1/cinema-visits/${params.id}`);
      setData(res);
      setError(null);
    } catch {
      setError("Cinema visit not found or private.");
    }
  }, [params.id]);

  useEffect(() => {
    void loadVisit();
  }, [loadVisit]);

  const hydrateEditForm = (v: PrivateVisitDto) => {
    setEditManualCinema(v.cinema?.name ?? v.manualCinemaName ?? "");
    setEditCity(v.cinema?.city ?? v.city ?? "");
    setEditVisitedAt(toLocalDateTimeInput(v.visitedAt));
    setEditFormat(v.format);
    setEditAuditorium(v.auditorium ?? "");
    setEditSeat(v.seat ?? "");
    setEditPriceMajor(
      v.ticketPriceMinor !== null ? (v.ticketPriceMinor / 100).toFixed(2) : "",
    );
    setEditCurrency(v.currencyCode ?? "GEL");
    setEditOccasion(v.occasion ?? "");
    setEditRating(v.personalRating);
    setEditStory(v.story ?? "");
    setEditPrivateNotes(v.privateNotes ?? "");
    setEditVisibility(v.visibility);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || data.projection !== "private") return;
    setSavingEdit(true);
    try {
      const priceMinor =
        editPriceMajor.trim() !== "" && Number.isFinite(Number.parseFloat(editPriceMajor))
          ? Math.max(0, Math.round(Number.parseFloat(editPriceMajor) * 100))
          : null;

      await apiRequest(`/v1/cinema-visits/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(data.visit.cinemaId && editManualCinema === data.visit.cinema?.name
            ? {}
            : { cinemaId: null, manualCinemaName: editManualCinema.trim() || null }),
          city: editCity.trim() || null,
          visitedAt: editVisitedAt ? new Date(editVisitedAt).toISOString() : undefined,
          format: editFormat,
          auditorium: editAuditorium.trim() || null,
          seat: editSeat.trim() || null,
          ticketPriceMinor: priceMinor,
          currencyCode: priceMinor !== null ? editCurrency : null,
          occasion: editOccasion.trim() || null,
          personalRating: editRating,
          story: editStory.trim() || null,
          privateNotes: editPrivateNotes.trim() || null,
          visibility: editVisibility,
        }),
      });
      await loadVisit();
      setEditing(false);
      setToast("Updated your cinema visit memory");
    } catch (err) {
      setToast(err instanceof ApiClientError ? err.message : "Could not save changes");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingMedia(true);
    try {
      const dataBase64 = await fileToBase64(file);
      await apiRequest(`/v1/cinema-visits/${params.id}/media`, {
        method: "POST",
        body: JSON.stringify({
          kind: uploadKind,
          mimeType: file.type || "image/jpeg",
          dataBase64,
          redactTicket: uploadKind === "TICKET" ? uploadRedact : false,
          approvedForPublicCover: false,
        }),
      });
      await loadVisit();
      setToast("Added photo to your memory album (EXIF stripped)");
    } catch (err) {
      setToast(err instanceof ApiClientError ? err.message : "Photo upload failed");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleTogglePublicCover = async (mediaId: string, nextVal: boolean) => {
    try {
      await apiRequest(`/v1/cinema-visits/${params.id}/media/${mediaId}`, {
        method: "PATCH",
        body: JSON.stringify({ approvedForPublicCover: nextVal }),
      });
      await loadVisit();
      setToast(nextVal ? "Approved sanitized photo as public cover" : "Revoked public cover");
    } catch (err) {
      setToast(err instanceof ApiClientError ? err.message : "Could not update photo");
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    try {
      await apiRequest(`/v1/cinema-visits/${params.id}/media/${mediaId}`, {
        method: "DELETE",
      });
      await loadVisit();
      setToast("Removed photo from album");
    } catch {
      setToast("Could not delete photo");
    }
  };

  const handleInviteCompanion = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteUsername.trim().replace(/^@/, "");
    if (cleaned.length < 3) return;
    setInviting(true);
    try {
      await apiRequest(`/v1/cinema-visits/${params.id}/invites`, {
        method: "POST",
        body: JSON.stringify({ username: cleaned }),
      });
      setInviteUsername("");
      await loadVisit();
      setToast(`Invited @${cleaned} as a movie companion`);
    } catch (err) {
      setToast(err instanceof ApiClientError ? err.message : `Could not invite @${cleaned}`);
    } finally {
      setInviting(false);
    }
  };

  const handleDeleteVisit = async () => {
    await apiRequest(`/v1/cinema-visits/${params.id}`, { method: "DELETE" });
    router.push("/diary");
  };

  if (error) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Link
          href="/diary"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Diary
        </Link>
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-sm text-rose-200"
        >
          {error}
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="cb-shimmer mx-auto h-72 max-w-4xl rounded-3xl" />;
  }

  const isPrivate = data.projection === "private";
  const privateVisit = isPrivate ? data.visit : null;
  const v = data.visit;

  const stubData: TicketStubData = {
    id: v.id,
    title: v.title?.canonicalTitle ?? "Cinema Visit",
    releaseYear: v.title?.releaseYear ?? null,
    posterUrl: v.title?.posterUrl ?? null,
    venue: getVenueLabel(v),
    city: getCityLabel(v),
    visitedAt: v.visitedAt,
    format: v.format,
    auditorium: privateVisit?.auditorium ?? null,
    seat: privateVisit?.seat ?? null,
    ticketPriceMinor: privateVisit?.ticketPriceMinor ?? null,
    currencyCode: privateVisit?.currencyCode ?? null,
    personalRating: v.personalRating,
    occasion: v.occasion,
    story: v.story,
    visibility: v.visibility,
    photoCount: privateVisit?.media?.length ?? 0,
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/diary"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-amber-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Cinema Diary
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/titles/${v.titleId}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
          >
            Open Film Page
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>

          {isPrivate && privateVisit && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!editing) hydrateEditForm(privateVisit);
                  setEditing((cur) => !cur);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  editing
                    ? "border-amber-400 bg-amber-400 text-slate-950"
                    : "border-white/15 bg-[#141926] text-slate-200 hover:border-amber-400/50"
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                {editing ? "Close Editor" : "Edit Visit"}
              </button>

              {confirmDelete ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleDeleteVisit()}
                    className="font-bold text-rose-200 hover:text-white"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="text-slate-400 hover:text-white"
                    aria-label="Cancel delete"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ============================================================
          HERO COLLECTIBLE TICKET STUB
      ============================================================ */}
      <TicketStub data={stubData} variant="hero" hidePrivateDetails={!isPrivate} />

      {/* ============================================================
          FEATURE 3: DOWNLOADABLE SHAREABLE TICKET STUB PNG STUDIO
      ============================================================ */}
      <section className="rounded-2xl border border-amber-400/25 bg-[#0d111b] p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Collectible Stub Card (PNG)
            </div>
            <h2 className="text-base font-bold text-white">
              Download Shareable Ticket Stub
            </h2>
            <p className="text-xs text-slate-400">
              Private seat &amp; ticket price are hidden by default — toggle what you want printed
              on your PNG card.
            </p>
          </div>

          <button
            type="button"
            disabled={downloadingPng}
            onClick={async () => {
              setDownloadingPng(true);
              try {
                await downloadTicketStubPng(stubData, {
                  includeSeat: isPrivate && pngIncludeSeat,
                  includePrice: isPrivate && pngIncludePrice,
                  includeStory: pngIncludeStory,
                });
                setToast("Downloaded collectible ticket PNG!");
              } finally {
                setDownloadingPng(false);
              }
            }}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {downloadingPng ? "Rendering PNG…" : "Download Ticket PNG"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3.5 text-xs text-slate-300">
          {isPrivate && (
            <>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pngIncludeSeat}
                  onChange={(e) => setPngIncludeSeat(e.target.checked)}
                  className="accent-amber-400"
                />
                Include seat ({privateVisit?.seat || "none"})
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pngIncludePrice}
                  onChange={(e) => setPngIncludePrice(e.target.checked)}
                  className="accent-amber-400"
                />
                Include price (
                {formatMinorCurrency(privateVisit?.ticketPriceMinor, privateVisit?.currencyCode)})
              </label>
            </>
          )}
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={pngIncludeStory}
              onChange={(e) => setPngIncludeStory(e.target.checked)}
              className="accent-amber-400"
            />
            Include memory quote
          </label>
        </div>
      </section>

      {/* ============================================================
          FEATURE 4A: IN-PAGE VISIT EDITOR (PATCH /v1/cinema-visits/:id)
      ============================================================ */}
      {isPrivate && editing && (
        <form
          onSubmit={handleSaveEdit}
          className="space-y-5 rounded-3xl border border-amber-400/35 bg-[#0d111b] p-5 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-white">Edit Cinema Visit</h2>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300">Cinema Venue</label>
              <input
                value={editManualCinema}
                onChange={(e) => setEditManualCinema(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">City</label>
              <input
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Date &amp; Time
              </label>
              <input
                type="datetime-local"
                value={editVisitedAt}
                onChange={(e) => setEditVisitedAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          {/* Format Pills */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-300">Format</span>
            <div className="flex flex-wrap gap-1.5">
              {SCREENING_FORMAT_ORDER.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setEditFormat(fmt)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    editFormat === fmt
                      ? FORMAT_META[fmt].pillClass
                      : "border-white/10 bg-[#080b12] text-slate-400 hover:text-white"
                  }`}
                >
                  {FORMAT_META[fmt].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <SeatMapPicker value={editSeat} onChange={setEditSeat} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300">Auditorium</label>
              <input
                value={editAuditorium}
                onChange={(e) => setEditAuditorium(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">Seat</label>
              <input
                value={editSeat}
                onChange={(e) => setEditSeat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">Ticket Price</label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editPriceMajor}
                  onChange={(e) => setEditPriceMajor(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
                />
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value)}
                  className="rounded-xl border border-white/15 bg-[#141926] px-2 text-xs font-bold text-white"
                >
                  <option value="GEL">GEL</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-xs font-semibold text-slate-300">Personal Rating</span>
              <div className="mt-1">
                <StarRatingPicker value={editRating} onChange={setEditRating} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">Visibility</label>
              <select
                value={editVisibility}
                onChange={(e) => setEditVisibility(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs font-semibold text-white"
              >
                <option value="PRIVATE">Private (Only me)</option>
                <option value="FRIENDS">Friends (Sanitized card)</option>
                <option value="UNLISTED">Unlisted (Sanitized card)</option>
                <option value="PUBLIC">Public (Sanitized card)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Occasion</label>
            <div className="flex flex-wrap gap-1.5">
              {OCCASION_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setEditOccasion(editOccasion === p ? "" : p)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    editOccasion === p
                      ? "border-amber-400 bg-amber-400 text-slate-950"
                      : "border-white/10 bg-[#080b12] text-slate-300"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <input
              value={editOccasion}
              onChange={(e) => setEditOccasion(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-300">Memory Story</label>
              <textarea
                rows={3}
                value={editStory}
                onChange={(e) => setEditStory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] p-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">Private Notes</label>
              <textarea
                rows={3}
                value={editPrivateNotes}
                onChange={(e) => setEditPrivateNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] p-3 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
            >
              {savingEdit ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* ============================================================
          STORY & PRIVATE METADATA VAULT
      ============================================================ */}
      {(v.story || privateVisit?.privateNotes) && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {v.story && (
            <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Screening Memory
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">{v.story}</p>
            </div>
          )}

          {isPrivate && privateVisit?.privateNotes && (
            <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-5">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Private Notes (Only You)
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {privateVisit.privateNotes}
              </p>
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          FEATURE 4B: MULTI-PHOTO MEMORY ALBUM + INLINE UPLOAD
      ============================================================ */}
      {isPrivate && privateVisit && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0d111b] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-2 text-base font-bold text-white">
                <Camera className="h-4 w-4 text-amber-300" aria-hidden="true" />
                Memory Photo Album ({privateVisit.media.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Stored in private vault with EXIF removed automatically.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="New photo type"
                value={uploadKind}
                onChange={(e) => setUploadKind(e.target.value as VisitMediaKind)}
                className="rounded-lg border border-white/15 bg-[#141926] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                <option value="PHOTO">Cinema Photo</option>
                <option value="TICKET">Ticket Stub</option>
                <option value="SNACK">Popcorn / Snack</option>
                <option value="SELFIE">Selfie</option>
              </select>

              {uploadKind === "TICKET" && (
                <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={uploadRedact}
                    onChange={(e) => setUploadRedact(e.target.checked)}
                    className="accent-amber-400"
                  />
                  Redact QR
                </label>
              )}

              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadPhoto}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
              >
                {uploadingMedia ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Add Photo
              </button>
            </div>
          </div>

          {privateVisit.media.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#080b12] py-8 text-center text-xs text-slate-400">
              No photos attached yet — upload a ticket stub, cinema marquee, or snack photo above.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {privateVisit.media.map((m) => {
                const imgUrl = m.sanitizedUrl || m.thumbnailUrl || m.originalUrl;
                return (
                  <div
                    key={m.id}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-[#080b12]"
                  >
                    {imgUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(imgUrl)}
                        className="block w-full overflow-hidden focus:outline-none"
                      >
                        <img
                          src={imgUrl}
                          alt={`${m.kind} memory`}
                          loading="lazy"
                          decoding="async"
                          className="h-48 w-full object-cover transition duration-300 hover:scale-105"
                        />
                      </button>
                    )}
                    <div className="space-y-2 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            {m.kind}
                          </span>
                          {m.exifStripped && (
                            <span className="inline-flex items-center gap-0.5 rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              EXIF Clean
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMedia(m.id)}
                          aria-label="Delete photo"
                          className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void handleTogglePublicCover(m.id, !m.approvedForPublicCover)
                        }
                        className={`flex w-full items-center justify-center gap-1 rounded-lg border py-1 text-[11px] font-semibold transition ${
                          m.approvedForPublicCover
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/10 bg-[#141926] text-slate-400 hover:text-white"
                        }`}
                      >
                        {m.approvedForPublicCover && <Check className="h-3 w-3" aria-hidden="true" />}
                        {m.approvedForPublicCover ? "Approved Public Cover" : "Approve for Public Cover"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {!isPrivate && data.visit.approvedCoverUrl && (
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b]">
          <img
            src={data.visit.approvedCoverUrl}
            alt="Approved cinema visit cover"
            loading="lazy"
            decoding="async"
            className="max-h-96 w-full object-cover"
          />
        </section>
      )}

      {/* ============================================================
          FEATURE 4C: MOVIE COMPANIONS & INVITES
      ============================================================ */}
      {isPrivate && privateVisit && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0d111b] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-2 text-base font-bold text-white">
                <Users className="h-4 w-4 text-teal-300" aria-hidden="true" />
                Movie Companions
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Tag friends who went to this screening with you — they&apos;ll get a consent invite
                to link the memory.
              </p>
            </div>
          </div>

          <form onSubmit={handleInviteCompanion} className="flex flex-wrap gap-2">
            <input
              value={inviteUsername}
              onChange={(e) => setInviteUsername(e.target.value)}
              placeholder="Invite by @username…"
              className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={inviting || inviteUsername.trim().length < 3}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-teal-300 disabled:opacity-50"
            >
              {inviting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Invite Companion
            </button>
          </form>

          {((privateVisit.companions?.length ?? 0) > 0 ||
            (privateVisit.invites?.length ?? 0) > 0) && (
            <div className="flex flex-wrap gap-2">
              {(privateVisit.companions ?? []).map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/15 px-3 py-1 text-xs font-semibold text-teal-200"
                >
                  {c.displayName}
                  <span className="text-[10px] opacity-75">({c.consentStatus})</span>
                </span>
              ))}
              {(privateVisit.invites ?? []).map((inv) => (
                <span
                  key={inv.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#141926] px-3 py-1 text-xs font-medium text-slate-200"
                >
                  @{inv.inviteeUsername || inv.inviteeDisplayName || "Friend"}
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-amber-200">
                    {inv.status}
                  </span>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Lightbox Modal */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo lightbox"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close lightbox"
            className="absolute right-4 top-4 rounded-xl border border-white/15 bg-[#141926] p-2 text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={lightboxUrl}
            alt="Cinema memory full view"
            decoding="async"
            className="max-h-[85vh] max-w-full rounded-2xl border border-white/15 object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#121622] px-4 py-2.5 text-xs font-semibold text-amber-100 shadow-2xl"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
