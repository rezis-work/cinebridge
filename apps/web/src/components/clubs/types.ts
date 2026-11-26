export interface CommunityTitlePreviewDto {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
}

export interface ClubDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  ownerId: string;
  visibility: "PUBLIC" | "PRIVATE";
  focusGenres: string[];
  memberCount: number;
  discussionCount?: number;
  outingCount?: number;
  viewerRole: "OWNER" | "MODERATOR" | "MEMBER" | null;
  createdAt: string;
}

export interface ClubDiscussionDto {
  id: string;
  clubId: string;
  authorId: string;
  titleId: string | null;
  topic: string;
  body: string;
  scheduledFor: string | null;
  containsSpoilers: boolean;
  author?: { userId: string; username: string; displayName: string };
  title?: CommunityTitlePreviewDto | null;
  createdAt: string;
}

export interface OutingPollDto {
  id: string;
  outingId: string;
  question: string;
  kind: "DATE" | "VENUE" | "TITLE";
  options: Array<{ index: number; label: string; votes: number }>;
  viewerVoteIndex: number | null;
  isClosed: boolean;
  closesAt: string | null;
}

export interface OutingMemberDto {
  id: string;
  userId: string;
  rsvpStatus: "GOING" | "MAYBE" | "DECLINED" | "INVITED";
  loggedVisitId: string | null;
  username?: string;
  displayName?: string;
}

export interface OutingDto {
  id: string;
  clubId: string | null;
  clubName?: string | null;
  hostUserId: string;
  host?: { userId: string; username: string; displayName: string };
  titleId: string | null;
  title?: CommunityTitlePreviewDto | null;
  name: string;
  description: string | null;
  venueShortlist: string[];
  proposedDates: string[];
  confirmedDate: string | null;
  confirmedVenue: string | null;
  legalWatchMode: "IN_THEATER" | "LICENSED_STREAMING" | "WATCH_PARTY_SYNC_ONLY";
  status: "PLANNING" | "CONFIRMED" | "COMPLETED" | "CANCELED";
  members: OutingMemberDto[];
  polls: OutingPollDto[];
  createdAt: string;
}

export interface MilestonesDto {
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

export const CLUB_GENRE_OPTIONS = [
  "Sci-Fi",
  "Thriller",
  "Arthouse",
  "Drama",
  "Horror",
  "Comedy",
  "Animation",
  "Classics",
  "Georgian Cinema",
  "Documentary",
  "IMAX",
  "Noir",
] as const;

export const WATCH_MODE_META: Record<
  OutingDto["legalWatchMode"],
  { label: string; short: string; badgeClass: string }
> = {
  IN_THEATER: {
    label: "In-Theater Outing",
    short: "Cinema",
    badgeClass: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
  LICENSED_STREAMING: {
    label: "Streaming Night",
    short: "Streaming",
    badgeClass: "border-teal-400/40 bg-teal-500/15 text-teal-200",
  },
  WATCH_PARTY_SYNC_ONLY: {
    label: "Sync Watch Party",
    short: "Sync Party",
    badgeClass: "border-violet-400/40 bg-violet-500/15 text-violet-200",
  },
};

export function getClubAccentGradient(genres: string[], seed: string): string {
  const joined = genres.join(" ").toLowerCase();
  if (joined.includes("sci-fi") || joined.includes("imax")) {
    return "from-cyan-500/25 via-sky-500/10 to-transparent";
  }
  if (joined.includes("horror") || joined.includes("thriller") || joined.includes("noir")) {
    return "from-rose-500/25 via-fuchsia-500/10 to-transparent";
  }
  if (joined.includes("arthouse") || joined.includes("georgian") || joined.includes("classic")) {
    return "from-amber-400/25 via-orange-500/10 to-transparent";
  }
  if (joined.includes("animation") || joined.includes("comedy")) {
    return "from-emerald-400/25 via-teal-500/10 to-transparent";
  }
  const hash = seed.charCodeAt(0) % 3;
  if (hash === 0) return "from-amber-400/20 via-amber-500/5 to-transparent";
  if (hash === 1) return "from-violet-400/20 via-indigo-500/5 to-transparent";
  return "from-teal-400/20 via-emerald-500/5 to-transparent";
}

export function formatOutingCountdown(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const target = new Date(isoDate).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = target - Date.now();
  if (diffMs <= 0) return "Showtime passed";
  const hours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days >= 1) return `In ${days}d ${hours % 24}h`;
  const mins = Math.max(1, Math.floor((diffMs % 3_600_000) / 60_000));
  return hours > 0 ? `In ${hours}h ${mins}m` : `In ${mins}m`;
}

function escapeIcsText(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function toIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function downloadOutingIcs(outing: OutingDto): void {
  const start = outing.confirmedDate ? new Date(outing.confirmedDate) : new Date(Date.now() + 86_400_000);
  const end = new Date(start.getTime() + 2.5 * 3_600_000);
  const summary = outing.title
    ? `${outing.name} — ${outing.title.canonicalTitle}`
    : outing.name;
  const location = outing.confirmedVenue || outing.venueShortlist[0] || "CineBridge Movie Night";
  const description = [
    outing.description || "Organized on CineBridge Clubs & Movie Nights.",
    outing.clubName ? `Club: ${outing.clubName}` : "",
    `Mode: ${WATCH_MODE_META[outing.legalWatchMode].label}`,
  ]
    .filter(Boolean)
    .join("\\n");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CineBridge//Movie Nights//EN",
    "BEGIN:VEVENT",
    `UID:outing-${outing.id}@cinebridge`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${description}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${outing.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "movie-night"}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
