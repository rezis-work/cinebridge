"use client";

import React, { useState } from "react";
import {
  CalendarClock,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Ticket,
  Tv,
  Users,
  X,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { TitleQuickPicker } from "./title-quick-picker";
import type { ClubDto, CommunityTitlePreviewDto, OutingDto } from "./types";

interface CreateOutingModalProps {
  open: boolean;
  clubs: ClubDto[];
  defaultClubId?: string | null;
  countryCode?: string;
  onClose: () => void;
  onCreated: () => void;
}

const DEFAULT_VENUES = ["Cavea Galleria", "Amirani Cinema", "Cavea East Point", "Home Theater"];
const DEFAULT_DATES = ["Friday 20:00", "Saturday 19:30", "Sunday 18:00"];

export function CreateOutingModal({
  open,
  clubs,
  defaultClubId = null,
  countryCode = "GE",
  onClose,
  onCreated,
}: CreateOutingModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [watchMode, setWatchMode] = useState<OutingDto["legalWatchMode"]>("IN_THEATER");
  const [clubId, setClubId] = useState<string>(defaultClubId ?? "");
  const [selectedTitle, setSelectedTitle] = useState<CommunityTitlePreviewDto | null>(null);

  const [venues, setVenues] = useState<string[]>(["Cavea Galleria", "Amirani Cinema"]);
  const [venueInput, setVenueInput] = useState("");
  const [dates, setDates] = useState<string[]>(["Friday 20:00", "Saturday 19:30"]);
  const [dateInput, setDateInput] = useState("");

  // Optional starter movie vote options (can be populated by AI!)
  const [moviePollOptions, setMoviePollOptions] = useState<string[]>([]);
  const [aiMood, setAiMood] = useState("smart crowd-pleasing thriller or sci-fi");
  const [aiBusy, setAiBusy] = useState(false);

  const [autoVenuePoll, setAutoVenuePoll] = useState(true);
  const [autoDatePoll, setAutoDatePoll] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const memberClubs = clubs.filter((c) => Boolean(c.viewerRole));

  const addVenue = (v: string) => {
    const trimmed = v.trim();
    if (!trimmed || venues.includes(trimmed) || venues.length >= 6) return;
    setVenues((prev) => [...prev, trimmed]);
    setVenueInput("");
  };

  const addDate = (d: string) => {
    const trimmed = d.trim();
    if (trimmed.length < 4 || dates.includes(trimmed) || dates.length >= 6) return;
    setDates((prev) => [...prev, trimmed]);
    setDateInput("");
  };

  const handleAiSuggestMovies = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        recommendations: Array<{ canonicalTitle: string; releaseYear: number | null }>;
      }>("/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message: `Suggest 3 awesome group movie night picks for: ${aiMood || "a fun crowd-pleasing night"}.`,
          intentHint: "GROUP_RECOMMENDATION",
          countryCode,
          excludeWatched: false,
        }),
      });
      const titles = (res.recommendations ?? [])
        .slice(0, 4)
        .map((r) => `${r.canonicalTitle}${r.releaseYear ? ` (${r.releaseYear})` : ""}`);
      if (titles.length >= 2) {
        setMoviePollOptions(titles);
      } else {
        setError("AI returned fewer than 2 options — try another vibe!");
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Enable AI Companion in /companion to use AI Group Picker.",
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiRequest<OutingDto>("/v1/outings", {
        method: "POST",
        body: JSON.stringify({
          clubId: clubId || null,
          titleId: selectedTitle?.id ?? null,
          name: name.trim(),
          description: description.trim() || null,
          venueShortlist: venues,
          proposedDates: dates,
          legalWatchMode: watchMode,
        }),
      });

      const pollCalls: Promise<unknown>[] = [];
      if (moviePollOptions.length >= 2) {
        pollCalls.push(
          apiRequest(`/v1/outings/${created.id}/polls`, {
            method: "POST",
            body: JSON.stringify({
              question: "Which movie should we watch?",
              kind: "TITLE",
              options: moviePollOptions,
            }),
          }),
        );
      }
      if (autoVenuePoll && venues.length >= 2) {
        pollCalls.push(
          apiRequest(`/v1/outings/${created.id}/polls`, {
            method: "POST",
            body: JSON.stringify({
              question: watchMode === "IN_THEATER" ? "Which cinema venue?" : "Where are we watching?",
              kind: "VENUE",
              options: venues,
            }),
          }),
        );
      }
      if (autoDatePoll && dates.length >= 2) {
        pollCalls.push(
          apiRequest(`/v1/outings/${created.id}/polls`, {
            method: "POST",
            body: JSON.stringify({
              question: "Which showtime works best?",
              kind: "DATE",
              options: dates,
            }),
          }),
        );
      }

      if (pollCalls.length > 0) {
        await Promise.all(pollCalls);
      }

      setName("");
      setDescription("");
      setSelectedTitle(null);
      setMoviePollOptions([]);
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not plan movie night");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Plan a Movie Night"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/15 bg-[#0d111b] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-white">Plan a Movie Night</h2>
              <p className="text-[11px] text-slate-400">
                Set the vibe, pick a film or let the group vote with live polls.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-5">
          {/* Watch Mode Cards */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Watch Mode
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  ["IN_THEATER", "In-Theater Outing", "Big screen + popcorn", Ticket],
                  ["LICENSED_STREAMING", "Streaming Night", "Living room / projector", Tv],
                  ["WATCH_PARTY_SYNC_ONLY", "Sync Watch Party", "Remote press-play sync", Users],
                ] as const
              ).map(([mode, title, sub, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setWatchMode(mode)}
                  className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                    watchMode === mode
                      ? "border-amber-400 bg-amber-500/15 text-amber-100"
                      : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25"
                  }`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-extrabold">{title}</p>
                    <p className="text-[10px] opacity-75">{sub}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Name & Club */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Movie Night Title
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Friday IMAX Sci-Fi Double Feature"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                required
                minLength={2}
              />
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Link to Film Club (Optional)
              </label>
              <select
                value={clubId}
                onChange={(e) => setClubId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
              >
                <option value="">Personal Outing (No Club)</option>
                {memberClubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Featured Film OR AI Group Picker */}
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#080b12] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Featured Film (Optional)
              </p>
              <span className="text-[10px] text-slate-400">
                Pick a movie now or generate an AI Vote Poll below
              </span>
            </div>
            <TitleQuickPicker
              selected={selectedTitle}
              onSelect={setSelectedTitle}
              placeholder="Search catalog to lock a featured film..."
            />

            {/* AI Crowd-Pleaser Generator */}
            <div className="mt-3 border-t border-white/10 pt-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={aiMood}
                  onChange={(e) => setAiMood(e.target.value)}
                  placeholder="Vibe for AI group vote (e.g. 90s thriller under 2h)..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#0d111b] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void handleAiSuggestMovies()}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 py-1.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {aiBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  AI Suggest 3 Crowd-Pleasers
                </button>
              </div>

              {moviePollOptions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-teal-300">
                    Movie Poll Ready:
                  </span>
                  {moviePollOptions.map((opt) => (
                    <span
                      key={opt}
                      className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-bold text-teal-100"
                    >
                      {opt}
                      <button
                        type="button"
                        aria-label={`Remove ${opt}`}
                        onClick={() =>
                          setMoviePollOptions((prev) => prev.filter((item) => item !== opt))
                        }
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Venues & Proposed Dates */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Venues */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  <MapPin className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  Venues ({venues.length}/6)
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={autoVenuePoll}
                    onChange={(e) => setAutoVenuePoll(e.target.checked)}
                  />
                  Auto-Poll
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {venues.map((v) => (
                  <span
                    key={v}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#141926] px-2 py-0.5 text-[11px] text-white"
                  >
                    {v}
                    <button
                      type="button"
                      onClick={() => setVenues((prev) => prev.filter((x) => x !== v))}
                    >
                      <X className="h-3 w-3 text-slate-400 hover:text-white" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={venueInput}
                  onChange={(e) => setVenueInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addVenue(venueInput);
                    }
                  }}
                  placeholder="Add cinema or spot..."
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0d111b] px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => addVenue(venueInput)}
                  className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-amber-300 hover:bg-white/5"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {DEFAULT_VENUES.filter((v) => !venues.includes(v)).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => addVenue(v)}
                    className="rounded-md border border-white/5 bg-white/5 px-2 py-0.5 text-[10px] text-slate-400 hover:text-white"
                  >
                    + {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Proposed Dates */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  <CalendarClock className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                  Times ({dates.length}/6)
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={autoDatePoll}
                    onChange={(e) => setAutoDatePoll(e.target.checked)}
                  />
                  Auto-Poll
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {dates.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#141926] px-2 py-0.5 text-[11px] text-white"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() => setDates((prev) => prev.filter((x) => x !== d))}
                    >
                      <X className="h-3 w-3 text-slate-400 hover:text-white" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addDate(dateInput);
                    }
                  }}
                  placeholder="e.g. Saturday 21:00"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0d111b] px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => addDate(dateInput)}
                  className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-teal-300 hover:bg-white/5"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {DEFAULT_DATES.filter((d) => !dates.includes(d)).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => addDate(d)}
                    className="rounded-md border border-white/5 bg-white/5 px-2 py-0.5 text-[10px] text-slate-400 hover:text-white"
                  >
                    + {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Notes for the Group (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Grabbing coffee 30m before trailers start!"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || name.trim().length < 2}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Launch Movie Night
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
