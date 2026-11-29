"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  Eye,
  EyeOff,
  Film,
  Globe,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Send,
  ShieldAlert,
  Tv,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { CreateOutingModal } from "@/components/clubs/create-outing-modal";
import { OutingCard } from "@/components/clubs/outing-card";
import { TitleQuickPicker } from "@/components/clubs/title-quick-picker";
import {
  getClubAccentGradient,
  type ClubDiscussionDto,
  type ClubDto,
  type CommunityTitlePreviewDto,
  type OutingDto,
} from "@/components/clubs/types";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";
import {
  formatSecondsToTimestamp,
  formatWatchAlongBody,
  isMarkerLockedByScrubber,
  parseWatchAlongBody,
} from "@/lib/watch-along";

export default function ClubDetailPage() {
  const params = useParams<{ id: string }>();
  const clubId = params?.id;
  const { account, country } = useAuth();

  const [club, setClub] = useState<ClubDto | null>(null);
  const [discussions, setDiscussions] = useState<ClubDiscussionDto[]>([]);
  const [outings, setOutings] = useState<OutingDto[]>([]);
  const [activeTab, setActiveTab] = useState<"discussions" | "nights">("discussions");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Discussion composer state
  const [topic, setTopic] = useState("");
  const [body, setBody] = useState("");
  const [selectedTitle, setSelectedTitle] = useState<CommunityTitlePreviewDto | null>(null);
  const [scheduledFor, setScheduledFor] = useState("");
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [tagTimestamp, setTagTimestamp] = useState("");
  const [tagEpisode, setTagEpisode] = useState("");
  const [watchAlongScrubOn, setWatchAlongScrubOn] = useState(false);
  const [scrubberSeconds, setScrubberSeconds] = useState(0);
  const [scrubberEpisode, setScrubberEpisode] = useState("S01E01");
  const [posting, setPosting] = useState(false);

  // Revealed spoiler discussion IDs
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());

  // Host Night modal
  const [showHostModal, setShowHostModal] = useState(false);

  const load = useCallback(async () => {
    if (!clubId) return;
    setError(null);
    try {
      const [clubData, discRes] = await Promise.all([
        apiRequest<ClubDto>(`/v1/clubs/${clubId}`),
        apiRequest<{ items: ClubDiscussionDto[] }>(`/v1/clubs/${clubId}/discussions`),
      ]);
      setClub(clubData);
      setDiscussions(discRes.items ?? []);

      if (account) {
        const outRes = await apiRequest<{ items: OutingDto[] }>("/v1/outings");
        setOutings((outRes.items ?? []).filter((o) => o.clubId === clubId));
      } else {
        setOutings([]);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load film club lounge");
    } finally {
      setLoading(false);
    }
  }, [clubId, account]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleJoin = async () => {
    if (!clubId) return;
    setError(null);
    try {
      await apiRequest(`/v1/clubs/${clubId}/join`, { method: "POST" });
      setNotice("Welcome to the club! You can now post watch-along threads and host movie nights.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not join club");
    }
  };

  const handleLeave = async () => {
    if (!clubId) return;
    setError(null);
    try {
      await apiRequest(`/v1/clubs/${clubId}/leave`, { method: "DELETE" });
      setNotice("You left this film club.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not leave club");
    }
  };

  const handlePostDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clubId || !topic.trim() || !body.trim() || posting) return;
    setPosting(true);
    setError(null);
    setNotice(null);
    try {
      const encodedBody = formatWatchAlongBody(body.trim(), {
        episodeCode: tagEpisode,
        timestamp: tagTimestamp,
      });
      await apiRequest(`/v1/clubs/${clubId}/discussions`, {
        method: "POST",
        body: JSON.stringify({
          titleId: selectedTitle?.id ?? null,
          topic: topic.trim(),
          body: encodedBody,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
          containsSpoilers,
        }),
      });
      setTopic("");
      setBody("");
      setSelectedTitle(null);
      setScheduledFor("");
      setContainsSpoilers(false);
      setTagTimestamp("");
      setTagEpisode("");
      setNotice("Discussion thread posted to the club lounge!");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not post discussion");
    } finally {
      setPosting(false);
    }
  };

  const toggleRevealSpoiler = (id: string) => {
    setRevealedSpoilers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clubsArray = useMemo(() => (club ? [club] : []), [club]);

  if (loading) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center py-20 text-xs text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
        Opening Film Club Lounge...
      </div>
    );
  }

  if (!club) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#0d111b] p-8 text-center">
        <p className="text-base font-extrabold text-white">Film Club not found</p>
        {error && <p className="mt-1 text-xs text-rose-300">{error}</p>}
        <Link
          href="/clubs"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Clubs &amp; Nights
        </Link>
      </div>
    );
  }

  const accent = getClubAccentGradient(club.focusGenres, club.name);

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      <Link
        href="/clubs"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 transition hover:text-amber-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Clubs &amp; Movie Nights
      </Link>

      {/* Club Hero Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b]">
        <div className={`h-3 w-full bg-gradient-to-r ${accent}`} aria-hidden="true" />
        <div className="p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                  {club.visibility === "PRIVATE" ? (
                    <Lock className="h-3 w-3 text-violet-300" aria-hidden="true" />
                  ) : (
                    <Globe className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  )}
                  {club.visibility} CLUB
                </span>
                {club.viewerRole && (
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                    Your Role: {club.viewerRole}
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {club.name}
              </h1>

              {club.description && (
                <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                  {club.description}
                </p>
              )}

              {club.focusGenres.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {club.focusGenres.map((g) => (
                    <span
                      key={g}
                      className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-200"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Club Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {club.viewerRole ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowHostModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    Host a Club Night
                  </button>
                  {club.viewerRole !== "OWNER" && (
                    <button
                      type="button"
                      onClick={() => void handleLeave()}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:border-rose-400/45 hover:text-rose-200"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Leave
                    </button>
                  )}
                </>
              ) : account ? (
                <button
                  type="button"
                  onClick={() => void handleJoin()}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Join Film Club
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950"
                >
                  Sign in to Join
                </Link>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-white/10 pt-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <strong className="text-white">{club.memberCount}</strong> member
              {club.memberCount === 1 ? "" : "s"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-teal-300" aria-hidden="true" />
              <strong className="text-white">{discussions.length}</strong> discussions
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-violet-300" aria-hidden="true" />
              <strong className="text-white">{outings.length}</strong> club movie nights
            </span>
          </div>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* Lounge Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("discussions")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
            activeTab === "discussions"
              ? "bg-amber-400 text-slate-950"
              : "border border-white/10 bg-[#0d111b] text-slate-300 hover:text-white"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          Discussions &amp; Watch-Alongs ({discussions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("nights")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
            activeTab === "nights"
              ? "bg-amber-400 text-slate-950"
              : "border border-white/10 bg-[#0d111b] text-slate-300 hover:text-white"
          }`}
        >
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          Club Movie Nights ({outings.length})
        </button>
      </div>

      {/* ================================================================
          TAB 1: SPOILER-SAFE SCHEDULED DISCUSSIONS
         ================================================================ */}
      {activeTab === "discussions" && (
        <div className="space-y-5">
          {/* Composer (Members Only) */}
          {club.viewerRole ? (
            <form
              onSubmit={(e) => void handlePostDiscussion(e)}
              className="space-y-3 rounded-3xl border border-white/10 bg-[#0d111b] p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-white">
                  Start a Watch-Along or Film Discussion
                </h2>
                <span className="text-[11px] text-slate-400">
                  Attach a movie poster or schedule a discussion time
                </span>
              </div>

              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Discussion topic (e.g. Ending breakdown: Arrival vs. Interstellar)"
                className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                required
                minLength={3}
                maxLength={160}
              />

              <textarea
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share your prompt, questions for the club, or reading notes..."
                className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                required
                minLength={3}
                maxLength={4000}
              />

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Attach Film (Optional)
                  </p>
                  <TitleQuickPicker
                    selected={selectedTitle}
                    onSelect={setSelectedTitle}
                    placeholder="Search film to feature..."
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Schedule Watch-Along Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduledFor}
                    onChange={(e) => setScheduledFor(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-teal-300">
                    Watch-Along Timestamp (Optional)
                  </label>
                  <input
                    type="text"
                    value={tagTimestamp}
                    onChange={(e) => setTagTimestamp(e.target.value)}
                    placeholder="e.g. 00:48:12 (locks until scrubbed past)"
                    className="w-full rounded-xl border border-teal-400/25 bg-[#080b12] px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-violet-300">
                    Episode Tag (Optional)
                  </label>
                  <input
                    type="text"
                    value={tagEpisode}
                    onChange={(e) => setTagEpisode(e.target.value.toUpperCase())}
                    placeholder="e.g. S02E04"
                    className="w-full rounded-xl border border-violet-400/25 bg-[#080b12] px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-amber-200">
                  <input
                    type="checkbox"
                    checked={containsSpoilers}
                    onChange={(e) => setContainsSpoilers(e.target.checked)}
                  />
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  Hide body behind Spoiler Shield
                </label>

                <button
                  type="submit"
                  disabled={posting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                >
                  {posting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Post Discussion
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl border border-amber-400/25 bg-[#0d111b] p-4 text-xs text-slate-300">
              Join <strong>{club.name}</strong> above to start discussions and schedule watch-alongs.
            </div>
          )}

          {/* Watch-Along Scrubber Bar */}
          {discussions.length > 0 && (() => {
            const hasTagged = discussions.some((d) => {
              const m = parseWatchAlongBody(d.body);
              return m.timestampSeconds !== null || Boolean(m.episodeCode);
            });
            const hasEp = discussions.some((d) => Boolean(parseWatchAlongBody(d.body).episodeCode));
            const scrubberVisible = watchAlongScrubOn || hasTagged;
            return (
              <div className="rounded-3xl border border-teal-400/25 bg-[#0d111b] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setWatchAlongScrubOn((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-200"
                  >
                    <Clock className="h-4 w-4 text-teal-300" aria-hidden="true" />
                    Watch-Along Spoiler Scrubber {scrubberVisible ? "(Active)" : "(Click to Enable)"}
                  </button>
                  {scrubberVisible && (
                    <span className="font-mono text-xs font-bold text-teal-300">
                      {hasEp ? `${scrubberEpisode} · ` : ""}
                      {formatSecondsToTimestamp(scrubberSeconds)}
                    </span>
                  )}
                </div>
                {scrubberVisible && (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {hasEp && (
                        <input
                          type="text"
                          value={scrubberEpisode}
                          onChange={(e) => setScrubberEpisode(e.target.value.toUpperCase())}
                          placeholder="S01E01"
                          className="w-24 rounded-lg border border-violet-400/35 bg-[#080b12] px-2.5 py-1 font-mono text-xs font-bold text-violet-200"
                        />
                      )}
                      <span className="text-[11px] text-slate-400">
                        Drag to your playback position — timestamped reactions ahead of you stay blurred.
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10800}
                      step={30}
                      value={scrubberSeconds}
                      onChange={(e) => setScrubberSeconds(Number(e.target.value))}
                      aria-label="Club watch-along playback scrubber"
                      className="w-full accent-teal-400"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* Discussion Feed */}
          {discussions.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
              <MessageSquare className="mx-auto h-9 w-9 text-amber-300/70" aria-hidden="true" />
              <p className="mt-2 text-sm font-extrabold text-white">No club discussions yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Kick things off by posting a film topic or scheduling your first watch-along!
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {discussions.map((d) => {
                const poster = optimizePosterUrl(d.title?.posterUrl, "w185");
                const marker = parseWatchAlongBody(d.body);
                const lockedByTime =
                  !revealedSpoilers.has(d.id) &&
                  isMarkerLockedByScrubber(
                    marker,
                    scrubberSeconds,
                    marker.episodeCode ? scrubberEpisode : null,
                  );
                const isRevealed =
                  (!d.containsSpoilers && !lockedByTime) || revealedSpoilers.has(d.id);
                return (
                  <article
                    key={d.id}
                    className="cb-card flex flex-col gap-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:flex-row"
                  >
                    {d.title && (
                      <Link
                        href={`/titles/${d.title.id}`}
                        className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]"
                      >
                        {poster ? (
                          <img
                            src={poster}
                            alt={d.title.canonicalTitle}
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
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-bold text-white">
                          {d.author?.displayName ?? "Club Member"}
                        </span>
                        {d.author?.username && (
                          <span className="text-slate-500">@{d.author.username}</span>
                        )}
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-500">
                          {new Date(d.createdAt).toLocaleDateString()}
                        </span>

                        {marker.episodeCode && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-violet-200">
                            <Tv className="h-3 w-3" aria-hidden="true" />
                            {marker.episodeCode}
                          </span>
                        )}

                        {marker.timestampLabel && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {marker.timestampLabel}
                          </span>
                        )}

                        {d.scheduledFor && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold text-teal-200">
                            <CalendarClock className="h-3 w-3" aria-hidden="true" />
                            Watch-Along:{" "}
                            {new Date(d.scheduledFor).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        )}

                        {d.containsSpoilers && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            Spoilers
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-extrabold text-white">{d.topic}</h3>

                      {d.title && (
                        <Link
                          href={`/titles/${d.title.id}`}
                          className="inline-block text-xs font-bold text-amber-300 hover:underline"
                        >
                          Film: {d.title.canonicalTitle}
                          {d.title.releaseYear ? ` (${d.title.releaseYear})` : ""}
                        </Link>
                      )}

                      {isRevealed ? (
                        <div className="space-y-2">
                          <p className="whitespace-pre-line text-xs leading-relaxed text-slate-300">
                            {marker.cleanBody}
                          </p>
                          {(d.containsSpoilers ||
                            marker.timestampSeconds !== null ||
                            Boolean(marker.episodeCode)) && (
                            <button
                              type="button"
                              onClick={() => toggleRevealSpoiler(d.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-amber-200"
                            >
                              <EyeOff className="h-3 w-3" aria-hidden="true" />
                              Hide spoilers
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-teal-400/30 bg-[#080b12] p-3.5">
                          <span className="inline-flex items-center gap-1.5 text-xs text-teal-100">
                            <Lock className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                            {lockedByTime
                              ? `Locked until ${[marker.episodeCode, marker.timestampLabel].filter(Boolean).join(" · ")} — scrub past or click to reveal.`
                              : "This thread contains plot spoilers. Click to reveal."}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleRevealSpoiler(d.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Reveal Discussion
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          TAB 2: CLUB MOVIE NIGHTS
         ================================================================ */}
      {activeTab === "nights" && (
        <div className="space-y-4">
          {outings.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
              <CalendarClock className="mx-auto h-9 w-9 text-amber-300/70" aria-hidden="true" />
              <p className="mt-2 text-sm font-extrabold text-white">
                No movie nights scheduled for {club.name} yet
              </p>
              {club.viewerRole && (
                <button
                  type="button"
                  onClick={() => setShowHostModal(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  Host First Club Movie Night
                </button>
              )}
            </div>
          ) : (
            outings.map((outing) => (
              <OutingCard
                key={outing.id}
                outing={outing}
                currentUserId={account?.user.id ?? null}
                countryCode={country}
                onRefresh={load}
              />
            ))
          )}
        </div>
      )}

      <CreateOutingModal
        open={showHostModal}
        clubs={clubsArray}
        defaultClubId={club.id}
        countryCode={country}
        onClose={() => setShowHostModal(false)}
        onCreated={() => {
          setNotice(`Movie night hosted for ${club.name}!`);
          setActiveTab("nights");
          void load();
        }}
      />
    </div>
  );
}
