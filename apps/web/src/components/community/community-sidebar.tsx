"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  BarChart2,
  Film,
  Flame,
  FolderHeart,
  Sparkles,
  Ticket,
  Users,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import { TasteTwinsSpotlight } from "@/components/search/taste-twins-spotlight";
import type { ClubLiteDto, FeedPostDto, PublicShelfLiteDto } from "./types";

interface CommunitySidebarProps {
  posts: FeedPostDto[];
  clubs: ClubLiteDto[];
  publicShelves: PublicShelfLiteDto[];
  activeTitleId: string | null;
  onFilterByTitle: (title: { id: string; canonicalTitle: string } | null) => void;
  onQuickStartPoll: () => void;
}

export function CommunitySidebar({
  posts,
  clubs,
  publicShelves,
  activeTitleId,
  onFilterByTitle,
  onQuickStartPoll,
}: CommunitySidebarProps) {
  const hotFilms = useMemo(() => {
    const map = new Map<
      string,
      { id: string; canonicalTitle: string; releaseYear: number | null; posterUrl: string | null; count: number }
    >();
    for (const p of posts) {
      if (!p.title) continue;
      const prev = map.get(p.title.id);
      if (prev) prev.count += 1;
      else {
        map.set(p.title.id, {
          id: p.title.id,
          canonicalTitle: p.title.canonicalTitle,
          releaseYear: p.title.releaseYear,
          posterUrl: p.title.posterUrl ?? null,
          count: 1,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  }, [posts]);

  const totalLikes = useMemo(
    () => posts.reduce((acc, p) => acc + (p.likesCount ?? 0), 0),
    [posts],
  );
  const totalComments = useMemo(
    () => posts.reduce((acc, p) => acc + (p.commentsCount ?? 0), 0),
    [posts],
  );

  return (
    <aside className="space-y-4">
      {/* 1. Community Pulse & Quick Shortcuts */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-400/20 bg-[#0d111b] p-4">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.14),transparent_60%)]"
          aria-hidden="true"
        />
        <div className="relative space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Cinema Lounge Pulse
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-white/10 bg-[#080b12] p-2">
              <div className="text-base font-extrabold text-white">{posts.length}</div>
              <div className="text-[10px] text-slate-400">Posts</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#080b12] p-2">
              <div className="text-base font-extrabold text-rose-300">{totalLikes}</div>
              <div className="text-[10px] text-slate-400">Likes</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#080b12] p-2">
              <div className="text-base font-extrabold text-amber-300">{totalComments}</div>
              <div className="text-[10px] text-slate-400">Replies</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={onQuickStartPoll}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-violet-400/35 bg-violet-500/15 py-2 text-[11px] font-bold text-violet-200 transition hover:bg-violet-500/25"
            >
              <BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
              Start a Poll
            </button>
            <Link
              href="/diary/new"
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/15 py-2 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              Log Visit
            </Link>
          </div>
        </div>
      </div>

      {/* 1.5. Your Taste Twins Discovery Widget */}
      <TasteTwinsSpotlight variant="sidebar" limit={3} />

      {/* 2. Hot Films Being Discussed */}
      {hotFilms.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Flame className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Hot in Discussion
              </h2>
            </div>
            {activeTitleId && (
              <button
                type="button"
                onClick={() => onFilterByTitle(null)}
                className="text-[11px] font-semibold text-amber-300 hover:underline"
              >
                Show all
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {hotFilms.map((film) => {
              const active = activeTitleId === film.id;
              const poster = optimizePosterUrl(film.posterUrl, "w185");
              return (
                <button
                  key={film.id}
                  type="button"
                  onClick={() =>
                    onFilterByTitle(
                      active ? null : { id: film.id, canonicalTitle: film.canonicalTitle },
                    )
                  }
                  className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                    active
                      ? "border-amber-400 bg-amber-500/15"
                      : "border-white/5 bg-[#080b12] hover:border-white/20"
                  }`}
                >
                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded-md bg-[#141926]">
                    {poster ? (
                      <img
                        src={poster}
                        alt={film.canonicalTitle}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{film.canonicalTitle}</p>
                    <p className="text-[10px] text-slate-400">
                      {film.releaseYear ?? "—"} · {film.count}{" "}
                      {film.count === 1 ? "post" : "posts"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Active Film Clubs */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-teal-300" aria-hidden="true" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Film Clubs
            </h2>
          </div>
          <Link href="/clubs" className="text-[11px] font-semibold text-teal-300 hover:underline">
            Explore →
          </Link>
        </div>

        {clubs.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            Join or start a film club for movie-night polls &amp; RSVPs.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {clubs.slice(0, 4).map((club) => (
              <Link
                key={club.id}
                href="/clubs"
                className="block rounded-xl border border-white/5 bg-[#080b12] p-2.5 transition hover:border-teal-400/40"
              >
                <p className="truncate text-xs font-bold text-white">{club.name}</p>
                {club.description && (
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                    {club.description}
                  </p>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* 4. Featured Public Shelves */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111b] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <FolderHeart className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Public Shelves
            </h2>
          </div>
          <Link
            href="/collections"
            className="text-[11px] font-semibold text-amber-300 hover:underline"
          >
            Browse →
          </Link>
        </div>

        {publicShelves.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            Share your curated shelves publicly to get featured here.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {publicShelves.slice(0, 4).map((shelf) => (
              <Link
                key={shelf.id}
                href={`/collections/${shelf.id}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#080b12] p-2.5 transition hover:border-amber-400/40"
              >
                <span className="truncate text-xs font-bold text-white">{shelf.name}</span>
                <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  {shelf.itemCount ?? 0}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
