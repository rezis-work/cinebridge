"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Globe,
  Lock,
  LogOut,
  MessageSquare,
  UserPlus,
  Users,
} from "lucide-react";
import { getClubAccentGradient, type ClubDto } from "./types";

interface ClubCardProps {
  club: ClubDto;
  signedIn: boolean;
  onJoin: (clubId: string) => Promise<void>;
  onLeave: (clubId: string) => Promise<void>;
}

export function ClubCard({ club, signedIn, onJoin, onLeave }: ClubCardProps) {
  const accent = getClubAccentGradient(club.focusGenres, club.name);

  return (
    <article className="cb-card relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-[#0d111b] transition hover:border-amber-400/45">
      {/* Accent Header Stripe */}
      <div className={`h-2 w-full bg-gradient-to-r ${accent}`} aria-hidden="true" />

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/clubs/${club.id}`}
              className="text-base font-extrabold text-white transition hover:text-amber-300"
            >
              {club.name}
            </Link>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                club.visibility === "PRIVATE"
                  ? "border-violet-400/35 bg-violet-500/15 text-violet-200"
                  : "border-white/10 bg-white/5 text-slate-300"
              }`}
            >
              {club.visibility === "PRIVATE" ? (
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
              ) : (
                <Globe className="h-2.5 w-2.5" aria-hidden="true" />
              )}
              {club.visibility}
            </span>
          </div>

          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
            {club.description || "A community film club for curated screenings and discussions."}
          </p>

          {club.focusGenres.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {club.focusGenres.slice(0, 4).map((genre) => (
                <span
                  key={genre}
                  className="rounded-md border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                >
                  {genre}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Stats + Actions */}
        <div className="mt-4 space-y-3 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <strong className="text-white">{club.memberCount}</strong> member
              {club.memberCount === 1 ? "" : "s"}
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
              <strong className="text-white">{club.discussionCount ?? 0}</strong> threads
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <strong className="text-white">{club.outingCount ?? 0}</strong> nights
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/clubs/${club.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-white transition hover:border-amber-400/50 hover:text-amber-200"
            >
              Open Lounge
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>

            {club.viewerRole === "OWNER" ? (
              <span className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                Owner
              </span>
            ) : club.viewerRole ? (
              <button
                type="button"
                onClick={() => void onLeave(club.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#141926] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-rose-400/45 hover:text-rose-200"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                Leave
              </button>
            ) : (
              signedIn && (
                <button
                  type="button"
                  onClick={() => void onJoin(club.id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Join
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
