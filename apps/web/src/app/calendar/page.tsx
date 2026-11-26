"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  List,
  Loader2,
  Plus,
  Sparkles,
  Ticket,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AnniversaryStrip } from "@/components/calendar/anniversary-strip";
import { CountdownSpotlight } from "@/components/calendar/countdown-spotlight";
import {
  downloadCalendarIcs,
  EVENT_KIND_STYLE,
  toDateKey,
  toUtcDateKey,
  type CalendarEvent,
  type CalendarEventKind,
  type CalendarFeedDto,
} from "@/components/calendar/types";
import { WeekendLineupPanel } from "@/components/calendar/weekend-lineup-drawer";
import type { OutingDto } from "@/components/clubs/types";
import type { PrivateVisitDto } from "@/components/diary/types";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";

interface WatchHistoryEntryDto {
  id: string;
  titleId: string;
  status: "WATCH_LATER" | "WATCHING" | "WATCHED" | "DROPPED" | "REWATCH";
  watchedAt: string | null;
  rating: number | null;
  title: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    posterUrl: string | null;
  } | null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export default function CalendarPage() {
  const { account, country } = useAuth();
  const router = useRouter();

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1); // 1..12
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [viewMode, setViewMode] = useState<"grid" | "agenda">("grid");
  const [activeLayer, setActiveLayer] = useState<CalendarEventKind | "ALL">("ALL");
  const [myScheduleOnly, setMyScheduleOnly] = useState(false);

  // Data
  const [feed, setFeed] = useState<CalendarFeedDto | null>(null);
  const [outings, setOutings] = useState<OutingDto[]>([]);
  const [visits, setVisits] = useState<PrivateVisitDto[]>([]);
  const [watchEntries, setWatchEntries] = useState<WatchHistoryEntryDto[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPersonalData = useCallback(async () => {
    if (!account) {
      setOutings([]);
      setVisits([]);
      setWatchEntries([]);
      setWatchlistIds(new Set());
      return;
    }
    try {
      const [outRes, visitRes, histRes] = await Promise.all([
        apiRequest<{ items: OutingDto[] }>("/v1/outings").catch(() => ({ items: [] })),
        apiRequest<{ items: PrivateVisitDto[] }>("/v1/cinema-visits?limit=100").catch(() => ({
          items: [],
        })),
        apiRequest<{ items: WatchHistoryEntryDto[] }>("/v1/me/watch-history?limit=100").catch(
          () => ({ items: [] }),
        ),
      ]);
      setOutings(outRes.items ?? []);
      setVisits(visitRes.items ?? []);
      const hist = histRes.items ?? [];
      setWatchEntries(hist);
      setWatchlistIds(
        new Set(hist.filter((h) => h.status === "WATCH_LATER").map((h) => h.titleId)),
      );
    } catch {
      // non-fatal
    }
  }, [account]);

  const loadMonthFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<CalendarFeedDto>(
        `/v1/calendar/feed?year=${year}&month=${month}`,
      );
      setFeed(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load release calendar");
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    void loadPersonalData();
  }, [loadPersonalData]);

  useEffect(() => {
    void loadMonthFeed();
  }, [loadMonthFeed]);

  // Tracked title IDs for "My Schedule Only"
  const trackedTitleIds = useMemo(() => {
    const set = new Set<string>();
    for (const h of watchEntries) {
      if (h.status === "WATCH_LATER" || h.status === "WATCHING" || h.status === "REWATCH") {
        set.add(h.titleId);
      }
    }
    return set;
  }, [watchEntries]);

  // Merge all 5 layers into unified CalendarEvents for the active month
  const allMonthEvents = useMemo<CalendarEvent[]>(() => {
    const list: CalendarEvent[] = [];
    const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;

    // 1. Premieres & Releases in active month
    for (const rel of feed?.monthReleases ?? []) {
      const dk = toUtcDateKey(rel.releaseDate);
      if (!dk.startsWith(monthPrefix)) continue;
      list.push({
        id: `rel-${rel.id}`,
        kind: "PREMIERE",
        dateKey: dk,
        isoDate: rel.releaseDate,
        titleId: rel.id,
        title: rel.canonicalTitle,
        subtitle: `${rel.type === "SERIES" ? "Series" : "Movie"} Premiere${
          rel.genres.length > 0 ? ` · ${rel.genres.slice(0, 2).join(", ")}` : ""
        }`,
        badge: "Premiere",
        posterUrl: rel.posterUrl,
        runtimeMinutes: rel.runtimeMinutes,
        href: `/titles/${rel.id}`,
        isPersonal: trackedTitleIds.has(rel.id),
      });
    }

    // 2. TV Episodes airing in active month
    for (const ep of feed?.episodes ?? []) {
      if (!ep.episode.airDate) continue;
      const dk = toUtcDateKey(ep.episode.airDate);
      if (!dk.startsWith(monthPrefix)) continue;
      list.push({
        id: `ep-${ep.episode.id}`,
        kind: "EPISODE",
        dateKey: dk,
        isoDate: ep.episode.airDate,
        titleId: ep.series.id,
        title: ep.series.canonicalTitle,
        subtitle: `S${ep.seasonNumber}E${ep.episode.episodeNumber} — ${ep.episode.name}`,
        badge: `S${ep.seasonNumber}E${ep.episode.episodeNumber}`,
        posterUrl: ep.series.posterUrl,
        runtimeMinutes: ep.episode.runtimeMinutes,
        href: `/titles/${ep.series.id}`,
        venueOrNetwork: ep.series.networkName,
        isPersonal: trackedTitleIds.has(ep.series.id),
      });
    }

    // 3. Confirmed Movie Night Outings
    for (const out of outings) {
      if (!out.confirmedDate) continue;
      const dk = toDateKey(new Date(out.confirmedDate));
      if (!dk.startsWith(monthPrefix)) continue;
      list.push({
        id: `out-${out.id}`,
        kind: "OUTING",
        dateKey: dk,
        isoDate: out.confirmedDate,
        titleId: out.titleId,
        title: out.name,
        subtitle: out.title
          ? `${out.title.canonicalTitle} · ${out.confirmedVenue ?? "Venue TBD"}`
          : out.confirmedVenue ?? "Confirmed Movie Night",
        badge: "Movie Night",
        posterUrl: out.title?.posterUrl ?? null,
        href: out.clubId ? `/clubs/${out.clubId}` : "/clubs",
        venueOrNetwork: out.confirmedVenue,
        isPersonal: true,
      });
    }

    // 4. Cinema Diary Visits & Watched History in active month
    const diaryTitleDateKeys = new Set<string>();
    for (const v of visits) {
      const dk = toDateKey(new Date(v.visitedAt));
      if (!dk.startsWith(monthPrefix)) continue;
      diaryTitleDateKeys.add(`${v.titleId}:${dk}`);
      const cinemaLabel = v.cinema?.name || v.manualCinemaName || "Cinema Visit";
      list.push({
        id: `visit-${v.id}`,
        kind: "DIARY",
        dateKey: dk,
        isoDate: v.visitedAt,
        titleId: v.titleId,
        title: v.title?.canonicalTitle ?? "Cinema Visit",
        subtitle: `${cinemaLabel} · ${v.format.replace("_", " ")}${
          v.personalRating ? ` · ${v.personalRating}★` : ""
        }`,
        badge: "Cinema Visit",
        posterUrl: v.title?.posterUrl ?? null,
        href: `/diary/${v.id}`,
        venueOrNetwork: cinemaLabel,
        isPersonal: true,
      });
    }

    for (const h of watchEntries) {
      if (!h.watchedAt || !h.title) continue;
      const dk = toDateKey(new Date(h.watchedAt));
      if (!dk.startsWith(monthPrefix)) continue;
      if (diaryTitleDateKeys.has(`${h.titleId}:${dk}`)) continue;
      list.push({
        id: `watch-${h.id}`,
        kind: "DIARY",
        dateKey: dk,
        isoDate: h.watchedAt,
        titleId: h.titleId,
        title: h.title.canonicalTitle,
        subtitle: `Logged as Watched${h.rating ? ` · Rated ${h.rating}★` : ""}`,
        badge: "Watched",
        posterUrl: h.title.posterUrl,
        runtimeMinutes: h.title.runtimeMinutes,
        href: `/titles/${h.titleId}`,
        isPersonal: true,
      });
    }

    // 5. Classic Film Anniversaries falling in this calendar month
    const daysInCurrentMonth = new Date(year, month, 0).getDate();
    for (const ann of feed?.anniversaries ?? []) {
      const clampedDay = Math.min(ann.dayOfMonth, daysInCurrentMonth);
      const dk = `${monthPrefix}-${String(clampedDay).padStart(2, "0")}`;
      const yrs = ann.yearsAgo ?? 1;
      list.push({
        id: `ann-${ann.id}`,
        kind: "ANNIVERSARY",
        dateKey: dk,
        isoDate: `${dk}T19:00:00.000Z`,
        titleId: ann.id,
        title: ann.canonicalTitle,
        subtitle: `Released ${yrs} year${yrs === 1 ? "" : "s"} ago (${ann.releaseYear})${
          ann.genres[0] ? ` · ${ann.genres[0]}` : ""
        }`,
        badge: `${yrs}yr Anniv.`,
        posterUrl: ann.posterUrl,
        runtimeMinutes: ann.runtimeMinutes,
        href: `/titles/${ann.id}`,
        isPersonal: trackedTitleIds.has(ann.id),
        yearsAgo: yrs,
      });
    }

    const priority: Record<CalendarEventKind, number> = {
      OUTING: 0,
      DIARY: 1,
      PREMIERE: 2,
      EPISODE: 3,
      ANNIVERSARY: 4,
    };

    return list.sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return priority[a.kind] - priority[b.kind];
    });
  }, [feed, outings, visits, watchEntries, year, month, trackedTitleIds]);

  const filteredEvents = useMemo(() => {
    return allMonthEvents.filter((ev) => {
      if (myScheduleOnly && !ev.isPersonal) return false;
      if (activeLayer !== "ALL" && ev.kind !== activeLayer) return false;
      return true;
    });
  }, [allMonthEvents, myScheduleOnly, activeLayer]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const arr = map.get(ev.dateKey) ?? [];
      arr.push(ev);
      map.set(ev.dateKey, arr);
    }
    return map;
  }, [filteredEvents]);

  // Spotlight Next Up Event (Confirmed Outing -> Upcoming Episode -> Upcoming Premiere -> Closest Anniversary)
  const spotlightEvent = useMemo<CalendarEvent | null>(() => {
    const nowMs = Date.now();
    const upcomingOutings = outings
      .filter((o) => o.confirmedDate && new Date(o.confirmedDate).getTime() > nowMs)
      .sort((a, b) => new Date(a.confirmedDate!).getTime() - new Date(b.confirmedDate!).getTime());

    if (upcomingOutings[0]) {
      const o = upcomingOutings[0];
      return {
        id: `spot-out-${o.id}`,
        kind: "OUTING",
        dateKey: toDateKey(new Date(o.confirmedDate!)),
        isoDate: o.confirmedDate!,
        titleId: o.titleId,
        title: o.name,
        subtitle: o.title
          ? `Confirmed Movie Night featuring ${o.title.canonicalTitle}`
          : "Your confirmed CineBridge Movie Night",
        badge: "Confirmed Movie Night",
        posterUrl: o.title?.posterUrl ?? null,
        href: o.clubId ? `/clubs/${o.clubId}` : "/clubs",
        venueOrNetwork: o.confirmedVenue,
        isPersonal: true,
      };
    }

    const nextEpisode = (feed?.episodes ?? []).find(
      (ep) => ep.episode.airDate && new Date(ep.episode.airDate).getTime() > nowMs,
    );
    if (nextEpisode && nextEpisode.episode.airDate) {
      return {
        id: `spot-ep-${nextEpisode.episode.id}`,
        kind: "EPISODE",
        dateKey: toUtcDateKey(nextEpisode.episode.airDate),
        isoDate: nextEpisode.episode.airDate,
        titleId: nextEpisode.series.id,
        title: nextEpisode.series.canonicalTitle,
        subtitle: `S${nextEpisode.seasonNumber}E${nextEpisode.episode.episodeNumber} — ${nextEpisode.episode.name}`,
        badge: "Upcoming Episode",
        posterUrl: nextEpisode.series.posterUrl,
        runtimeMinutes: nextEpisode.episode.runtimeMinutes,
        href: `/titles/${nextEpisode.series.id}`,
        venueOrNetwork: nextEpisode.series.networkName,
        isPersonal: trackedTitleIds.has(nextEpisode.series.id),
      };
    }

    const nextRelease = (feed?.upcomingReleases ?? [])[0];
    if (nextRelease) {
      return {
        id: `spot-rel-${nextRelease.id}`,
        kind: "PREMIERE",
        dateKey: toUtcDateKey(nextRelease.releaseDate),
        isoDate: nextRelease.releaseDate,
        titleId: nextRelease.id,
        title: nextRelease.canonicalTitle,
        subtitle: `${nextRelease.type === "SERIES" ? "Series" : "Movie"} Release${
          nextRelease.genres.length > 0 ? ` · ${nextRelease.genres.slice(0, 2).join(", ")}` : ""
        }`,
        badge: "Upcoming Premiere",
        posterUrl: nextRelease.posterUrl,
        runtimeMinutes: nextRelease.runtimeMinutes,
        href: `/titles/${nextRelease.id}`,
        isPersonal: trackedTitleIds.has(nextRelease.id),
      };
    }

    const topAnn = (feed?.anniversaries ?? [])[0];
    if (topAnn) {
      const dk = `${year}-${String(month).padStart(2, "0")}-${String(
        Math.min(topAnn.dayOfMonth, new Date(year, month, 0).getDate()),
      ).padStart(2, "0")}`;
      return {
        id: `spot-ann-${topAnn.id}`,
        kind: "ANNIVERSARY",
        dateKey: dk,
        isoDate: `${dk}T19:00:00.000Z`,
        titleId: topAnn.id,
        title: topAnn.canonicalTitle,
        subtitle: `Celebrating ${topAnn.yearsAgo ?? 1} years since its ${topAnn.releaseYear} premiere`,
        badge: `${topAnn.yearsAgo ?? 1}yr Anniversary`,
        posterUrl: topAnn.posterUrl,
        runtimeMinutes: topAnn.runtimeMinutes,
        href: `/titles/${topAnn.id}`,
        isPersonal: false,
      };
    }

    return null;
  }, [outings, feed, trackedTitleIds, year, month]);

  // Calendar grid cells for active month
  const gridCells = useMemo(() => {
    const firstDow = new Date(year, month - 1, 1).getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, month, 0).getDate();
    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push({ day: null, dateKey: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ day: d, dateKey: dk });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, dateKey: null });
    }
    return cells;
  }, [year, month]);

  // Layer counts
  const layerCounts = useMemo(() => {
    const counts: Record<CalendarEventKind | "ALL", number> = {
      ALL: 0,
      PREMIERE: 0,
      EPISODE: 0,
      OUTING: 0,
      DIARY: 0,
      ANNIVERSARY: 0,
    };
    for (const ev of allMonthEvents) {
      if (myScheduleOnly && !ev.isPersonal) continue;
      counts.ALL += 1;
      counts[ev.kind] += 1;
    }
    return counts;
  }, [allMonthEvents, myScheduleOnly]);

  const selectedDayEvents = eventsByDate.get(selectedDateKey) ?? [];
  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
    setSelectedDateKey(toDateKey(next));
  };

  const jumpToToday = () => {
    setYear(today.getFullYear());
    setMonth(today.getMonth() + 1);
    setSelectedDateKey(todayKey);
  };

  const handleAddToWatchlist = async (titleId: string, titleName: string) => {
    if (!account) {
      router.push("/login");
      return;
    }
    setError(null);
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setWatchlistIds((prev) => new Set(prev).add(titleId));
      setNotice(`Added "${titleName}" to your Watchlist.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not add to watchlist");
    }
  };

  const handleHostMovieNight = async (
    titleId: string,
    titleName: string,
    labelPrefix = "Movie Night",
  ) => {
    if (!account) {
      router.push("/login");
      return;
    }
    setError(null);
    try {
      await apiRequest("/v1/outings", {
        method: "POST",
        body: JSON.stringify({
          titleId,
          name: `${labelPrefix}: ${titleName}`.slice(0, 140),
          venueShortlist: ["Cavea Galleria", "Amirani Cinema", "Home Theater"],
          proposedDates: ["Friday 20:00", "Saturday 19:30"],
          legalWatchMode: "IN_THEATER",
        }),
      });
      setNotice(`Created Movie Night for "${titleName}"! Open Clubs & Nights to invite & vote.`);
      await loadPersonalData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create movie night");
    }
  };

  const handleExportMonthIcs = () => {
    const exportable = filteredEvents.filter((e) => e.kind !== "DIARY");
    if (exportable.length === 0) {
      setNotice("No upcoming premieres, episodes, or movie nights to export in this view.");
      return;
    }
    downloadCalendarIcs(exportable, `cinebridge-${year}-${String(month).padStart(2, "0")}.ics`);
    setNotice(`Exported ${exportable.length} calendar event(s) to .ics!`);
  };

  const agendaGroups = useMemo(() => {
    const groups: Array<{ dateKey: string; events: CalendarEvent[] }> = [];
    for (const [dateKey, events] of eventsByDate.entries()) {
      groups.push({ dateKey, events });
    }
    return groups.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [eventsByDate]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Header & Controls */}
      <header className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            Unified Cinema &amp; TV Command Calendar
          </div>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {monthLabel}
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Premieres, TV drops, Movie Nights, your Cinema Diary &amp; film anniversaries in one
            visual timeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month Navigation */}
          <div className="inline-flex items-center rounded-2xl border border-white/15 bg-[#080b12] p-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="rounded-xl p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="px-3 py-1.5 text-xs font-extrabold text-amber-300 hover:text-amber-200"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="rounded-xl p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Grid vs Agenda Switch */}
          <div className="inline-flex items-center rounded-2xl border border-white/15 bg-[#080b12] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                viewMode === "grid" ? "bg-amber-400 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode("agenda")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                viewMode === "agenda" ? "bg-amber-400 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              Agenda
            </button>
          </div>

          {/* My Schedule Only */}
          {account && (
            <button
              type="button"
              onClick={() => setMyScheduleOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
                myScheduleOnly
                  ? "border-teal-400 bg-teal-500/20 text-teal-200"
                  : "border-white/15 bg-[#080b12] text-slate-300 hover:border-teal-400/50"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              My Schedule
            </button>
          )}

          {/* Export .ics */}
          <button
            type="button"
            onClick={handleExportMonthIcs}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
          >
            <Download className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            Export .ics
          </button>
        </div>
      </header>

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
          <span>{notice}</span>
          {notice.includes("Created Movie Night") && (
            <Link href="/clubs" className="font-extrabold text-amber-300 underline">
              Open Clubs &amp; Nights →
            </Link>
          )}
        </div>
      )}

      {/* Feature 2: Live Next Up Countdown Banner */}
      <CountdownSpotlight
        event={spotlightEvent}
        inWatchlist={Boolean(spotlightEvent?.titleId && watchlistIds.has(spotlightEvent.titleId))}
        canHostNight={Boolean(account)}
        onAddToWatchlist={handleAddToWatchlist}
        onHostMovieNight={(ev) =>
          handleHostMovieNight(ev.titleId!, ev.title, "Premiere Night")
        }
      />

      {/* Layer Filter Pills */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            ["ALL", "All Layers", "bg-white"],
            ["PREMIERE", "Premieres", "bg-amber-400"],
            ["EPISODE", "Episodes", "bg-teal-400"],
            ["OUTING", "Movie Nights", "bg-violet-400"],
            ["DIARY", "My Watch Log", "bg-rose-400"],
            ["ANNIVERSARY", "Anniversaries", "bg-sky-400"],
          ] as const
        ).map(([id, label, dotClass]) => {
          const active = activeLayer === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveLayer(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-extrabold transition ${
                active
                  ? "border-amber-400 bg-amber-400 text-slate-950"
                  : "border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/40 hover:text-white"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${active ? "bg-slate-950" : dotClass}`}
                aria-hidden="true"
              />
              {label}
              <span className="text-[10px] opacity-75">({layerCounts[id]})</span>
            </button>
          );
        })}
      </div>

      {/* ================================================================
          MAIN CALENDAR WORKSPACE: POSTER GRID + DAY INSPECTOR OR AGENDA
         ================================================================ */}
      {loading ? (
        <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-24 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
          Loading {monthLabel} schedule...
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Monthly Poster Calendar Grid */}
          <section className="rounded-3xl border border-white/10 bg-[#0d111b] p-3.5 sm:p-5">
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {gridCells.map((cell, idx) => {
                if (!cell.day || !cell.dateKey) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[76px] rounded-2xl border border-white/5 bg-[#080b12]/40 sm:min-h-[102px]"
                    />
                  );
                }

                const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedDateKey;
                const leadPoster = optimizePosterUrl(
                  dayEvents.find((e) => e.posterUrl)?.posterUrl,
                  "w185",
                );
                const uniqueKinds = Array.from(new Set(dayEvents.map((e) => e.kind)));

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.dateKey!)}
                    className={`group relative flex min-h-[76px] flex-col justify-between overflow-hidden rounded-2xl border p-1.5 text-left transition sm:min-h-[102px] sm:p-2 ${
                      isSelected
                        ? "border-amber-400 bg-[#151a2a] ring-1 ring-amber-400/50"
                        : isToday
                          ? "border-amber-400/50 bg-[#111524]"
                          : "border-white/10 bg-[#080b12] hover:border-white/25"
                    }`}
                  >
                    {/* Top Row: Day Number + Count */}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold ${
                          isToday
                            ? "bg-amber-400 text-slate-950"
                            : isSelected
                              ? "text-amber-300"
                              : "text-slate-300"
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="rounded-md bg-white/10 px-1 text-[9px] font-bold text-slate-200">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    {/* Center Mini Poster Preview */}
                    {leadPoster ? (
                      <div className="my-1 flex items-center gap-1.5">
                        <div className="h-9 w-6 shrink-0 overflow-hidden rounded border border-white/15 bg-[#141926] sm:h-11 sm:w-7">
                          <img
                            src={leadPoster}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <span className="hidden line-clamp-2 text-[9px] font-semibold leading-tight text-slate-300 sm:block">
                          {dayEvents[0]?.title}
                        </span>
                      </div>
                    ) : (
                      <div className="flex-1" />
                    )}

                    {/* Bottom Event Layer Dots */}
                    <div className="flex flex-wrap items-center gap-1">
                      {uniqueKinds.slice(0, 4).map((kind) => (
                        <span
                          key={kind}
                          className={`h-1.5 w-1.5 rounded-full ${EVENT_KIND_STYLE[kind].dot}`}
                          title={EVENT_KIND_STYLE[kind].label}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Sticky Day Inspector Panel */}
          <aside className="flex flex-col rounded-3xl border border-white/10 bg-[#0d111b] p-5 lg:sticky lg:top-20 lg:max-h-[760px]">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  Day Lineup
                </p>
                <h2 className="text-base font-extrabold text-white">
                  {new Date(`${selectedDateKey}T12:00:00`).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}
                </h2>
              </div>
              <Link
                href="/diary/new"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <Ticket className="h-3 w-3" aria-hidden="true" />
                Log Visit
              </Link>
            </div>

            <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-0.5">
              {selectedDayEvents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-6 text-center">
                  <Sparkles className="mx-auto h-7 w-7 text-slate-600" aria-hidden="true" />
                  <p className="mt-2 text-xs font-bold text-slate-300">Open evening on this date</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Pick another highlighted day, or use the AI Weekend Planner below to fill it!
                  </p>
                </div>
              ) : (
                selectedDayEvents.map((ev) => {
                  const style = EVENT_KIND_STYLE[ev.kind];
                  const poster = optimizePosterUrl(ev.posterUrl, "w185");
                  const inWl = Boolean(ev.titleId && watchlistIds.has(ev.titleId));
                  return (
                    <article
                      key={ev.id}
                      className={`rounded-2xl border bg-[#080b12] p-3 ${style.border}`}
                    >
                      <div className="flex gap-3">
                        <Link
                          href={ev.href}
                          className="relative aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141926]"
                        >
                          {poster ? (
                            <img
                              src={poster}
                              alt={ev.title}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-600">
                              <Film className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                        </Link>
                        <div className="min-w-0 flex-1">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase ${style.pill}`}
                          >
                            {ev.badge}
                          </span>
                          <Link
                            href={ev.href}
                            className="mt-1 block line-clamp-2 text-xs font-extrabold text-white hover:text-amber-300"
                          >
                            {ev.title}
                          </Link>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                            {ev.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2">
                        {ev.titleId && ev.kind !== "DIARY" && (
                          <button
                            type="button"
                            disabled={inWl}
                            onClick={() => void handleAddToWatchlist(ev.titleId!, ev.title)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                              inWl
                                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                                : "border-white/15 bg-[#111623] text-slate-200 hover:border-amber-400/50"
                            }`}
                          >
                            {inWl ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Plus className="h-3 w-3" aria-hidden="true" />
                            )}
                            {inWl ? "In List" : "Watchlist"}
                          </button>
                        )}

                        {ev.titleId && ev.kind !== "OUTING" && ev.kind !== "DIARY" && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleHostMovieNight(
                                ev.titleId!,
                                ev.title,
                                ev.kind === "ANNIVERSARY" ? "Anniversary Rewatch" : "Premiere Night",
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2 py-1 text-[10px] font-bold text-violet-200 hover:bg-violet-500/25"
                          >
                            <Users className="h-3 w-3" aria-hidden="true" />
                            Host Night
                          </button>
                        )}

                        {ev.kind !== "DIARY" && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadCalendarIcs(
                                [ev],
                                `${ev.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#111623] px-2 py-1 text-[10px] font-bold text-slate-300 hover:text-white"
                          >
                            <CalendarPlus className="h-3 w-3 text-teal-300" aria-hidden="true" />
                            .ics
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      ) : (
        /* Agenda Timeline View */
        <section className="space-y-4">
          {agendaGroups.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0d111b] p-10 text-center text-xs text-slate-400">
              No events match your current filters in {monthLabel}.
            </div>
          ) : (
            agendaGroups.map(({ dateKey, events }) => (
              <div
                key={dateKey}
                className="rounded-3xl border border-white/10 bg-[#0d111b] p-4 sm:p-5"
              >
                <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="text-sm font-extrabold text-amber-300">
                    {new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500">
                    {events.length} event{events.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {events.map((ev) => {
                    const style = EVENT_KIND_STYLE[ev.kind];
                    const poster = optimizePosterUrl(ev.posterUrl, "w185");
                    const inWl = Boolean(ev.titleId && watchlistIds.has(ev.titleId));
                    return (
                      <div
                        key={ev.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border bg-[#080b12] p-3 ${style.border}`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Link
                            href={ev.href}
                            className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-[#141926]"
                          >
                            {poster ? (
                              <img
                                src={poster}
                                alt={ev.title}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-600">
                                <Film className="h-4 w-4" aria-hidden="true" />
                              </div>
                            )}
                          </Link>
                          <div className="min-w-0">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase ${style.pill}`}
                            >
                              {ev.badge}
                            </span>
                            <Link
                              href={ev.href}
                              className="mt-0.5 block truncate text-xs font-extrabold text-white hover:text-amber-300"
                            >
                              {ev.title}
                            </Link>
                            <p className="truncate text-[11px] text-slate-400">{ev.subtitle}</p>
                          </div>
                        </div>

                        {ev.titleId && ev.kind !== "DIARY" && (
                          <button
                            type="button"
                            disabled={inWl}
                            onClick={() => void handleAddToWatchlist(ev.titleId!, ev.title)}
                            className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold ${
                              inWl
                                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                                : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                            }`}
                          >
                            {inWl ? "Saved" : "+ List"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* Feature 4: This Month in Cinema History Anniversaries Strip */}
      <AnniversaryStrip
        monthLabel={MONTH_NAMES[month - 1]}
        anniversaries={feed?.anniversaries ?? []}
        watchlistIds={watchlistIds}
        signedIn={Boolean(account)}
        onAddToWatchlist={handleAddToWatchlist}
        onHostRewatch={(titleId, titleName, yrs) =>
          handleHostMovieNight(titleId, titleName, `${yrs}th Anniversary Rewatch`)
        }
      />

      {/* Feature 5: AI Weekend Triple-Bill Planner */}
      <WeekendLineupPanel
        signedIn={Boolean(account)}
        countryCode={country}
        watchlistIds={watchlistIds}
        onAddToWatchlist={handleAddToWatchlist}
        onHostOutingForTitle={(titleId, titleName, slot) =>
          handleHostMovieNight(titleId, titleName, slot)
        }
      />
    </div>
  );
}
