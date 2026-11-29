import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type { CommunityRepository } from "@cinebridge/application";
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
import type { InMemoryUserRepository } from "./in-memory.js";

@injectable()
export class InMemoryCommunityRepository implements CommunityRepository {
  public readonly clubs = new Map<string, Omit<Club, "memberCount" | "viewerRole">>();
  public readonly clubMembers = new Map<string, ClubMember[]>();
  public readonly discussions = new Map<string, ClubDiscussion[]>();
  public readonly outings = new Map<string, Omit<Outing, "members" | "polls">>();
  public readonly outingMembers = new Map<string, OutingMember[]>();
  public readonly outingPolls = new Map<
    string,
    Array<{
      id: string;
      outingId: string;
      question: string;
      kind: OutingPollKind;
      options: string[];
      isClosed: boolean;
      closesAt: Date | null;
      createdAt: Date;
      votes: Map<string, number>;
    }>
  >();

  constructor(private readonly userRepo: InMemoryUserRepository) {}

  private hydrateClub(clubId: string, viewerUserId: string | null): Club | null {
    const base = this.clubs.get(clubId);
    if (!base) return null;
    const members = (this.clubMembers.get(clubId) ?? []).filter((m) => m.status === "ACTIVE");
    const viewer = viewerUserId ? members.find((m) => m.userId === viewerUserId) : undefined;
    return {
      ...base,
      memberCount: members.length,
      viewerRole: viewer?.role ?? null,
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
    const id = randomUUID();
    this.clubs.set(id, { id, ...input, isArchived: false, createdAt: now, updatedAt: now });
    this.clubMembers.set(id, [
      {
        id: randomUUID(),
        clubId: id,
        userId: input.ownerId,
        role: "OWNER",
        status: "ACTIVE",
        joinedAt: now,
      },
    ]);
    this.discussions.set(id, []);
    return this.hydrateClub(id, input.ownerId)!;
  }

  async findClubById(clubId: string, viewerUserId: string | null): Promise<Club | null> {
    return this.hydrateClub(clubId, viewerUserId);
  }

  async listVisibleClubs(viewerUserId: string | null, limit: number): Promise<Club[]> {
    const out: Club[] = [];
    for (const id of this.clubs.keys()) {
      const club = this.hydrateClub(id, viewerUserId);
      if (!club || club.isArchived) continue;
      if (club.visibility === "PUBLIC" || club.viewerRole !== null) {
        out.push(club);
      }
    }
    return out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
  }

  async listClubMembers(
    clubId: string,
    limit = 12,
  ): Promise<Array<{ userId: string; username: string; displayName: string }>> {
    const members = (this.clubMembers.get(clubId) ?? [])
      .filter((m) => m.status === "ACTIVE")
      .slice(0, limit);
    const out: Array<{ userId: string; username: string; displayName: string }> = [];
    for (const m of members) {
      const acc = await this.userRepo.findAccountById(m.userId);
      out.push({
        userId: m.userId,
        username: acc?.profile.username ?? m.username ?? "member",
        displayName: acc?.profile.displayName ?? m.displayName ?? "Member",
      });
    }
    return out;
  }

  async getClubMember(clubId: string, userId: string): Promise<ClubMember | null> {
    return (this.clubMembers.get(clubId) ?? []).find((m) => m.userId === userId) ?? null;
  }

  async upsertClubMember(
    clubId: string,
    userId: string,
    role: ClubMemberRole,
    now: Date,
  ): Promise<ClubMember> {
    const list = this.clubMembers.get(clubId) ?? [];
    const existing = list.find((m) => m.userId === userId);
    if (existing) {
      existing.role = role;
      existing.status = "ACTIVE";
      return existing;
    }
    const created: ClubMember = {
      id: randomUUID(),
      clubId,
      userId,
      role,
      status: "ACTIVE",
      joinedAt: now,
    };
    list.push(created);
    this.clubMembers.set(clubId, list);
    return created;
  }

  async removeClubMember(clubId: string, userId: string): Promise<boolean> {
    const list = this.clubMembers.get(clubId) ?? [];
    const idx = list.findIndex((m) => m.userId === userId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    return true;
  }

  async countUserClubs(userId: string): Promise<number> {
    let count = 0;
    for (const list of this.clubMembers.values()) {
      if (list.some((m) => m.userId === userId && m.status === "ACTIVE")) count += 1;
    }
    return count;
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
    const acc = await this.userRepo.findAccountById(input.authorId);
    const rec: ClubDiscussion = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      author: acc
        ? {
            userId: acc.user.id,
            username: acc.profile.username,
            displayName: acc.profile.displayName,
          }
        : undefined,
    };
    const list = this.discussions.get(input.clubId) ?? [];
    list.unshift(rec);
    this.discussions.set(input.clubId, list);
    return rec;
  }

  async listClubDiscussions(clubId: string, limit: number): Promise<ClubDiscussion[]> {
    return (this.discussions.get(clubId) ?? []).slice(0, limit);
  }

  private hydratePoll(
    poll: {
      id: string;
      outingId: string;
      question: string;
      kind: OutingPollKind;
      options: string[];
      isClosed: boolean;
      closesAt: Date | null;
      createdAt: Date;
      votes: Map<string, number>;
    },
    viewerUserId: string | null,
  ): OutingPoll {
    const counts = new Map<number, number>();
    for (const idx of poll.votes.values()) {
      counts.set(idx, (counts.get(idx) ?? 0) + 1);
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
      viewerVoteIndex: viewerUserId ? (poll.votes.get(viewerUserId) ?? null) : null,
      isClosed: poll.isClosed,
      closesAt: poll.closesAt,
      createdAt: poll.createdAt,
    };
  }

  private hydrateOuting(outingId: string, viewerUserId: string | null): Outing | null {
    const base = this.outings.get(outingId);
    if (!base) return null;
    return {
      ...base,
      members: [...(this.outingMembers.get(outingId) ?? [])],
      polls: (this.outingPolls.get(outingId) ?? []).map((p) => this.hydratePoll(p, viewerUserId)),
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
    const id = randomUUID();
    this.outings.set(id, {
      id,
      ...input,
      confirmedDate: null,
      confirmedVenue: null,
      status: "PLANNING",
      createdAt: now,
      updatedAt: now,
    });
    this.outingMembers.set(id, [
      {
        id: randomUUID(),
        outingId: id,
        userId: input.hostUserId,
        rsvpStatus: "GOING",
        loggedVisitId: null,
        updatedAt: now,
      },
    ]);
    this.outingPolls.set(id, []);
    return this.hydrateOuting(id, input.hostUserId)!;
  }

  async findOutingById(outingId: string, viewerUserId: string | null): Promise<Outing | null> {
    return this.hydrateOuting(outingId, viewerUserId);
  }

  async listOutingsForUser(userId: string, limit: number): Promise<Outing[]> {
    const out: Outing[] = [];
    for (const id of this.outings.keys()) {
      const o = this.hydrateOuting(id, userId);
      if (!o) continue;
      if (o.hostUserId === userId || o.members.some((m) => m.userId === userId)) {
        out.push(o);
      }
    }
    return out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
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
    const list = this.outingMembers.get(input.outingId) ?? [];
    const existing = list.find((m) => m.userId === input.userId);
    if (existing) {
      existing.rsvpStatus = input.rsvpStatus;
      existing.loggedVisitId = input.loggedVisitId;
      existing.updatedAt = now;
      return existing;
    }
    const created: OutingMember = { id: randomUUID(), ...input, updatedAt: now };
    list.push(created);
    this.outingMembers.set(input.outingId, list);
    return created;
  }

  async confirmOuting(
    outingId: string,
    input: { confirmedDate: Date; confirmedVenue: string },
    now: Date,
  ): Promise<Outing> {
    const base = this.outings.get(outingId);
    if (!base) throw new Error("Outing not found");
    base.confirmedDate = input.confirmedDate;
    base.confirmedVenue = input.confirmedVenue;
    base.status = "CONFIRMED";
    base.updatedAt = now;
    return this.hydrateOuting(outingId, base.hostUserId)!;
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
    const poll = {
      id: randomUUID(),
      ...input,
      isClosed: false,
      createdAt: now,
      votes: new Map<string, number>(),
    };
    const list = this.outingPolls.get(input.outingId) ?? [];
    list.push(poll);
    this.outingPolls.set(input.outingId, list);
    return this.hydratePoll(poll, null);
  }

  async castOutingPollVote(input: {
    outingId: string;
    pollId: string;
    userId: string;
    optionIndex: number;
  }): Promise<OutingPoll> {
    const poll = (this.outingPolls.get(input.outingId) ?? []).find((p) => p.id === input.pollId);
    if (!poll) throw new Error("Poll not found");
    poll.votes.set(input.userId, input.optionIndex);
    return this.hydratePoll(poll, input.userId);
  }
}
