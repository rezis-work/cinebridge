import { z } from "zod";
import { VisibilitySchema } from "./auth.js";

export const ScreeningFormatSchema = z.enum([
  "TWO_D",
  "THREE_D",
  "IMAX",
  "DOLBY",
  "FOUR_DX",
  "OTHER",
]);

export const VisitMediaKindSchema = z.enum(["PHOTO", "TICKET", "SNACK", "SELFIE"]);

export const CreateCinemaRequestSchema = z.object({
  name: z.string().trim().min(1).max(160),
  city: z.string().trim().min(1).max(100),
  countryCode: z.string().trim().length(2),
  address: z.string().max(300).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

export const SearchCinemasQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  countryCode: z.string().trim().length(2).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const CreateCinemaVisitRequestSchema = z.object({
  titleId: z.string().uuid(),
  cinemaId: z.string().uuid().nullable().optional(),
  screeningId: z.string().uuid().nullable().optional(),
  manualCinemaName: z.string().trim().min(1).max(160).nullable().optional(),
  city: z.string().trim().min(1).max(100).nullable().optional(),
  countryCode: z.string().trim().length(2).nullable().optional(),
  visitedAt: z.string().datetime(),
  timezone: z.string().trim().min(1).max(64).default("UTC"),
  auditorium: z.string().trim().max(80).nullable().optional(),
  seat: z.string().trim().max(40).nullable().optional(),
  format: ScreeningFormatSchema.default("TWO_D"),
  ticketPriceMinor: z.number().int().min(0).max(10_000_000).nullable().optional(),
  currencyCode: z.string().trim().length(3).nullable().optional(),
  occasion: z.string().trim().max(120).nullable().optional(),
  personalRating: z
    .number()
    .min(0.5)
    .max(5.0)
    .refine((v) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-9, {
      message: "Rating must be in 0.5 increments",
    })
    .nullable()
    .optional(),
  story: z.string().max(4000).nullable().optional(),
  privateNotes: z.string().max(4000).nullable().optional(),
  privateTags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  visibility: VisibilitySchema.default("PRIVATE"),
  shareSpending: z.boolean().default(false),
  shareLocation: z.boolean().default(false),
  companionNames: z.array(z.string().trim().min(1).max(80)).max(15).optional(),
  collectionIds: z.array(z.string().uuid()).max(20).optional(),
});

export const UpdateCinemaVisitRequestSchema = z.object({
  cinemaId: z.string().uuid().nullable().optional(),
  manualCinemaName: z.string().trim().min(1).max(160).nullable().optional(),
  city: z.string().trim().min(1).max(100).nullable().optional(),
  countryCode: z.string().trim().length(2).nullable().optional(),
  visitedAt: z.string().datetime().optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  auditorium: z.string().trim().max(80).nullable().optional(),
  seat: z.string().trim().max(40).nullable().optional(),
  format: ScreeningFormatSchema.optional(),
  ticketPriceMinor: z.number().int().min(0).max(10_000_000).nullable().optional(),
  currencyCode: z.string().trim().length(3).nullable().optional(),
  occasion: z.string().trim().max(120).nullable().optional(),
  personalRating: z
    .number()
    .min(0.5)
    .max(5.0)
    .refine((v) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-9, {
      message: "Rating must be in 0.5 increments",
    })
    .nullable()
    .optional(),
  story: z.string().max(4000).nullable().optional(),
  privateNotes: z.string().max(4000).nullable().optional(),
  privateTags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  visibility: VisibilitySchema.optional(),
  shareSpending: z.boolean().optional(),
  shareLocation: z.boolean().optional(),
});

export const ListCinemaVisitsQuerySchema = z.object({
  titleId: z.string().uuid().optional(),
  cinemaId: z.string().uuid().optional(),
  format: ScreeningFormatSchema.optional(),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const RedactionBoxSchema = z.object({
  xRatio: z.number().min(0).max(1),
  yRatio: z.number().min(0).max(1),
  widthRatio: z.number().min(0.01).max(1),
  heightRatio: z.number().min(0.01).max(1),
});

export const UploadVisitMediaRequestSchema = z.object({
  kind: VisitMediaKindSchema,
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  dataBase64: z.string().min(16),
  caption: z.string().max(500).nullable().optional(),
  isCover: z.boolean().optional(),
  approvedForPublicCover: z.boolean().optional(),
  redactTicket: z.boolean().optional(),
  redactionBoxes: z.array(RedactionBoxSchema).max(10).optional(),
});

export const UpdateVisitMediaRequestSchema = z.object({
  caption: z.string().max(500).nullable().optional(),
  isCover: z.boolean().optional(),
  approvedForPublicCover: z.boolean().optional(),
});

export const InviteVisitCompanionRequestSchema = z
  .object({
    userId: z.string().uuid().optional(),
    username: z.string().trim().min(3).max(30).optional(),
  })
  .refine((d) => Boolean(d.userId || d.username), {
    message: "Either userId or username is required",
  });

export const RespondVisitInviteRequestSchema = z.object({
  accept: z.boolean(),
  linkedVisitId: z.string().uuid().nullable().optional(),
});

export type ScreeningFormatInput = z.infer<typeof ScreeningFormatSchema>;
export type CreateCinemaVisitRequest = z.input<typeof CreateCinemaVisitRequestSchema>;
export type UploadVisitMediaRequest = z.input<typeof UploadVisitMediaRequestSchema>;
