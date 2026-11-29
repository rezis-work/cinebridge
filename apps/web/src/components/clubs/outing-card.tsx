"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  Crown,
  Film,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Ticket,
  Users,
  Vote,
  X,
} from "lucide-react";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";
import {
  downloadOutingIcs,
  formatOutingCountdown,
  WATCH_MODE_META,
  type OutingDto,
  type OutingPollDto,
} from "./types";

interface OutingCardProps {
  outing: OutingDto;
  currentUserId: string | null;
  countryCode?: string;
  onRefresh: () => Promise<void>;
}

function getWinningOption(poll?: OutingPollDto): string | null {
  if (!poll || poll.options.length === 0) return null;
  const sorted = [...poll.options].sort((a, b) => b.votes - a.votes);
  return sorted[0]?.label ?? null;
}

function defaultConfirmDatetime(): string {
  const d = new Date(Date.now() + 2 * 86_400_000);
  d.setHours(20, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function OutingCard({
  outing,
  currentUserId,
  countryCode = "GE",
  onRefresh,
}: OutingCardProps) {
  const isHost = Boolean(currentUserId && outing.hostUserId === currentUserId);
  const isConfirmed = outing.status === "CONFIRMED";
  const watchMeta = WATCH_MODE_META[outing.legalWatchMode];
  const poster = optimizePosterUrl(outing.title?.posterUrl, "w342");
  const countdown = formatOutingCountdown(outing.confirmedDate);

  const myMember = useMemo(
    () => outing.members.find((m) => m.userId === currentUserId),
    [outing.members, currentUserId],
  );
  const goingMembers = outing.members.filter((m) => m.rsvpStatus === "GOING");
  const maybeMembers = outing.members.filter((m) => m.rsvpStatus === "MAYBE");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Add Poll inline drawer
  const [showAddPoll, setShowAddPoll] = useState(false);
  const [pollKind, setPollKind] = useState<OutingPollDto["kind"]>("TITLE");
  const [pollQuestion, setPollQuestion] = useState("Which movie should we watch?");
  const [pollOptionsText, setPollOptionsText] = useState("");
  const [aiPollBusy, setAiPollBusy] = useState(false);

  // Confirm Outing inline drawer
  const winningVenue =
    getWinningOption(outing.polls.find((p) => p.kind === "VENUE")) ??
    outing.venueShortlist[0] ??
    "Cavea Galleria";
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmVenue, setConfirmVenue] = useState(winningVenue);
  const [confirmDate, setConfirmDate] = useState(defaultConfirmDatetime());

  const handleVote = async (pollId: string, optionIndex: number) => {
    setBusyAction(`vote-${pollId}`);
    setLocalError(null);
    try {
      await apiRequest(`/v1/outings/${outing.id}/polls/${pollId}/vote`, {
        method: "POST",
        body: JSON.stringify({ optionIndex }),
      });
      await onRefresh();
    } catch (err) {
      setLocalError(err instanceof ApiClientError ? err.message : "Vote failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRsvp = async (rsvpStatus: "GOING" | "MAYBE" | "DECLINED") => {
    setBusyAction(`rsvp-${rsvpStatus}`);
    setLocalError(null);
    try {
      await apiRequest(`/v1/outings/${outing.id}/rsvp`, {
        method: "POST",
        body: JSON.stringify({ rsvpStatus }),
      });
      await onRefresh();
    } catch (err) {
      setLocalError(err instanceof ApiClientError ? err.message : "RSVP failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAiFillTitlePoll = async () => {
    setAiPollBusy(true);
    setLocalError(null);
    try {
      const res = await apiRequest<{
        recommendations: Array<{ canonicalTitle: string; releaseYear: number | null }>;
      }>("/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message: `Suggest 3 great group movie night options for "${outing.name}"${
            outing.clubName ? ` hosted by film club ${outing.clubName}` : ""
          }.`,
          intentHint: "GROUP_RECOMMENDATION",
          countryCode,
          excludeWatched: false,
        }),
      });
      const opts = (res.recommendations ?? [])
        .slice(0, 4)
        .map((r) => `${r.canonicalTitle}${r.releaseYear ? ` (${r.releaseYear})` : ""}`);
      if (opts.length >= 2) {
        setPollKind("TITLE");
        setPollQuestion("Which movie should we watch?");
        setPollOptionsText(opts.join("\n"));
      }
    } catch (err) {
      setLocalError(
        err instanceof ApiClientError
          ? err.message
          : "Enable AI Companion in /companion to use AI picks.",
      );
    } finally {
      setAiPollBusy(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = pollOptionsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (options.length < 2) {
      setLocalError("Enter at least 2 poll options (one per line).");
      return;
    }
    setBusyAction("create-poll");
    setLocalError(null);
    try {
      await apiRequest(`/v1/outings/${outing.id}/polls`, {
        method: "POST",
        body: JSON.stringify({
          question: pollQuestion.trim(),
          kind: pollKind,
          options: options.slice(0, 8),
        }),
      });
      setPollOptionsText("");
      setShowAddPoll(false);
      await onRefresh();
    } catch (err) {
      setLocalError(err instanceof ApiClientError ? err.message : "Could not add poll");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmOuting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmVenue.trim() || !confirmDate) return;
    setBusyAction("confirm");
    setLocalError(null);
    try {
      await apiRequest(`/v1/outings/${outing.id}/confirm`, {
        method: "POST",
        body: JSON.stringify({
          confirmedVenue: confirmVenue.trim(),
          confirmedDate: new Date(confirmDate).toISOString(),
        }),
      });
      setShowConfirm(false);
      await onRefresh();
    } catch (err) {
      setLocalError(err instanceof ApiClientError ? err.message : "Could not confirm movie night");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <article
      className={`cb-card relative overflow-hidden rounded-3xl border p-5 transition ${
        isConfirmed
          ? "border-amber-400/45 bg-[#101218]"
          : "border-white/10 bg-[#0d111b]"
      }`}
    >
      {isConfirmed && (
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_80%_at_100%_0%,rgba(245,184,65,0.16),transparent_60%)]"
          aria-hidden="true"
        />
      )}

      <div className="relative space-y-4">
        {/* Top Header Row: Optional Poster + Title + Status Badges */}
        <div className="flex flex-col gap-4 sm:flex-row">
          {outing.title && (
            <Link
              href={`/titles/${outing.title.id}`}
              className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#141926] sm:w-24"
            >
              {poster ? (
                <img
                  src={poster}
                  alt={outing.title.canonicalTitle}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-600">
                  <Film className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
            </Link>
          )}

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                  isConfirmed
                    ? "border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
                    : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                }`}
              >
                {isConfirmed ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Confirmed Screening Pass
                  </>
                ) : (
                  "Planning & Voting"
                )}
              </span>

              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${watchMeta.badgeClass}`}
              >
                {watchMeta.label}
              </span>

              {outing.clubId && outing.clubName && (
                <Link
                  href={`/clubs/${outing.clubId}`}
                  className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                >
                  Club: {outing.clubName}
                </Link>
              )}

              {countdown && isConfirmed && (
                <span className="rounded-full border border-amber-400/40 bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                  {countdown}
                </span>
              )}
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-white">{outing.name}</h3>
              {outing.title && (
                <Link
                  href={`/titles/${outing.title.id}`}
                  className="text-xs font-bold text-amber-300 hover:underline"
                >
                  Featuring: {outing.title.canonicalTitle}
                  {outing.title.releaseYear ? ` (${outing.title.releaseYear})` : ""}
                </Link>
              )}
              {outing.description && (
                <p className="mt-1 text-xs text-slate-400">{outing.description}</p>
              )}
            </div>

            {/* Confirmed Screening Pass Strip */}
            {isConfirmed && (
              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-amber-400/30 bg-[#080b12] p-3 text-xs sm:grid-cols-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Confirmed Venue</p>
                    <p className="font-extrabold text-white">{outing.confirmedVenue ?? "TBD"}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 shrink-0 text-teal-300" aria-hidden="true" />
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Showtime</p>
                    <p className="font-extrabold text-white">
                      {outing.confirmedDate
                        ? new Date(outing.confirmedDate).toLocaleString(undefined, {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "TBD"}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {localError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {localError}
          </div>
        )}

        {/* Feature 3: Live Interactive Voting Board */}
        {outing.polls.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {outing.polls.map((poll) => {
              const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);
              const maxVotes = Math.max(0, ...poll.options.map((o) => o.votes));
              return (
                <div
                  key={poll.id}
                  className="space-y-2.5 rounded-2xl border border-white/10 bg-[#080b12] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                      <Vote className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      {poll.question}
                    </div>
                    <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-400">
                      {poll.kind} · {totalVotes}v
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {poll.options.map((opt) => {
                      const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                      const isVoted = poll.viewerVoteIndex === opt.index;
                      const isLeading = maxVotes > 0 && opt.votes === maxVotes;
                      return (
                        <button
                          key={opt.index}
                          type="button"
                          disabled={busyAction === `vote-${poll.id}`}
                          onClick={() => void handleVote(poll.id, opt.index)}
                          className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition ${
                            isVoted
                              ? "border-amber-400 bg-amber-500/10 text-amber-100"
                              : "border-white/10 bg-[#111623] text-slate-200 hover:border-amber-400/45"
                          }`}
                        >
                          <div
                            className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-300 ${
                              isVoted ? "bg-amber-400/20" : "bg-white/5"
                            }`}
                            style={{ width: `${pct}%` }}
                            aria-hidden="true"
                          />
                          <div className="relative flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold">
                              {isVoted && (
                                <Check className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                              )}
                              {opt.label}
                              {isLeading && (
                                <Crown
                                  className="h-3 w-3 text-amber-400"
                                  aria-label="Leading option"
                                />
                              )}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-300">
                              {opt.votes} ({pct}%)
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Host Controls: Add Poll + Confirm & Lock In */}
        {isHost && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => {
                setShowAddPoll((v) => !v);
                setShowConfirm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Custom Poll
            </button>

            {!isConfirmed && (
              <button
                type="button"
                onClick={() => {
                  setConfirmVenue(winningVenue);
                  setShowConfirm((v) => !v);
                  setShowAddPoll(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
              >
                <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm &amp; Lock In
              </button>
            )}
          </div>
        )}

        {/* Inline Add Poll Form */}
        {showAddPoll && isHost && (
          <form
            onSubmit={(e) => void handleCreatePoll(e)}
            className="space-y-3 rounded-2xl border border-amber-400/30 bg-[#080b12] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(["TITLE", "VENUE", "DATE"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setPollKind(k);
                      setPollQuestion(
                        k === "TITLE"
                          ? "Which movie should we watch?"
                          : k === "VENUE"
                            ? "Which cinema venue?"
                            : "Which night works best?",
                      );
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      pollKind === k
                        ? "bg-amber-400 text-slate-950"
                        : "border border-white/10 text-slate-300"
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={aiPollBusy}
                onClick={() => void handleAiFillTitlePoll()}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                {aiPollBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                AI Pick 3 Movies
              </button>
            </div>

            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Poll question..."
              className="w-full rounded-xl border border-white/10 bg-[#0d111b] px-3 py-2 text-xs text-white"
              required
            />

            <textarea
              rows={3}
              value={pollOptionsText}
              onChange={(e) => setPollOptionsText(e.target.value)}
              placeholder={"One option per line, e.g.\nDune: Part Two (2024)\nArrival (2016)\nInterstellar (2014)"}
              className="w-full rounded-xl border border-white/10 bg-[#0d111b] px-3 py-2 text-xs text-white placeholder:text-slate-500"
              required
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddPoll(false)}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === "create-poll"}
                className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950"
              >
                Publish Poll
              </button>
            </div>
          </form>
        )}

        {/* Inline Confirm & Lock In Form */}
        {showConfirm && isHost && (
          <form
            onSubmit={(e) => void handleConfirmOuting(e)}
            className="space-y-3 rounded-2xl border border-emerald-400/35 bg-[#080b12] p-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold text-emerald-300">
                Lock In Final Showtime &amp; Venue
              </p>
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-400">
                  Final Venue
                </label>
                <input
                  type="text"
                  value={confirmVenue}
                  onChange={(e) => setConfirmVenue(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#0d111b] px-3 py-2 text-xs text-white"
                  required
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-400">
                  Final Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={confirmDate}
                  onChange={(e) => setConfirmDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#0d111b] px-3 py-2 text-xs text-white"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={busyAction === "confirm"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm Screening Pass
              </button>
            </div>
          </form>
        )}

        {/* Bottom Row: RSVP Pills + Attendees + Calendar & Diary Sync */}
        <div className="flex flex-col gap-3 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["GOING", `Going (${goingMembers.length})`, "border-emerald-400 bg-emerald-500/20 text-emerald-200"],
                ["MAYBE", `Maybe (${maybeMembers.length})`, "border-amber-400 bg-amber-500/20 text-amber-200"],
                ["DECLINED", "Can't Go", "border-rose-400/50 bg-rose-500/15 text-rose-200"],
              ] as const
            ).map(([status, label, activeStyle]) => {
              const active = myMember?.rsvpStatus === status;
              return (
                <button
                  key={status}
                  type="button"
                  disabled={!currentUserId || busyAction === `rsvp-${status}`}
                  onClick={() => void handleRsvp(status)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? activeStyle
                      : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25"
                  }`}
                >
                  {label}
                </button>
              );
            })}

            {goingMembers.length > 0 && (
              <span className="ml-1 inline-flex flex-wrap items-center gap-1 text-[11px] text-slate-400">
                <Users className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                {goingMembers.slice(0, 3).map((m, idx) => (
                  <React.Fragment key={m.userId}>
                    {idx > 0 && ", "}
                    {m.username ? (
                      <Link
                        href={`/u/${encodeURIComponent(m.username)}`}
                        className="hover:text-amber-300 hover:underline"
                      >
                        {m.displayName || `@${m.username}`}
                      </Link>
                    ) : (
                      <span>{m.displayName || "Member"}</span>
                    )}
                  </React.Fragment>
                ))}
                {goingMembers.length > 3 ? ` +${goingMembers.length - 3}` : ""}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConfirmed && (
              <button
                type="button"
                onClick={() => downloadOutingIcs(outing)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                Add to Calendar (.ics)
              </button>
            )}

            <Link
              href={outing.titleId ? `/diary/new?titleId=${outing.titleId}` : "/diary/new"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              Log in Cinema Diary
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
