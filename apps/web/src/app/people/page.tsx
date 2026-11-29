"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Clapperboard, Film, Loader2, Search, Sparkles, User, Users, X } from "lucide-react";
import { PaginationBar } from "@/components/discover/pagination-bar";
import { optimizePosterUrl } from "@/lib/api-client";
import {
  cachedSearchRequest,
  getCachedSearch,
  isAbortError,
  useDebouncedSearchQuery,
} from "@/lib/search-utils";

interface PersonSummaryDto {
  id: string;
  canonicalName: string;
  knownForDepartment: string | null;
  profileImageUrl: string | null;
  birthDate: string | null;
  creditsCount: number;
  knownForTitles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    type: "MOVIE" | "SERIES";
  }>;
}

interface PeopleSearchResponse {
  items: PersonSummaryDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
}

const DEPARTMENTS = [
  { value: "", label: "All Talent" },
  { value: "Acting", label: "Actors" },
  { value: "Directing", label: "Directors" },
  { value: "Writing", label: "Writers" },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default function PeopleDirectoryPage() {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [data, setData] = useState<PeopleSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    if (q) setQuery(q);
  }, []);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { debouncedQuery, isPending: isSearchPending, flushNow } = useDebouncedSearchQuery(query, {
    delayMs: 400,
    minLength: 2,
  });

  const requestPath = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (department) params.set("department", department);
    params.set("page", String(page));
    params.set("limit", String(pageSize));
    return `/v1/catalog/people?${params.toString()}`;
  }, [debouncedQuery, department, page, pageSize]);

  useEffect(() => {
    const cached = getCachedSearch<PeopleSearchResponse>(requestPath);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    void cachedSearchRequest<PeopleSearchResponse>(requestPath, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res);
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [requestPath]);

  return (
    <div className="space-y-6 pb-12">
      {/* Directory Switcher: CineBridge Members ↔ Actors & Directors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="People directories"
          className="inline-flex items-center rounded-2xl border border-white/10 bg-[#0b0f19] p-1"
        >
          <Link
            href="/members"
            role="tab"
            aria-selected="false"
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:text-white"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            CineBridge Members
          </Link>
          <span
            role="tab"
            aria-selected="true"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm"
          >
            <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
            Actors &amp; Directors
          </span>
        </div>
      </div>

      {/* Header & Search */}
      <section className="rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#141929] via-[#0e121c] to-[#080a10] p-6 shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
            <Sparkles className="h-3.5 w-3.5" />
            Cast &amp; Filmmakers Directory
          </span>
          {data && (
            <span className="text-xs text-slate-400">
              {data.totalCount.toLocaleString()} profiles indexed
            </span>
          )}
        </div>

        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Actors, Directors &amp; Creators
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
          Explore biographies, portraits, and full filmographies with live TMDB enrichment.
        </p>

        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              flushNow();
            }}
            className="relative flex-1"
          >
            {loading && data ? (
              <Loader2 className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-400" />
            ) : (
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400/80" />
            )}
            <input
              ref={searchInputRef}
              type="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (query) {
                    e.preventDefault();
                    setQuery("");
                    flushNow("");
                    setPage(1);
                  } else {
                    searchInputRef.current?.blur();
                  }
                }
              }}
              placeholder="Search actors & directors (e.g. Christopher Nolan, Jennifer Lawrence)..."
              className={`w-full rounded-2xl border border-white/10 bg-[#07090f] py-3 pl-11 text-sm text-white placeholder:text-slate-500 transition focus:border-amber-400/60 ${
                isSearchPending && query.trim().length >= 2 ? "pr-12 sm:pr-28" : "pr-12"
              }`}
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {isSearchPending && query.trim().length >= 2 && (
                <button
                  type="submit"
                  className="hidden rounded-lg border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25 sm:inline-block"
                >
                  Search ↵
                </button>
              )}
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    flushNow("");
                    setPage(1);
                    requestAnimationFrame(() => searchInputRef.current?.focus());
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>

          <div className="inline-flex shrink-0 items-center rounded-2xl border border-white/10 bg-[#07090f] p-1">
            {DEPARTMENTS.map((dept) => (
              <button
                key={dept.label}
                type="button"
                onClick={() => {
                  setDepartment(dept.value);
                  setPage(1);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  department === dept.value
                    ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {dept.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Portrait Grid */}
      {loading && !data ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0e121c]">
              <div className="aspect-[3/4] w-full cb-shimmer" />
              <div className="space-y-2 p-3">
                <div className="h-4 w-3/4 rounded cb-shimmer" />
                <div className="h-3 w-1/2 rounded cb-shimmer" />
              </div>
            </div>
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-3xl border border-white/[0.08] bg-[#0d1018] py-16 text-center">
          <User className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-base font-semibold text-white">No actors or directors found</p>
          <p className="mt-1 text-xs text-slate-400">
            Try a different spelling or open any movie in Discover to automatically load its cast.
          </p>
        </div>
      ) : (
        <>
          <div
            className={`grid grid-cols-2 gap-4 transition-opacity duration-150 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 ${loading ? "opacity-60" : ""}`}
          >
            {data.items.map((p) => {
              const portraitSrc = optimizePosterUrl(p.profileImageUrl, "w342");
              return (
              <Link
                key={p.id}
                href={`/people/${p.id}`}
                className="cb-card group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e121c] transition-colors hover:border-amber-400/50 sm:transition-transform sm:hover:-translate-y-1"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-900">
                  {portraitSrc ? (
                    <img
                      src={portraitSrc}
                      alt={p.canonicalName}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-top sm:transition-transform sm:duration-300 sm:group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-xl font-black text-slate-500">
                      {getInitials(p.canonicalName)}
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0e121c] to-transparent" />
                  {p.knownForDepartment && (
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#06070b]/85 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      <Clapperboard className="h-2.5 w-2.5" />
                      {p.knownForDepartment}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-3">
                  <h2 className="line-clamp-1 text-sm font-bold text-white transition group-hover:text-amber-300">
                    {p.canonicalName}
                  </h2>
                  {p.knownForTitles[0] ? (
                    <p className="mt-1 line-clamp-1 inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Film className="h-3 w-3 shrink-0 text-slate-500" />
                      {p.knownForTitles[0].canonicalTitle}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {p.creditsCount} {p.creditsCount === 1 ? "credit" : "credits"}
                    </p>
                  )}
                </div>
              </Link>
              );
            })}
          </div>

          <PaginationBar
            page={data.page}
            totalPages={data.totalPages}
            totalCount={data.totalCount}
            pageSize={data.pageSize}
            loading={loading}
            onPageChange={(nextPage) => {
              setPage(nextPage);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </>
      )}
    </div>
  );
}
