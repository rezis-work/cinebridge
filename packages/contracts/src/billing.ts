import { z } from "zod";

export const PlanTierSchema = z.enum(["FREE", "PREMIUM", "DEVELOPER", "BUSINESS"]);

export const CreateCheckoutRequestSchema = z.object({
  tier: z.enum(["PREMIUM", "DEVELOPER"]),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

export const PartnerShowtimesQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
    .optional(),
});

export const InitiatePartnerBookingRequestSchema = z.object({
  cinemaId: z.string().uuid(),
  titleId: z.string().uuid().nullable().optional(),
  partnerProvider: z.string().trim().min(2).max(64).default("cinebridge-partner-pilot"),
  partnerShowtimeId: z.string().trim().min(2).max(128),
  ticketCount: z.number().int().min(1).max(12).default(1),
  seatSummary: z.string().trim().max(120).nullable().optional(),
  totalPriceMinor: z.number().int().min(0).max(10_000_000).nullable().optional(),
  currencyCode: z.string().trim().length(3).default("GEL"),
});

export const PartnerWebhookEventSchema = z.object({
  eventId: z.string().trim().min(4).max(128),
  bookingId: z.string().uuid(),
  status: z.enum(["PENDING_PARTNER", "CONFIRMED", "FAILED", "EXPIRED"]),
  partnerReference: z.string().trim().min(2).max(128).nullable().optional(),
  seatSummary: z.string().trim().max(120).nullable().optional(),
  confirmedAt: z.string().datetime().nullable().optional(),
});
