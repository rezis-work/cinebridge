import { describe, expect, it } from "vitest";
import {
  evaluateVisitAccess,
  isMediaSafeForPublicProjection,
  projectPublicVisitCard,
  type CinemaVisitDetail,
  type VisitMedia,
} from "./index.js";

describe("Cinema Visit Diary privacy & projection policies", () => {
  const now = new Date("2026-11-24T19:00:00.000Z");

  const unredactedTicket: VisitMedia = {
    id: "media-ticket",
    visitId: "visit-1",
    userId: "owner-1",
    kind: "TICKET",
    originalStorageKey: "private/owner-1/visit-1/ticket-orig.jpg",
    sanitizedStorageKey: "private/owner-1/visit-1/ticket-san.jpg",
    thumbnailStorageKey: null,
    mimeType: "image/jpeg",
    sizeBytes: 50000,
    width: 800,
    height: 1200,
    exifStripped: true,
    malwareScanStatus: "CLEAN",
    redactionStatus: "PENDING",
    approvedForPublicCover: true,
    isCover: true,
    caption: "Ticket with QR code",
    createdAt: now,
  };

  const approvedPhoto: VisitMedia = {
    id: "media-photo",
    visitId: "visit-1",
    userId: "owner-1",
    kind: "PHOTO",
    originalStorageKey: "private/owner-1/visit-1/photo-orig.jpg",
    sanitizedStorageKey: "private/owner-1/visit-1/photo-san.jpg",
    thumbnailStorageKey: "private/owner-1/visit-1/photo-thumb.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 120000,
    width: 1200,
    height: 900,
    exifStripped: true,
    malwareScanStatus: "CLEAN",
    redactionStatus: "NOT_REQUIRED",
    approvedForPublicCover: true,
    isCover: false,
    caption: "Popcorn before Dune",
    createdAt: now,
  };

  it("blocks unredacted ticket media even if marked approvedForPublicCover", () => {
    expect(isMediaSafeForPublicProjection(unredactedTicket)).toBe(false);
    expect(isMediaSafeForPublicProjection(approvedPhoto)).toBe(true);
    expect(
      isMediaSafeForPublicProjection({ ...unredactedTicket, redactionStatus: "REDACTED" }),
    ).toBe(true);
    expect(
      isMediaSafeForPublicProjection({ ...approvedPhoto, malwareScanStatus: "QUARANTINED" }),
    ).toBe(false);
    expect(isMediaSafeForPublicProjection({ ...approvedPhoto, exifStripped: false })).toBe(false);
  });

  it("projects public visit card without leaking seat, spending, private notes, unredacted tickets, or unconsented companions", () => {
    const visit: CinemaVisitDetail = {
      id: "visit-1",
      userId: "owner-1",
      titleId: "title-dune",
      cinemaId: null,
      screeningId: null,
      manualCinemaName: "Cavea Galleria Tbilisi",
      city: "Tbilisi",
      countryCode: "GE",
      visitedAt: now,
      timezone: "Asia/Tbilisi",
      auditorium: "Hall 4 IMAX",
      seat: "Row H, Seat 12",
      format: "IMAX",
      ticketPriceMinor: 2800,
      currencyCode: "GEL",
      occasion: "Saturday night",
      personalRating: 4.5,
      story: "Incredible sound design!",
      privateNotes: "Paid with company card, sat next to loud talker",
      privateTags: ["date-night", "expensive"],
      visibility: "PUBLIC",
      shareSpending: false,
      shareLocation: false,
      createdAt: now,
      updatedAt: now,
      title: null,
      cinema: null,
      media: [unredactedTicket, approvedPhoto],
      companions: [
        {
          id: "c1",
          visitId: "visit-1",
          userId: "friend-consented",
          displayName: "Nino",
          consentStatus: "ACCEPTED",
          linkedVisitId: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "c2",
          visitId: "visit-1",
          userId: "friend-pending",
          displayName: "Dato",
          consentStatus: "PENDING",
          linkedVisitId: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      invites: [],
    };

    const card = projectPublicVisitCard(
      visit,
      new Map([
        ["media-ticket", "https://signed/ticket"],
        ["media-photo", "https://signed/photo"],
      ]),
    );

    expect(card.personalRating).toBe(4.5);
    expect(card.approvedCoverMediaId).toBe("media-photo");
    expect(card.approvedCoverUrl).toBe("https://signed/photo");
    expect(card.cinemaName).toBeNull(); // shareLocation is false!
    expect(card.city).toBeNull();
    expect(card.consentedCompanions).toEqual([{ userId: "friend-consented", displayName: "Nino" }]);

    // Verify private fields do NOT exist anywhere on the serialized public card
    const rawJson = JSON.stringify(card);
    expect(rawJson).not.toContain("2800");
    expect(rawJson).not.toContain("Row H");
    expect(rawJson).not.toContain("company card");
    expect(rawJson).not.toContain("media-ticket");
    expect(rawJson).not.toContain("Dato");
  });

  it("denies non-owners completely on PRIVATE visits", () => {
    expect(
      evaluateVisitAccess({
        visit: { userId: "owner-1", visibility: "PRIVATE" },
        viewerUserId: "stranger",
      }),
    ).toEqual({ canViewPrivate: false, canViewPublicCard: false, canManage: false });
  });
});
