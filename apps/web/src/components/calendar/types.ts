export type CalendarEventKind =
  | "PREMIERE"
  | "EPISODE"
  | "OUTING"
  | "DIARY"
  | "ANNIVERSARY";

export interface CalendarReleaseDto {
  id: string;
  canonicalTitle: string;
  type: "MOVIE" | "SERIES";
  releaseDate: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  genres: string[];
  popularityScore: number;
  dayOfMonth: number;
  yearsAgo?: number;
}

export interface CalendarEpisodeDto {
  seasonNumber: number;
  episode: {
    id: string;
    episodeNumber: number;
    name: string;
    overview: string | null;
    airDate: string | null;
    runtimeMinutes: number | null;
    isSpecial: boolean;
  };
  series: {
    id: string;
    canonicalTitle: string;
    slug: string;
    posterUrl: string | null;
    networkName: string | null;
  };
}

export interface CalendarFeedDto {
  year: number;
  month: number;
  monthReleases: CalendarReleaseDto[];
  upcomingReleases: CalendarReleaseDto[];
  anniversaries: CalendarReleaseDto[];
  episodes: CalendarEpisodeDto[];
}

export interface CalendarEvent {
  id: string;
  kind: CalendarEventKind;
  dateKey: string; // YYYY-MM-DD (in active view year/month for anniversaries)
  isoDate: string;
  titleId?: string | null;
  title: string;
  subtitle: string;
  badge: string;
  posterUrl?: string | null;
  runtimeMinutes?: number | null;
  href: string;
  venueOrNetwork?: string | null;
  isPersonal: boolean;
  yearsAgo?: number;
}

export const EVENT_KIND_STYLE: Record<
  CalendarEventKind,
  {
    label: string;
    dot: string;
    pill: string;
    border: string;
  }
> = {
  PREMIERE: {
    label: "Premieres",
    dot: "bg-amber-400",
    pill: "border-amber-400/40 bg-amber-500/15 text-amber-200",
    border: "border-amber-400/35",
  },
  EPISODE: {
    label: "Episodes",
    dot: "bg-teal-400",
    pill: "border-teal-400/40 bg-teal-500/15 text-teal-200",
    border: "border-teal-400/35",
  },
  OUTING: {
    label: "Movie Nights",
    dot: "bg-violet-400",
    pill: "border-violet-400/40 bg-violet-500/15 text-violet-200",
    border: "border-violet-400/35",
  },
  DIARY: {
    label: "My Watch Log",
    dot: "bg-rose-400",
    pill: "border-rose-400/40 bg-rose-500/15 text-rose-200",
    border: "border-rose-400/35",
  },
  ANNIVERSARY: {
    label: "Anniversaries",
    dot: "bg-sky-400",
    pill: "border-sky-400/35 bg-sky-500/15 text-sky-200",
    border: "border-sky-400/30",
  },
};

export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function toUtcDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getCountdownParts(isoDate: string): {
  days: number;
  hours: number;
  mins: number;
  isPast: boolean;
} {
  const target = new Date(isoDate).getTime();
  const diff = target - Date.now();
  if (Number.isNaN(target) || diff <= 0) {
    return { days: 0, hours: 0, mins: 0, isPast: true };
  }
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  return { days, hours, mins, isPast: false };
}

function escapeIcs(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function formatIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function downloadCalendarIcs(events: CalendarEvent[], filename: string): void {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CineBridge//Cinema Calendar//EN",
  ];

  for (const ev of events) {
    const start = new Date(ev.isoDate);
    if (Number.isNaN(start.getTime())) continue;
    const durationMs = (ev.runtimeMinutes ?? 120) * 60_000;
    const end = new Date(start.getTime() + durationMs);
    lines.push(
      "BEGIN:VEVENT",
      `UID:cinebridge-${ev.id}@cinebridge`,
      `DTSTAMP:${formatIcsDate(new Date())}`,
      `DTSTART:${formatIcsDate(start)}`,
      `DTEND:${formatIcsDate(end)}`,
      `SUMMARY:${escapeIcs(`[${ev.badge}] ${ev.title}`)}`,
      `DESCRIPTION:${escapeIcs(ev.subtitle)}`,
      ...(ev.venueOrNetwork ? [`LOCATION:${escapeIcs(ev.venueOrNetwork)}`] : []),
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
