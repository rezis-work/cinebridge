import { randomUUID } from "node:crypto";
import { inject, injectable } from "inversify";
import {
  assertClubReadable,
  assertLegalOutingMode,
  computeUserMilestones,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  slugifyClubName,
  ValidationError,
  type AuthenticatedPrincipal,
  type Club,
  type ClubDiscussion,
  type ClubVisibility,
  type Outing,
  type OutingLegalWatchMode,
  type OutingMember,
  type OutingPoll,
  type OutingPollKind,
  type OutingRsvpStatus,
  type UserMilestonesSummary,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { CommunityRepository } from "../ports/community.js";
import type { DiaryRepository } from "../ports/diary.js";
import type { PersonalLibraryRepository } from "../ports/library.js";
import type { Clock } from "../ports/services.js";

@injectable()
export class CommunityExpansionUseCase {
  constructor(
    @inject(TYPES.CommunityRepository) private readonly communityRepo: CommunityRepository,
    @inject(TYPES.PersonalLibraryRepository) private readonly libraryRepo: PersonalLibraryRepository,
    @inject(TYPES.DiaryRepository) private readonly diaryRepo: DiaryRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  // ========================================================
  // Film Clubs & Scheduled Discussions
  // ========================================================

  async listClubs(viewer: AuthenticatedPrincipal | null, limit = 30): Promise<Club[]> {
    return this.communityRepo.listVisibleClubs(viewer?.userId ?? null, limit);
  }

  async createClub(
    principal: AuthenticatedPrincipal,
    input: {
      name: string;
      description?: string | null;
      visibility: ClubVisibility;
      focusGenres: string[];
    },
  ): Promise<Club> {
    const baseSlug = slugifyClubName(input.name) || "film-club";
    const slug = `${baseSlug}-${randomUUID().slice(0, 6)}`;
    return this.communityRepo.createClub(
      {
        ownerId: principal.userId,
        name: input.name.trim(),
        slug,
        description: input.description ?? null,
        visibility: input.visibility,
        focusGenres: [...new Set(input.focusGenres)],
      },
      this.clock.now(),
    );
  }

  async getClub(clubId: string, viewer: AuthenticatedPrincipal | null): Promise<Club> {
    const club = await this.communityRepo.findClubById(clubId, viewer?.userId ?? null);
    assertClubReadable(club, club?.viewerRole ?? null);
    return club;
  }

  async joinClub(principal: AuthenticatedPrincipal, clubId: string): Promise<Club> {
    const club = await this.communityRepo.findClubById(clubId, principal.userId);
    if (!club || club.isArchived) throw new NotFoundError("Club", clubId);
    if (club.visibility === "PRIVATE" && !club.viewerRole) {
      throw new ForbiddenError("Private film clubs require an invitation to join");
    }
    if (!club.viewerRole) {
      await this.communityRepo.upsertClubMember(clubId, principal.userId, "MEMBER", this.clock.now());
    }
    const refreshed = await this.communityRepo.findClubById(clubId, principal.userId);
    if (!refreshed) throw new NotFoundError("Club", clubId);
    return refreshed;
  }

  async leaveClub(principal: AuthenticatedPrincipal, clubId: string): Promise<void> {
    const club = await this.communityRepo.findClubById(clubId, principal.userId);
    if (!club) throw new NotFoundError("Club", clubId);
    if (club.ownerId === principal.userId) {
      throw new ConflictError("Club owners cannot leave their own club");
    }
    await this.communityRepo.removeClubMember(clubId, principal.userId);
  }

  async listDiscussions(
    clubId: string,
    viewer: AuthenticatedPrincipal | null,
    limit = 30,
  ): Promise<ClubDiscussion[]> {
    const club = await this.communityRepo.findClubById(clubId, viewer?.userId ?? null);
    assertClubReadable(club, club?.viewerRole ?? null);
    return this.communityRepo.listClubDiscussions(clubId, limit);
  }

  async createDiscussion(
    principal: AuthenticatedPrincipal,
    clubId: string,
    input: {
      titleId?: string | null;
      topic: string;
      body: string;
      scheduledFor?: string | null;
      containsSpoilers: boolean;
    },
  ): Promise<ClubDiscussion> {
    const club = await this.communityRepo.findClubById(clubId, principal.userId);
    assertClubReadable(club, club?.viewerRole ?? null);
    if (!club.viewerRole) {
      throw new ForbiddenError("Join this film club before posting discussions");
    }

    return this.communityRepo.createClubDiscussion(
      {
        clubId,
        authorId: principal.userId,
        titleId: input.titleId ?? null,
        topic: input.topic.trim(),
        body: input.body.trim(),
        scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
        containsSpoilers: input.containsSpoilers,
      },
      this.clock.now(),
    );
  }

  // ========================================================
  // Movie Night Outing Planner, Polls & RSVPs
  // ========================================================

  async createOuting(
    principal: AuthenticatedPrincipal,
    input: {
      clubId?: string | null;
      titleId?: string | null;
      name: string;
      description?: string | null;
      venueShortlist: string[];
      proposedDates: string[];
      legalWatchMode: OutingLegalWatchMode;
    },
  ): Promise<Outing> {
    const legalWatchMode = assertLegalOutingMode(input.legalWatchMode);

    if (input.clubId) {
      const club = await this.communityRepo.findClubById(input.clubId, principal.userId);
      assertClubReadable(club, club?.viewerRole ?? null);
      if (!club.viewerRole) {
        throw new ForbiddenError("Only club members can create outings for this club");
      }
    }

    return this.communityRepo.createOuting(
      {
        clubId: input.clubId ?? null,
        hostUserId: principal.userId,
        titleId: input.titleId ?? null,
        name: input.name.trim(),
        description: input.description ?? null,
        venueShortlist: input.venueShortlist,
        proposedDates: input.proposedDates,
        legalWatchMode,
      },
      this.clock.now(),
    );
  }

  async listMyOutings(principal: AuthenticatedPrincipal, limit = 30): Promise<Outing[]> {
    return this.communityRepo.listOutingsForUser(principal.userId, limit);
  }

  async getOuting(principal: AuthenticatedPrincipal, outingId: string): Promise<Outing> {
    const outing = await this.communityRepo.findOutingById(outingId, principal.userId);
    if (!outing) throw new NotFoundError("Outing", outingId);
    return outing;
  }

  async rsvpOuting(
    principal: AuthenticatedPrincipal,
    outingId: string,
    input: { rsvpStatus: OutingRsvpStatus; loggedVisitId?: string | null },
  ): Promise<OutingMember> {
    const outing = await this.communityRepo.findOutingById(outingId, principal.userId);
    if (!outing) throw new NotFoundError("Outing", outingId);

    return this.communityRepo.upsertOutingRsvp(
      {
        outingId,
        userId: principal.userId,
        rsvpStatus: input.rsvpStatus,
        loggedVisitId: input.loggedVisitId ?? null,
      },
      this.clock.now(),
    );
  }

  async confirmOuting(
    principal: AuthenticatedPrincipal,
    outingId: string,
    input: { confirmedDate: string; confirmedVenue: string },
  ): Promise<Outing> {
    const outing = await this.communityRepo.findOutingById(outingId, principal.userId);
    if (!outing) throw new NotFoundError("Outing", outingId);
    if (outing.hostUserId !== principal.userId) {
      throw new ForbiddenError("Only the outing host can confirm date and venue");
    }

    return this.communityRepo.confirmOuting(
      outingId,
      {
        confirmedDate: new Date(input.confirmedDate),
        confirmedVenue: input.confirmedVenue.trim(),
      },
      this.clock.now(),
    );
  }

  async createOutingPoll(
    principal: AuthenticatedPrincipal,
    outingId: string,
    input: { question: string; kind: OutingPollKind; options: string[]; closesAt?: string | null },
  ): Promise<OutingPoll> {
    const outing = await this.communityRepo.findOutingById(outingId, principal.userId);
    if (!outing) throw new NotFoundError("Outing", outingId);
    if (outing.hostUserId !== principal.userId) {
      throw new ForbiddenError("Only the outing host can create polls");
    }

    return this.communityRepo.createOutingPoll(
      {
        outingId,
        question: input.question.trim(),
        kind: input.kind,
        options: input.options.map((o) => o.trim()),
        closesAt: input.closesAt ? new Date(input.closesAt) : null,
      },
      this.clock.now(),
    );
  }

  async voteOutingPoll(
    principal: AuthenticatedPrincipal,
    outingId: string,
    pollId: string,
    optionIndex: number,
  ): Promise<OutingPoll> {
    const outing = await this.communityRepo.findOutingById(outingId, principal.userId);
    if (!outing) throw new NotFoundError("Outing", outingId);
    const poll = outing.polls.find((p) => p.id === pollId);
    if (!poll) throw new NotFoundError("OutingPoll", pollId);
    if (poll.isClosed) throw new ConflictError("This poll is already closed");
    if (optionIndex < 0 || optionIndex >= poll.options.length) {
      throw new ValidationError("optionIndex is out of bounds for this poll");
    }

    return this.communityRepo.castOutingPollVote(
      { outingId, pollId, userId: principal.userId, optionIndex },
      this.clock.now(),
    );
  }

  // ========================================================
  // Optional, Non-Spammy Milestones & Bilingual Badges
  // ========================================================

  async getMyMilestones(principal: AuthenticatedPrincipal): Promise<UserMilestonesSummary> {
    const [watchEntries, visitsPage, clubsJoinedCount] = await Promise.all([
      this.libraryRepo.listAllWatchEntriesForUser(principal.userId),
      this.diaryRepo.listVisitsForUser({ userId: principal.userId, limit: 200 }),
      this.communityRepo.countUserClubs(principal.userId),
    ]);

    const watched = watchEntries.filter((w) => w.status === "WATCHED");
    const countries = new Set<string>();
    const activeMonths = new Set<string>();

    for (const entry of watched) {
      for (const c of entry.title?.originCountries ?? []) {
        countries.add(c);
      }
      if (entry.watchedAt) {
        activeMonths.add(entry.watchedAt.toISOString().slice(0, 7));
      }
    }

    let imaxVisitsCount = 0;
    for (const v of visitsPage.items) {
      if (v.format === "IMAX" || v.format === "DOLBY") {
        imaxVisitsCount += 1;
      }
      activeMonths.add(v.visitedAt.toISOString().slice(0, 7));
    }

    return computeUserMilestones({
      watchedCount: watched.length,
      distinctCountries: countries.size,
      cinemaVisitsCount: visitsPage.items.length,
      imaxVisitsCount,
      clubsJoinedCount,
      distinctActiveMonths: activeMonths.size,
    });
  }
}
