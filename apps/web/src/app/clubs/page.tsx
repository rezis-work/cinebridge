"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, CalendarClock, Plus, Users, Vote } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { t } from "@/lib/i18n";

interface ClubDto {
  id: string;
  name: string;
  description: string | null;
  visibility: string;
  focusGenres: string[];
  memberCount: number;
  viewerRole: string | null;
}

interface OutingDto {
  id: string;
  name: string;
  status: string;
  legalWatchMode: string;
  confirmedVenue: string | null;
  confirmedDate: string | null;
  venueShortlist: string[];
  polls: Array<{
    id: string;
    question: string;
    options: Array<{ index: number; label: string; votes: number }>;
    viewerVoteIndex: number | null;
  }>;
  members: Array<{ userId: string; rsvpStatus: string }>;
}

interface MilestonesDto {
  currentMonthlyStreak: number;
  earnedCount: number;
  badges: Array<{
    code: string;
    nameEn: string;
    nameKa: string;
    descriptionEn: string;
    descriptionKa: string;
    earned: boolean;
    progress: number;
    target: number;
  }>;
}

export default function ClubsPage() {
  const { account, locale } = useAuth();
  const [clubs, setClubs] = useState<ClubDto[]>([]);
  const [outings, setOutings] = useState<OutingDto[]>([]);
  const [milestones, setMilestones] = useState<MilestonesDto | null>(null);
  const [clubName, setClubName] = useState("");
  const [outingName, setOutingName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const clubRes = await apiRequest<{ items: ClubDto[] }>("/v1/clubs");
      setClubs(clubRes.items);

      if (account) {
        const [outRes, mileRes] = await Promise.all([
          apiRequest<{ items: OutingDto[] }>("/v1/outings"),
          apiRequest<MilestonesDto>("/v1/me/milestones"),
        ]);
        setOutings(outRes.items);
        setMilestones(mileRes);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load clubs & outings");
    }
  }, [account]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clubName.trim()) return;
    setError(null);
    try {
      await apiRequest("/v1/clubs", {
        method: "POST",
        body: JSON.stringify({
          name: clubName.trim(),
          visibility: "PUBLIC",
          focusGenres: ["Cinema"],
        }),
      });
      setClubName("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create club");
    }
  };

  const handleJoinClub = async (clubId: string) => {
    try {
      await apiRequest(`/v1/clubs/${clubId}/join`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not join club");
    }
  };

  const handleCreateOuting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outingName.trim()) return;
    setError(null);
    try {
      const created = await apiRequest<OutingDto>("/v1/outings", {
        method: "POST",
        body: JSON.stringify({
          name: outingName.trim(),
          venueShortlist: ["Cavea Galleria", "Amirani Cinema"],
          proposedDates: ["Friday 20:00", "Saturday 19:30"],
          legalWatchMode: "IN_THEATER",
        }),
      });
      await apiRequest(`/v1/outings/${created.id}/polls`, {
        method: "POST",
        body: JSON.stringify({
          question: locale === "ka" ? "რომელი კინოთეატრი?" : "Which cinema venue?",
          kind: "VENUE",
          options: ["Cavea Galleria", "Amirani Cinema"],
        }),
      });
      setOutingName("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create outing");
    }
  };

  const handleVote = async (outingId: string, pollId: string, optionIndex: number) => {
    try {
      await apiRequest(`/v1/outings/${outingId}/polls/${pollId}/vote`, {
        method: "POST",
        body: JSON.stringify({ optionIndex }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Vote failed");
    }
  };

  const handleRsvp = async (outingId: string, rsvpStatus: "GOING" | "MAYBE") => {
    try {
      await apiRequest(`/v1/outings/${outingId}/rsvp`, {
        method: "POST",
        body: JSON.stringify({ rsvpStatus }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "RSVP failed");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <Users className="h-6 w-6 text-amber-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-white">{t(locale, "clubs.title")}</h1>
        </div>
        <p className="mt-1 text-sm text-slate-400">{t(locale, "clubs.subtitle")}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-base font-semibold text-white">Film Clubs ({clubs.length})</h2>
          {account && (
            <form onSubmit={(e) => void handleCreateClub(e)} className="flex gap-2">
              <input
                type="text"
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder={locale === "ka" ? "კლუბის სახელი..." : "New film club name..."}
                className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                required
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, "clubs.createClub")}
              </button>
            </form>
          )}

          <ul className="space-y-2 text-xs">
            {clubs.map((club) => (
              <li
                key={club.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
              >
                <div>
                  <p className="font-semibold text-white">{club.name}</p>
                  <p className="mt-0.5 text-slate-400">
                    {club.memberCount} member(s) • {club.visibility}
                  </p>
                </div>
                {club.viewerRole ? (
                  <Badge variant="emerald">{t(locale, "clubs.joined")}</Badge>
                ) : (
                  account && (
                    <button
                      type="button"
                      onClick={() => void handleJoinClub(club.id)}
                      className="rounded-lg border border-amber-400/50 px-2.5 py-1 font-medium text-amber-300"
                    >
                      {t(locale, "clubs.join")}
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">
              Movie Night Outings ({outings.length})
            </h2>
          </div>

          {account && (
            <form onSubmit={(e) => void handleCreateOuting(e)} className="flex gap-2">
              <input
                type="text"
                value={outingName}
                onChange={(e) => setOutingName(e.target.value)}
                placeholder={locale === "ka" ? "კინოსაღამოს სახელი..." : "Friday IMAX Night..."}
                className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                required
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                {t(locale, "clubs.planOuting")}
              </button>
            </form>
          )}

          <div className="space-y-3 text-xs">
            {outings.map((outing) => (
              <div
                key={outing.id}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">{outing.name}</span>
                  <div className="flex gap-1.5">
                    <Badge variant="gold">{outing.status}</Badge>
                    <Badge variant="slate">{outing.legalWatchMode}</Badge>
                  </div>
                </div>

                {outing.polls.map((poll) => (
                  <div key={poll.id} className="space-y-1.5 rounded-lg border border-slate-800 p-2">
                    <div className="flex items-center gap-1 font-medium text-slate-200">
                      <Vote className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      {poll.question}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {poll.options.map((opt) => (
                        <button
                          key={opt.index}
                          type="button"
                          onClick={() => void handleVote(outing.id, poll.id, opt.index)}
                          className={`rounded-md border px-2 py-1 text-xs ${
                            poll.viewerVoteIndex === opt.index
                              ? "border-amber-400 bg-amber-500/20 text-amber-200"
                              : "border-slate-700 text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          {opt.label} ({opt.votes})
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                {account && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleRsvp(outing.id, "GOING")}
                      className="rounded-md bg-emerald-500/20 px-2.5 py-1 text-emerald-300"
                    >
                      {t(locale, "clubs.rsvpGoing")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRsvp(outing.id, "MAYBE")}
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-slate-300"
                    >
                      {t(locale, "clubs.rsvpMaybe")}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {milestones && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                {t(locale, "clubs.milestones")} ({milestones.earnedCount} / {milestones.badges.length})
              </h2>
            </div>
            <Badge variant="slate">Active months: {milestones.currentMonthlyStreak}</Badge>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {milestones.badges.map((b) => (
              <div
                key={b.code}
                className={`rounded-xl border p-3 text-xs ${
                  b.earned
                    ? "border-amber-400/50 bg-amber-950/20"
                    : "border-slate-800 bg-slate-950"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    {locale === "ka" ? b.nameKa : b.nameEn}
                  </span>
                  <Badge variant={b.earned ? "emerald" : "slate"}>
                    {b.progress}/{b.target}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-400">
                  {locale === "ka" ? b.descriptionKa : b.descriptionEn}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
