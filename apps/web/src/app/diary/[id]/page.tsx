"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Calendar, Lock, MapPin, ShieldCheck, Star, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui";
import { apiRequest, formatMinorCurrency, formatShortDate } from "@/lib/api-client";

interface VisitEnvelopeDto {
  projection: "private" | "public";
  visit: {
    id: string;
    titleId: string;
    title: { canonicalTitle: string; releaseYear: number | null } | null;
    visitedAt: string;
    format: string;
    occasion: string | null;
    personalRating: number | null;
    story: string | null;
    visibility: string;
    // Private-only fields
    manualCinemaName?: string | null;
    cinema?: { name: string; city: string } | null;
    city?: string | null;
    auditorium?: string | null;
    seat?: string | null;
    ticketPriceMinor?: number | null;
    currencyCode?: string | null;
    privateNotes?: string | null;
    media?: Array<{
      id: string;
      kind: string;
      exifStripped: boolean;
      redactionStatus: string;
      approvedForPublicCover: boolean;
      sanitizedUrl: string | null;
    }>;
    // Public-only fields
    cinemaName?: string | null;
    approvedCoverUrl?: string | null;
  };
}

export default function DiaryVisitDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<VisitEnvelopeDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiRequest<VisitEnvelopeDto>(`/v1/cinema-visits/${params.id}`)
      .then((res) => setData(res))
      .catch(() => setError("Cinema visit not found or private."));
  }, [params.id]);

  const handleDelete = async () => {
    await apiRequest(`/v1/cinema-visits/${params.id}`, { method: "DELETE" });
    router.push("/diary");
  };

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-rose-200">
        {error}
      </div>
    );
  }
  if (!data) {
    return <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />;
  }

  const { projection, visit } = data;
  const venueLabel =
    projection === "private"
      ? (visit.cinema?.name ?? visit.manualCinemaName)
      : visit.cinemaName;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-[#111521] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="gold">{visit.format.replace("_", " ")}</Badge>
              <Badge variant={projection === "private" ? "slate" : "emerald"}>
                {projection === "private" ? "Private Owner View" : "Sanitized Public Card"}
              </Badge>
              {visit.personalRating !== null && (
                <Badge variant="emerald">
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                  {visit.personalRating}/5
                </Badge>
              )}
            </div>
            <h1 className="mt-3 text-3xl font-bold text-white">
              <Link href={`/titles/${visit.titleId}`} className="hover:text-amber-300">
                {visit.title?.canonicalTitle ?? "Cinema Visit"}
              </Link>
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {formatShortDate(visit.visitedAt)}
              </span>
              {venueLabel && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {venueLabel}
                </span>
              )}
            </div>
          </div>

          {projection === "private" && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Visit
            </button>
          )}
        </div>

        {visit.story && <p className="mt-5 text-sm leading-relaxed text-slate-200">{visit.story}</p>}

        {projection === "private" && (
          <div className="mt-6 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Private Screening Metadata (Visible Only To You)
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-slate-400">Auditorium</dt>
                <dd className="mt-0.5 text-slate-100">{visit.auditorium ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Seat</dt>
                <dd className="mt-0.5 text-slate-100">{visit.seat ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Ticket Price</dt>
                <dd className="mt-0.5 text-slate-100">
                  {formatMinorCurrency(visit.ticketPriceMinor, visit.currencyCode)}
                </dd>
              </div>
            </dl>
            {visit.privateNotes && (
              <div className="border-t border-slate-800 pt-2 text-xs text-slate-300">
                <span className="font-medium text-slate-400">Private notes: </span>
                {visit.privateNotes}
              </div>
            )}
          </div>
        )}

        {projection === "private" && visit.media && visit.media.length > 0 && (
          <div className="mt-6 space-y-3">
            <h2 className="text-sm font-semibold text-white">Memory Album</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {visit.media.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                  {m.sanitizedUrl && (
                    <img
                      src={m.sanitizedUrl}
                      alt={`${m.kind} memory`}
                      className="h-48 w-full object-cover"
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 p-3">
                    <Badge variant="gold">{m.kind}</Badge>
                    {m.exifStripped && (
                      <Badge variant="emerald">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        EXIF Stripped
                      </Badge>
                    )}
                    {m.kind === "TICKET" && <Badge variant="slate">{m.redactionStatus}</Badge>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {projection === "public" && visit.approvedCoverUrl && (
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-800">
            <img
              src={visit.approvedCoverUrl}
              alt="Approved cinema visit cover"
              className="max-h-80 w-full object-cover"
            />
          </div>
        )}
      </div>
    </div>
  );
}
