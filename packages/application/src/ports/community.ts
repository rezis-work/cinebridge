import type {
  Club,
  ClubDiscussion,
  ClubMember,
  ClubMemberRole,
  ClubVisibility,
  Outing,
  OutingLegalWatchMode,
  OutingMember,
  OutingPoll,
  OutingPollKind,
  OutingRsvpStatus,
} from "@cinebridge/domain";

export interface SearchEngineDocument {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  genres: string[];
  originCountries: string[];
  popularityScore: number;
}

/**
 * Scale-out Search Engine abstraction (Spec Page 12):
 * Allows graduating seamlessly from PostgreSQL FTS + pg_trgm to Typesense or OpenSearch
 * without touching business logic when catalog/query volume warrants it.
 */
export interface SearchEngineProvider {
  readonly engineName: "postgres-fts" | "typesense" | "opensearch";
  indexDocuments(docs: SearchEngineDocument[]): Promise<{ indexed: number }>;
  searchTitleIds(params: {
    query: string;
    type?: "MOVIE" | "SERIES";
    genre?: string;
    limit: number;
  }): Promise<{ titleIds: string[]; totalEstimate: number }>;
}

export interface CommunityRepository {
  createClub(
    input: {
      ownerId: string;
      name: string;
      slug: string;
      description: string | null;
      visibility: ClubVisibility;
      focusGenres: string[];
    },
    now: Date,
  ): Promise<Club>;
  findClubById(clubId: string, viewerUserId: string | null): Promise<Club | null>;
  listVisibleClubs(viewerUserId: string | null, limit: number): Promise<Club[]>;
  listClubMembers?(
    clubId: string,
    limit?: number,
  ): Promise<Array<{ userId: string; username: string; displayName: string }>>;
  getClubMember(clubId: string, userId: string): Promise<ClubMember | null>;
  upsertClubMember(
    clubId: string,
    userId: string,
    role: ClubMemberRole,
    now: Date,
  ): Promise<ClubMember>;
  removeClubMember(clubId: string, userId: string): Promise<boolean>;
  countUserClubs(userId: string): Promise<number>;

  createClubDiscussion(
    input: {
      clubId: string;
      authorId: string;
      titleId: string | null;
      topic: string;
      body: string;
      scheduledFor: Date | null;
      containsSpoilers: boolean;
    },
    now: Date,
  ): Promise<ClubDiscussion>;
  listClubDiscussions(clubId: string, limit: number): Promise<ClubDiscussion[]>;

  createOuting(
    input: {
      clubId: string | null;
      hostUserId: string;
      titleId: string | null;
      name: string;
      description: string | null;
      venueShortlist: string[];
      proposedDates: string[];
      legalWatchMode: OutingLegalWatchMode;
    },
    now: Date,
  ): Promise<Outing>;
  findOutingById(outingId: string, viewerUserId: string | null): Promise<Outing | null>;
  listOutingsForUser(userId: string, limit: number): Promise<Outing[]>;
  upsertOutingRsvp(
    input: {
      outingId: string;
      userId: string;
      rsvpStatus: OutingRsvpStatus;
      loggedVisitId: string | null;
    },
    now: Date,
  ): Promise<OutingMember>;
  confirmOuting(
    outingId: string,
    input: { confirmedDate: Date; confirmedVenue: string },
    now: Date,
  ): Promise<Outing>;

  createOutingPoll(
    input: {
      outingId: string;
      question: string;
      kind: OutingPollKind;
      options: string[];
      closesAt: Date | null;
    },
    now: Date,
  ): Promise<OutingPoll>;
  castOutingPollVote(
    input: {
      outingId: string;
      pollId: string;
      userId: string;
      optionIndex: number;
    },
    now: Date,
  ): Promise<OutingPoll>;
}
