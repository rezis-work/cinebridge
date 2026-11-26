export type ClubVisibility = "PUBLIC" | "PRIVATE";
export type ClubMemberRole = "OWNER" | "MODERATOR" | "MEMBER";
export type ClubMemberStatus = "ACTIVE" | "INVITED" | "BANNED";

export type OutingLegalWatchMode =
  | "IN_THEATER"
  | "LICENSED_STREAMING"
  | "WATCH_PARTY_SYNC_ONLY";

export type OutingStatus = "PLANNING" | "CONFIRMED" | "COMPLETED" | "CANCELED";
export type OutingRsvpStatus = "GOING" | "MAYBE" | "DECLINED" | "INVITED";
export type OutingPollKind = "DATE" | "VENUE" | "TITLE";

export interface CommunityTitlePreview {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
}

export interface Club {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  ownerId: string;
  visibility: ClubVisibility;
  focusGenres: string[];
  isArchived: boolean;
  memberCount: number;
  discussionCount?: number;
  outingCount?: number;
  viewerRole: ClubMemberRole | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClubMember {
  id: string;
  clubId: string;
  userId: string;
  role: ClubMemberRole;
  status: ClubMemberStatus;
  username?: string;
  displayName?: string;
  joinedAt: Date;
}

export interface ClubDiscussion {
  id: string;
  clubId: string;
  authorId: string;
  titleId: string | null;
  topic: string;
  body: string;
  scheduledFor: Date | null;
  containsSpoilers: boolean;
  author?: { userId: string; username: string; displayName: string };
  title?: CommunityTitlePreview | null;
  createdAt: Date;
}

export interface OutingPollOptionResult {
  index: number;
  label: string;
  votes: number;
}

export interface OutingPoll {
  id: string;
  outingId: string;
  question: string;
  kind: OutingPollKind;
  options: OutingPollOptionResult[];
  viewerVoteIndex: number | null;
  isClosed: boolean;
  closesAt: Date | null;
  createdAt: Date;
}

export interface OutingMember {
  id: string;
  outingId: string;
  userId: string;
  rsvpStatus: OutingRsvpStatus;
  loggedVisitId: string | null;
  username?: string;
  displayName?: string;
  updatedAt: Date;
}

export interface Outing {
  id: string;
  clubId: string | null;
  clubName?: string | null;
  hostUserId: string;
  host?: { userId: string; username: string; displayName: string };
  titleId: string | null;
  title?: CommunityTitlePreview | null;
  name: string;
  description: string | null;
  venueShortlist: string[];
  proposedDates: string[];
  confirmedDate: Date | null;
  confirmedVenue: string | null;
  legalWatchMode: OutingLegalWatchMode;
  status: OutingStatus;
  members: OutingMember[];
  polls: OutingPoll[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MilestoneBadge {
  code: string;
  nameEn: string;
  nameKa: string;
  descriptionEn: string;
  descriptionKa: string;
  earned: boolean;
  progress: number;
  target: number;
}

export interface UserMilestonesSummary {
  optInNonSpammy: true;
  currentMonthlyStreak: number;
  earnedCount: number;
  badges: MilestoneBadge[];
}
