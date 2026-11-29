"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  Flame,
  Plus,
  Search,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ClubCard } from "@/components/clubs/club-card";
import { CreateClubModal } from "@/components/clubs/create-club-modal";
import { CreateOutingModal } from "@/components/clubs/create-outing-modal";
import { OutingCard } from "@/components/clubs/outing-card";
import { TrophyCase } from "@/components/clubs/trophy-case";
import type { ClubDto, MilestonesDto, OutingDto } from "@/components/clubs/types";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { t } from "@/lib/i18n";

type HubTab = "all" | "nights" | "clubs" | "trophies";

export default function ClubsPage() {
  const { account, locale, country } = useAuth();
  const [tab, setTab] = useState<HubTab>("all");
  const [clubs, setClubs] = useState<ClubDto[]>([]);
  const [outings, setOutings] = useState<OutingDto[]>([]);
  const [milestones, setMilestones] = useState<MilestonesDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [clubSearch, setClubSearch] = useState("");
  const [clubGenre, setClubGenre] = useState("ALL");
  const [myClubsOnly, setMyClubsOnly] = useState(false);
  const [outingFilter, setOutingFilter] = useState<"ALL" | "PLANNING" | "CONFIRMED">("ALL");

  // Modals
  const [showCreateClub, setShowCreateClub] = useState(false);
  const [showCreateOuting, setShowCreateOuting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const clubRes = await apiRequest<{ items: ClubDto[] }>("/v1/clubs");
      setClubs(clubRes.items ?? []);

      if (account) {
        const [outRes, mileRes] = await Promise.all([
          apiRequest<{ items: OutingDto[] }>("/v1/outings"),
          apiRequest<MilestonesDto>("/v1/me/milestones"),
        ]);
        setOutings(outRes.items ?? []);
        setMilestones(mileRes);
      } else {
        setOutings([]);
        setMilestones(null);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load clubs & nights");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleJoinClub = async (clubId: string) => {
    setError(null);
    try {
      await apiRequest(`/v1/clubs/${clubId}/join`, { method: "POST" });
      setNotice("Joined film club! Open the lounge to join discussions & movie nights.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not join club");
    }
  };

  const handleLeaveClub = async (clubId: string) => {
    setError(null);
    try {
      await apiRequest(`/v1/clubs/${clubId}/leave`, { method: "DELETE" });
      setNotice("Left film club.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not leave club");
    }
  };

  const allClubGenres = useMemo(() => {
    const set = new Set<string>();
    for (const c of clubs) {
      for (const g of c.focusGenres) set.add(g);
    }
    return ["ALL", ...Array.from(set).sort()];
  }, [clubs]);

  const filteredClubs = useMemo(() => {
    const q = clubSearch.trim().toLowerCase();
    return clubs.filter((c) => {
      if (myClubsOnly && !c.viewerRole) return false;
      if (clubGenre !== "ALL" && !c.focusGenres.includes(clubGenre)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false) ||
        c.focusGenres.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [clubs, clubSearch, clubGenre, myClubsOnly]);

  const filteredOutings = useMemo(() => {
    if (outingFilter === "ALL") return outings;
    return outings.filter((o) => o.status === outingFilter);
  }, [outings, outingFilter]);

  const confirmedCount = outings.filter((o) => o.status === "CONFIRMED").length;
  const myClubCount = clubs.filter((c) => Boolean(c.viewerRole)).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Hero Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.16),transparent_60%),radial-gradient(ellipse_55%_90%_at_0%_100%,rgba(45,212,191,0.08),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Social Cinema Studio
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {t(locale, "clubs.title")}
            </h1>
            <p className="max-w-xl text-xs text-slate-400 sm:text-sm">
              {t(locale, "clubs.subtitle")} Plan cinema outings, vote on movies &amp; venues, lock
              in Group Screening Passes, and host spoiler-safe club watch-alongs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {account ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowCreateOuting(true)}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                >
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  Plan Movie Night
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateClub(true)}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] px-4 py-2.5 text-xs font-extrabold text-white transition hover:border-amber-400/50 hover:text-amber-200"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Start Film Club
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950"
              >
                Sign in to Host &amp; Join
              </Link>
            )}
          </div>
        </div>

        {/* Quick Stats Strip */}
        <div className="relative mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
              <Users className="h-3 w-3 text-amber-300" aria-hidden="true" />
              Film Clubs
            </p>
            <p className="mt-1 text-xl font-extrabold text-white">
              {clubs.length}{" "}
              {myClubCount > 0 && (
                <span className="text-xs font-semibold text-teal-300">({myClubCount} joined)</span>
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
              <CalendarClock className="h-3 w-3 text-teal-300" aria-hidden="true" />
              Movie Nights
            </p>
            <p className="mt-1 text-xl font-extrabold text-white">{outings.length}</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
              <CheckCircle2 className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              Confirmed Passes
            </p>
            <p className="mt-1 text-xl font-extrabold text-white">{confirmedCount}</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
              <Flame className="h-3 w-3 text-orange-400" aria-hidden="true" />
              Streak &amp; Badges
            </p>
            <p className="mt-1 text-xl font-extrabold text-white">
              {milestones ? `${milestones.earnedCount}/${milestones.badges.length}` : "—"}
            </p>
          </div>
        </div>
      </header>

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs font-medium text-emerald-200">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <nav aria-label="Clubs hub views" className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["all", "Everything", Sparkles],
            ["nights", `Movie Nights (${outings.length})`, CalendarClock],
            ["clubs", `Film Clubs (${clubs.length})`, Users],
            ["trophies", "Trophy Case", Trophy],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
              tab === id
                ? "bg-amber-400 text-slate-950"
                : "border border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/40 hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      {/* ================================================================
          SECTION 1: MOVIE NIGHT OUTINGS & GROUP SCREENING PASSES
         ================================================================ */}
      {(tab === "all" || tab === "nights") && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-white">
                Movie Night Outings &amp; Live Polls
              </h2>
              <p className="text-xs text-slate-400">
                Vote on movies, cinemas &amp; showtimes — then lock in your Gold Screening Pass.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(["ALL", "PLANNING", "CONFIRMED"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setOutingFilter(status)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    outingFilter === status
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/10 bg-[#0d111b] text-slate-300 hover:text-white"
                  }`}
                >
                  {status === "ALL" ? "All Nights" : status === "PLANNING" ? "Voting" : "Confirmed"}
                </button>
              ))}
            </div>
          </div>

          {!account ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
              <CalendarClock className="mx-auto h-8 w-8 text-amber-300/70" aria-hidden="true" />
              <p className="mt-2 text-sm font-bold text-white">
                Sign in to plan Movie Nights &amp; vote with friends
              </p>
              <Link
                href="/login"
                className="mt-3 inline-block rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
              >
                Sign in
              </Link>
            </div>
          ) : loading ? (
            <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-8 text-center text-xs text-slate-400">
              Loading movie nights...
            </div>
          ) : filteredOutings.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
              <CalendarClock className="mx-auto h-9 w-9 text-amber-300/70" aria-hidden="true" />
              <p className="mt-2 text-sm font-extrabold text-white">No movie nights here yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Launch an IMAX outing, streaming night, or AI-curated group vote in 30 seconds.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateOuting(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Plan Your First Movie Night
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOutings.map((outing) => (
                <OutingCard
                  key={outing.id}
                  outing={outing}
                  currentUserId={account.user.id}
                  countryCode={country}
                  onRefresh={load}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ================================================================
          SECTION 2: FILM CLUBS DIRECTORY
         ================================================================ */}
      {(tab === "all" || tab === "clubs") && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-white">Film Clubs Directory</h2>
              <p className="text-xs text-slate-400">
                Join curated societies for spoiler-safe watch-alongs and club-hosted screenings.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  value={clubSearch}
                  onChange={(e) => setClubSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && clubSearch) {
                      e.preventDefault();
                      setClubSearch("");
                    }
                  }}
                  placeholder="Search clubs..."
                  className="rounded-xl border border-white/15 bg-[#0d111b] py-1.5 pl-8 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60"
                />
                {clubSearch && (
                  <button
                    type="button"
                    aria-label="Clear clubs search"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setClubSearch("")}
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>

              {account && (
                <button
                  type="button"
                  onClick={() => setMyClubsOnly((v) => !v)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    myClubsOnly
                      ? "border-amber-400 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-[#0d111b] text-slate-300"
                  }`}
                >
                  My Clubs ({myClubCount})
                </button>
              )}
            </div>
          </div>

          {allClubGenres.length > 2 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
              {allClubGenres.map((genre) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => setClubGenre(genre)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    clubGenre === genre
                      ? "border-amber-400 bg-amber-400 text-slate-950"
                      : "border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/40"
                  }`}
                >
                  {genre === "ALL" ? "All Genres" : genre}
                </button>
              ))}
            </div>
          )}

          {filteredClubs.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-8 text-center">
              <Users className="mx-auto h-9 w-9 text-amber-300/70" aria-hidden="true" />
              <p className="mt-2 text-sm font-extrabold text-white">No matching film clubs</p>
              <p className="mt-1 text-xs text-slate-400">
                Try clearing filters or launch your own society!
              </p>
              {account && (
                <button
                  type="button"
                  onClick={() => setShowCreateClub(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Start a Film Club
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredClubs.map((club) => (
                <ClubCard
                  key={club.id}
                  club={club}
                  signedIn={Boolean(account)}
                  onJoin={handleJoinClub}
                  onLeave={handleLeaveClub}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ================================================================
          SECTION 3: BILINGUAL CINEPHILE TROPHY CASE
         ================================================================ */}
      {(tab === "all" || tab === "trophies") && milestones && (
        <TrophyCase milestones={milestones} locale={locale} />
      )}

      {/* Modals */}
      <CreateClubModal
        open={showCreateClub}
        onClose={() => setShowCreateClub(false)}
        onCreated={(created) => {
          setNotice(`Film club "${created.name}" created!`);
          void load();
        }}
      />

      <CreateOutingModal
        open={showCreateOuting}
        clubs={clubs}
        countryCode={country}
        onClose={() => setShowCreateOuting(false)}
        onCreated={() => {
          setNotice("Movie night launched! Share with your club to start voting.");
          void load();
        }}
      />
    </div>
  );
}
