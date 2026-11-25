import { ForbiddenError, NotFoundError, ValidationError } from "./errors.js";
import type {
  Club,
  ClubMemberRole,
  MilestoneBadge,
  OutingLegalWatchMode,
  UserMilestonesSummary,
} from "./community.js";

const LEGAL_WATCH_MODES = new Set<OutingLegalWatchMode>([
  "IN_THEATER",
  "LICENSED_STREAMING",
  "WATCH_PARTY_SYNC_ONLY",
]);

export function slugifyClubName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * Enforces anti-IDOR privacy on Film Clubs:
 * Non-members attempting to access a PRIVATE club receive 404 (never leaking existence).
 */
export function assertClubReadable(
  club: Club | null,
  viewerRole: ClubMemberRole | null,
): asserts club is Club {
  if (!club || club.isArchived) {
    throw new NotFoundError("Club");
  }
  if (club.visibility === "PRIVATE" && !viewerRole) {
    throw new NotFoundError("Club", club.id);
  }
}

export function assertClubModerator(
  viewerRole: ClubMemberRole | null,
  action = "manage this club",
): void {
  if (viewerRole !== "OWNER" && viewerRole !== "MODERATOR") {
    throw new ForbiddenError(`Only club owners or moderators can ${action}`, "CLUB_FORBIDDEN");
  }
}

export function assertLegalOutingMode(mode: string): OutingLegalWatchMode {
  if (!LEGAL_WATCH_MODES.has(mode as OutingLegalWatchMode)) {
    throw new ValidationError(
      "Outings must use a legal viewing mode (IN_THEATER, LICENSED_STREAMING, or WATCH_PARTY_SYNC_ONLY)",
    );
  }
  return mode as OutingLegalWatchMode;
}

/**
 * Computes optional, non-spammy user milestones & badges strictly from verified first-party activity.
 */
export function computeUserMilestones(input: {
  watchedCount: number;
  distinctCountries: number;
  cinemaVisitsCount: number;
  imaxVisitsCount: number;
  clubsJoinedCount: number;
  distinctActiveMonths: number;
}): UserMilestonesSummary {
  const badges: MilestoneBadge[] = [
    {
      code: "FIRST_CINEMA_STUB",
      nameEn: "First Ticket Stub",
      nameKa: "პირველი კინობილეთი",
      descriptionEn: "Logged your first private Cinema Diary visit.",
      descriptionKa: "პირველი კინოვიზიტი შენახულია პირად დღიურში.",
      earned: input.cinemaVisitsCount >= 1,
      progress: Math.min(1, input.cinemaVisitsCount),
      target: 1,
    },
    {
      code: "TEN_FILMS_WATCHED",
      nameEn: "Silver Screen Explorer",
      nameKa: "ეკრანის მკვლევარი",
      descriptionEn: "Logged 10 watched titles in your personal library.",
      descriptionKa: "10 ნანახი ფილმი ან სერიალი პირად ბიბლიოთეკაში.",
      earned: input.watchedCount >= 10,
      progress: Math.min(10, input.watchedCount),
      target: 10,
    },
    {
      code: "WORLD_CINEMA_PASSPORT",
      nameEn: "World Cinema Passport",
      nameKa: "მსოფლიო კინოს პასპორტი",
      descriptionEn: "Explored films from at least 5 different countries.",
      descriptionKa: "ნანახი ფილმები მინიმუმ 5 სხვადასხვა ქვეყნიდან.",
      earned: input.distinctCountries >= 5,
      progress: Math.min(5, input.distinctCountries),
      target: 5,
    },
    {
      code: "LARGE_FORMAT_DEVOTEE",
      nameEn: "Large-Format Devotee",
      nameKa: "დიდი ეკრანის მოყვარული",
      descriptionEn: "Logged 3 IMAX or Dolby theatrical visits.",
      descriptionKa: "3 IMAX ან Dolby კინოვიზიტი დღიურში.",
      earned: input.imaxVisitsCount >= 3,
      progress: Math.min(3, input.imaxVisitsCount),
      target: 3,
    },
    {
      code: "FILM_CLUB_MEMBER",
      nameEn: "Film Club Regular",
      nameKa: "კინოკლუბის წევრი",
      descriptionEn: "Joined or founded a CineBridge Film Club.",
      descriptionKa: "შემოუერთდი ან დააარსე კინოკლუბი.",
      earned: input.clubsJoinedCount >= 1,
      progress: Math.min(1, input.clubsJoinedCount),
      target: 1,
    },
  ];

  return {
    optInNonSpammy: true,
    currentMonthlyStreak: input.distinctActiveMonths,
    earnedCount: badges.filter((b) => b.earned).length,
    badges,
  };
}
