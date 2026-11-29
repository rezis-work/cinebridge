import { inject, injectable } from "inversify";
import type { PrismaClient } from "@prisma/client";
import type { CommunityRepository } from "@cinebridge/application";
import type {
  Club,
  ClubDiscussion,
  ClubMember,
  ClubMemberRole,
  ClubVisibility,
  CommunityTitlePreview,
  Outing,
  OutingLegalWatchMode,
  OutingMember,
  OutingPoll,
  OutingPollKind,
  OutingRsvpStatus,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

const TITLE_PREVIEW_SELECT = {
  id: true,
  canonicalTitle: true,
  releaseYear: true,
  mediaAssets: {
    where: { kind: "POSTER" as const },
    take: 1,
    select: { sourceUrl: true },
  },
};

function mapTitlePreview(
  row?: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    mediaAssets: Array<{ sourceUrl: string }>;
  } | null,
): CommunityTitlePreview | null {
  if (!row) return null;
  return {
    id: row.id,
    canonicalTitle: row.canonicalTitle,
    releaseYear: row.releaseYear,
    posterUrl: row.mediaAssets[0]?.sourceUrl ?? null,
  };
}

@injectable()
export class PrismaCommunityRepository implements CommunityRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  private mapClub(
    row: {
      id: string;
      name: string;
      slug: string;
      description: string | null;
      ownerId: string;
      visibility: ClubVisibility;
      focusGenres: string[];
      isArchived: boolean;
      createdAt: Date;
      updatedAt: Date;
      _count: { members: number; discussions?: number; outings?: number };
      members?: Array<{ userId: string; role: ClubMemberRole }>;
    },
    viewerUserId: string | null,
  ): Club {
    const viewerMembership = viewerUserId
      ? row.members?.find((m) => m.userId === viewerUserId)
      : undefined;
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      ownerId: row.ownerId,
      visibility: row.visibility,
      focusGenres: row.focusGenres,
      isArchived: row.isArchived,
      memberCount: row._count.members,
      discussionCount: row._count.discussions ?? 0,
      outingCount: row._count.outings ?? 0,
      viewerRole: viewerMembership?.role ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async createClub(
    input: {
      ownerId: string;
      name: string;
      slug: string;
      description: string | null;
      visibility: ClubVisibility;
      focusGenres: string[];
    },
    now: Date,
  ): Promise<Club> {
    const row = await this.prisma.club.create({
      data: {
        ...input,
        createdAt: now,
        updatedAt: now,
        members: {
          create: { userId: input.ownerId, role: "OWNER", status: "ACTIVE", joinedAt: now },
        },
      },
      include: {
        _count: { select: { members: true, discussions: true, outings: true } },
        members: { where: { userId: input.ownerId }, select: { userId: true, role: true } },
      },
    });
    return this.mapClub(row, input.ownerId);
  }

  async findClubById(clubId: string, viewerUserId: string | null): Promise<Club | null> {
    const row = await this.prisma.club.findUnique({
      where: { id: clubId },
      include: {
        _count: { select: { members: true, discussions: true, outings: true } },
        ...(viewerUserId
          ? { members: { where: { userId: viewerUserId }, select: { userId: true, role: true } } }
          : {}),
      },
    });
    return row ? this.mapClub(row, viewerUserId) : null;
  }

  async listVisibleClubs(viewerUserId: string | null, limit: number): Promise<Club[]> {
    const rows = await this.prisma.club.findMany({
      where: {
        isArchived: false,
        ...(viewerUserId
          ? {
              OR: [
                { visibility: "PUBLIC" },
                { members: { some: { userId: viewerUserId, status: "ACTIVE" } } },
              ],
            }
          : { visibility: "PUBLIC" }),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        _count: { select: { members: true, discussions: true, outings: true } },
        ...(viewerUserId
          ? { members: { where: { userId: viewerUserId }, select: { userId: true, role: true } } }
          : {}),
      },
    });
    return rows.map((r) => this.mapClub(r, viewerUserId));
  }

  async listClubMembers(
    clubId: string,
    limit = 12,
  ): Promise<Array<{ userId: string; username: string; displayName: string }>> {
    const rows = await this.prisma.clubMember.findMany({
      where: { clubId, status: "ACTIVE" },
      take: limit,
      orderBy: { joinedAt: "asc" },
      include: { user: { include: { profile: true } } },
    });
    return rows.map((r) => ({
      userId: r.userId,
      username: r.user.profile?.username ?? r.user.email.split("@")[0] ?? "member",
      displayName: r.user.profile?.displayName ?? r.user.profile?.username ?? "Member",
    }));
  }

  async getClubMember(clubId: string, userId: string): Promise<ClubMember | null> {
    const row = await this.prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId } },
      include: { user: { include: { profile: true } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      clubId: row.clubId,
      userId: row.userId,
      role: row.role,
      status: row.status,
      username: row.user.profile?.username,
      displayName: row.user.profile?.displayName,
      joinedAt: row.joinedAt,
    };
  }

  async upsertClubMember(
    clubId: string,
    userId: string,
    role: ClubMemberRole,
    now: Date,
  ): Promise<ClubMember> {
    const row = await this.prisma.clubMember.upsert({
      where: { clubId_userId: { clubId, userId } },
      create: { clubId, userId, role, status: "ACTIVE", joinedAt: now },
      update: { role, status: "ACTIVE" },
    });
    return row;
  }

  async removeClubMember(clubId: string, userId: string): Promise<boolean> {
    const res = await this.prisma.clubMember.deleteMany({ where: { clubId, userId } });
    return res.count > 0;
  }

  async countUserClubs(userId: string): Promise<number> {
    return this.prisma.clubMember.count({ where: { userId, status: "ACTIVE" } });
  }

  async createClubDiscussion(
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
  ): Promise<ClubDiscussion> {
    const row = await this.prisma.clubDiscussion.create({
      data: { ...input, createdAt: now },
      include: {
        author: { include: { profile: true } },
        title: { select: TITLE_PREVIEW_SELECT },
      },
    });
    return {
      id: row.id,
      clubId: row.clubId,
      authorId: row.authorId,
      titleId: row.titleId,
      topic: row.topic,
      body: row.body,
      scheduledFor: row.scheduledFor,
      containsSpoilers: row.containsSpoilers,
      createdAt: row.createdAt,
      title: mapTitlePreview(row.title),
      author: row.author.profile
        ? {
            userId: row.authorId,
            username: row.author.profile.username,
            displayName: row.author.profile.displayName,
          }
        : undefined,
    };
  }

  async listClubDiscussions(clubId: string, limit: number): Promise<ClubDiscussion[]> {
    const rows = await this.prisma.clubDiscussion.findMany({
      where: { clubId },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        author: { include: { profile: true } },
        title: { select: TITLE_PREVIEW_SELECT },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      clubId: row.clubId,
      authorId: row.authorId,
      titleId: row.titleId,
      topic: row.topic,
      body: row.body,
      scheduledFor: row.scheduledFor,
      containsSpoilers: row.containsSpoilers,
      createdAt: row.createdAt,
      title: mapTitlePreview(row.title),
      author: row.author.profile
        ? {
            userId: row.authorId,
            username: row.author.profile.username,
            displayName: row.author.profile.displayName,
          }
        : undefined,
    }));
  }

  private mapPoll(
    poll: {
      id: string;
      outingId: string;
      question: string;
      kind: OutingPollKind;
      options: string[];
      isClosed: boolean;
      closesAt: Date | null;
      createdAt: Date;
      votes: Array<{ userId: string; optionIndex: number }>;
    },
    viewerUserId: string | null,
  ): OutingPoll {
    const counts = new Map<number, number>();
    let viewerVoteIndex: number | null = null;
    for (const v of poll.votes) {
      counts.set(v.optionIndex, (counts.get(v.optionIndex) ?? 0) + 1);
      if (viewerUserId && v.userId === viewerUserId) {
        viewerVoteIndex = v.optionIndex;
      }
    }
    return {
      id: poll.id,
      outingId: poll.outingId,
      question: poll.question,
      kind: poll.kind,
      options: poll.options.map((label, index) => ({
        index,
        label,
        votes: counts.get(index) ?? 0,
      })),
      viewerVoteIndex,
      isClosed: poll.isClosed,
      closesAt: poll.closesAt,
      createdAt: poll.createdAt,
    };
  }

  private mapOuting(
    row: {
      id: string;
      clubId: string | null;
      club?: { name: string } | null;
      hostUserId: string;
      host?: { profile: { username: string; displayName: string } | null } | null;
      titleId: string | null;
      title?: {
        id: string;
        canonicalTitle: string;
        releaseYear: number | null;
        mediaAssets: Array<{ sourceUrl: string }>;
      } | null;
      name: string;
      description: string | null;
      venueShortlist: string[];
      proposedDates: string[];
      confirmedDate: Date | null;
      confirmedVenue: string | null;
      legalWatchMode: OutingLegalWatchMode;
      status: Outing["status"];
      createdAt: Date;
      updatedAt: Date;
      members: Array<{
        id: string;
        outingId: string;
        userId: string;
        rsvpStatus: OutingRsvpStatus;
        loggedVisitId: string | null;
        updatedAt: Date;
        user?: { profile: { username: string; displayName: string } | null };
      }>;
      polls: Array<{
        id: string;
        outingId: string;
        question: string;
        kind: OutingPollKind;
        options: string[];
        isClosed: boolean;
        closesAt: Date | null;
        createdAt: Date;
        votes: Array<{ userId: string; optionIndex: number }>;
      }>;
    },
    viewerUserId: string | null,
  ): Outing {
    return {
      id: row.id,
      clubId: row.clubId,
      clubName: row.club?.name ?? null,
      hostUserId: row.hostUserId,
      host: row.host?.profile
        ? {
            userId: row.hostUserId,
            username: row.host.profile.username,
            displayName: row.host.profile.displayName,
          }
        : undefined,
      titleId: row.titleId,
      title: mapTitlePreview(row.title),
      name: row.name,
      description: row.description,
      venueShortlist: row.venueShortlist,
      proposedDates: row.proposedDates,
      confirmedDate: row.confirmedDate,
      confirmedVenue: row.confirmedVenue,
      legalWatchMode: row.legalWatchMode,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      members: row.members.map((m) => ({
        id: m.id,
        outingId: m.outingId,
        userId: m.userId,
        rsvpStatus: m.rsvpStatus,
        loggedVisitId: m.loggedVisitId,
        username: m.user?.profile?.username,
        displayName: m.user?.profile?.displayName,
        updatedAt: m.updatedAt,
      })),
      polls: row.polls.map((p) => this.mapPoll(p, viewerUserId)),
    };
  }

  private get outingInclude() {
    return {
      club: { select: { name: true } },
      host: { include: { profile: true } },
      title: { select: TITLE_PREVIEW_SELECT },
      members: { include: { user: { include: { profile: true } } } },
      polls: { include: { votes: true } },
    };
  }

  async createOuting(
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
  ): Promise<Outing> {
    const row = await this.prisma.outing.create({
      data: {
        ...input,
        createdAt: now,
        updatedAt: now,
        members: {
          create: { userId: input.hostUserId, rsvpStatus: "GOING", updatedAt: now },
        },
      },
      include: this.outingInclude,
    });
    return this.mapOuting(row, input.hostUserId);
  }

  async findOutingById(outingId: string, viewerUserId: string | null): Promise<Outing | null> {
    const row = await this.prisma.outing.findUnique({
      where: { id: outingId },
      include: this.outingInclude,
    });
    return row ? this.mapOuting(row, viewerUserId) : null;
  }

  async listOutingsForUser(userId: string, limit: number): Promise<Outing[]> {
    const rows = await this.prisma.outing.findMany({
      where: {
        OR: [
          { hostUserId: userId },
          { members: { some: { userId } } },
          { club: { members: { some: { userId, status: "ACTIVE" } } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: this.outingInclude,
    });
    return rows.map((r) => this.mapOuting(r, userId));
  }

  async upsertOutingRsvp(
    input: {
      outingId: string;
      userId: string;
      rsvpStatus: OutingRsvpStatus;
      loggedVisitId: string | null;
    },
    now: Date,
  ): Promise<OutingMember> {
    return this.prisma.outingMember.upsert({
      where: { outingId_userId: { outingId: input.outingId, userId: input.userId } },
      create: { ...input, updatedAt: now },
      update: {
        rsvpStatus: input.rsvpStatus,
        loggedVisitId: input.loggedVisitId,
        updatedAt: now,
      },
    });
  }

  async confirmOuting(
    outingId: string,
    input: { confirmedDate: Date; confirmedVenue: string },
    now: Date,
  ): Promise<Outing> {
    const row = await this.prisma.outing.update({
      where: { id: outingId },
      data: {
        confirmedDate: input.confirmedDate,
        confirmedVenue: input.confirmedVenue,
        status: "CONFIRMED",
        updatedAt: now,
      },
      include: this.outingInclude,
    });
    return this.mapOuting(row, row.hostUserId);
  }

  async createOutingPoll(
    input: {
      outingId: string;
      question: string;
      kind: OutingPollKind;
      options: string[];
      closesAt: Date | null;
    },
    now: Date,
  ): Promise<OutingPoll> {
    const poll = await this.prisma.outingPoll.create({
      data: { ...input, createdAt: now },
      include: { votes: true },
    });
    return this.mapPoll(poll, null);
  }

  async castOutingPollVote(
    input: {
      outingId: string;
      pollId: string;
      userId: string;
      optionIndex: number;
    },
    now: Date,
  ): Promise<OutingPoll> {
    await this.prisma.outingPollVote.upsert({
      where: { pollId_userId: { pollId: input.pollId, userId: input.userId } },
      create: {
        pollId: input.pollId,
        userId: input.userId,
        optionIndex: input.optionIndex,
        createdAt: now,
      },
      update: { optionIndex: input.optionIndex },
    });

    const poll = await this.prisma.outingPoll.findUniqueOrThrow({
      where: { id: input.pollId },
      include: { votes: true },
    });
    return this.mapPoll(poll, input.userId);
  }
}
