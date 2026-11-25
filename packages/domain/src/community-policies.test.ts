import { describe, expect, it } from "vitest";
import type { Club } from "./community.js";
import {
  assertClubModerator,
  assertClubReadable,
  assertLegalOutingMode,
  computeUserMilestones,
} from "./community-policies.js";

describe("Phase 10 Community Clubs, Outings & Milestones Policies", () => {
  it("enforces anti-IDOR privacy on private clubs and moderator role checks", () => {
    const privateClub: Club = {
      id: "club-1",
      name: "Tbilisi Late Night Noir",
      slug: "tbilisi-late-night-noir",
      description: null,
      ownerId: "u1",
      visibility: "PRIVATE",
      focusGenres: ["Noir"],
      isArchived: false,
      memberCount: 3,
      viewerRole: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    expect(() => assertClubReadable(privateClub, null)).toThrow(/not found/i);
    expect(() => assertClubReadable(privateClub, "MEMBER")).not.toThrow();
    expect(() => assertClubModerator("MEMBER")).toThrow(/owners or moderators/i);
    expect(() => assertClubModerator("OWNER")).not.toThrow();
  });

  it("validates strictly legal viewing modes for group outings", () => {
    expect(assertLegalOutingMode("IN_THEATER")).toBe("IN_THEATER");
    expect(assertLegalOutingMode("WATCH_PARTY_SYNC_ONLY")).toBe("WATCH_PARTY_SYNC_ONLY");
    expect(() => assertLegalOutingMode("PIRATED_STREAM")).toThrow(/legal viewing mode/i);
  });

  it("computes bilingual (EN + KA) non-spammy milestone badges from verified stats", () => {
    const summary = computeUserMilestones({
      watchedCount: 12,
      distinctCountries: 6,
      cinemaVisitsCount: 2,
      imaxVisitsCount: 1,
      clubsJoinedCount: 1,
      distinctActiveMonths: 4,
    });

    expect(summary.optInNonSpammy).toBe(true);
    expect(summary.earnedCount).toBe(4);
    expect(summary.badges.every((b) => b.nameEn.length > 0 && b.nameKa.length > 0)).toBe(true);
  });
});
