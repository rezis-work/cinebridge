import { z } from "zod";

export const ClubVisibilitySchema = z.enum(["PUBLIC", "PRIVATE"]);
export const OutingLegalWatchModeSchema = z.enum([
  "IN_THEATER",
  "LICENSED_STREAMING",
  "WATCH_PARTY_SYNC_ONLY",
]);
export const OutingRsvpStatusSchema = z.enum(["GOING", "MAYBE", "DECLINED"]);
export const OutingPollKindSchema = z.enum(["DATE", "VENUE", "TITLE"]);

export const CreateClubRequestSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).nullable().optional(),
  visibility: ClubVisibilitySchema.default("PUBLIC"),
  focusGenres: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
});

export const CreateClubDiscussionRequestSchema = z.object({
  titleId: z.string().uuid().nullable().optional(),
  topic: z.string().trim().min(3).max(160),
  body: z.string().trim().min(3).max(4000),
  scheduledFor: z.string().datetime().nullable().optional(),
  containsSpoilers: z.boolean().default(false),
});

export const CreateOutingRequestSchema = z.object({
  clubId: z.string().uuid().nullable().optional(),
  titleId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1500).nullable().optional(),
  venueShortlist: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
  proposedDates: z.array(z.string().trim().min(4).max(40)).max(6).default([]),
  legalWatchMode: OutingLegalWatchModeSchema.default("IN_THEATER"),
});

export const RsvpOutingRequestSchema = z.object({
  rsvpStatus: OutingRsvpStatusSchema,
  loggedVisitId: z.string().uuid().nullable().optional(),
});

export const ConfirmOutingRequestSchema = z.object({
  confirmedDate: z.string().datetime(),
  confirmedVenue: z.string().trim().min(2).max(160),
});

export const CreateOutingPollRequestSchema = z.object({
  question: z.string().trim().min(3).max(200),
  kind: OutingPollKindSchema,
  options: z.array(z.string().trim().min(1).max(120)).min(2).max(8),
  closesAt: z.string().datetime().nullable().optional(),
});

export const VoteOutingPollRequestSchema = z.object({
  optionIndex: z.number().int().min(0).max(7),
});
