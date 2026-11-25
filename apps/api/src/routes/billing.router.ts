import { Router, type Request } from "express";
import { z } from "zod";
import type {
  BillingUseCase,
  CinemaPartnerUseCase,
  CommercialReadinessUseCase,
} from "@cinebridge/application";
import {
  CreateCheckoutRequestSchema,
  InitiatePartnerBookingRequestSchema,
  PartnerShowtimesQuerySchema,
  PartnerWebhookEventSchema,
} from "@cinebridge/contracts";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();
const ProviderParamSchema = z.string().trim().min(2).max(64);

type RequestWithRawBody = Request & { rawBody?: string };

export interface BillingPartnersRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  billingUseCase: BillingUseCase;
  cinemaPartnerUseCase: CinemaPartnerUseCase;
  commercialReadinessUseCase: CommercialReadinessUseCase;
}

export function createBillingPartnersRouter(deps: BillingPartnersRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Billing Plans, Subscriptions, Entitlements & Stripe Webhooks
  // ========================================================

  router.get("/v1/billing/plans", (_req, res) => {
    res.status(200).json({ plans: deps.billingUseCase.listPlans() });
  });

  router.get("/v1/billing/me", deps.requireAuth, async (req, res, next) => {
    try {
      const result = await deps.billingUseCase.getMyBilling(req.principal!);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/billing/checkout", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateCheckoutRequestSchema.parse(req.body);
      const session = await deps.billingUseCase.createCheckoutSession(
        req.principal!,
        body,
        req.requestId,
      );
      res.status(200).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/billing/portal", deps.requireAuth, async (req, res, next) => {
    try {
      const portal = await deps.billingUseCase.createBillingPortal(req.principal!);
      res.status(200).json(portal);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/billing/webhooks/stripe", async (req, res, next) => {
    try {
      const rawBody =
        (req as RequestWithRawBody).rawBody ?? JSON.stringify(req.body ?? {});
      const signature = req.header("stripe-signature");
      const result = await deps.billingUseCase.processStripeWebhook(
        rawBody,
        signature,
        req.requestId,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Cinema Partner Pilot (Authorized Showtimes & Verified Bookings)
  // ========================================================

  router.get("/v1/partners/cinemas/:cinemaId/showtimes", async (req, res, next) => {
    try {
      const cinemaId = UuidParamSchema.parse(req.params.cinemaId);
      const { date } = PartnerShowtimesQuerySchema.parse(req.query);
      const data = await deps.cinemaPartnerUseCase.listAuthorizedShowtimes(cinemaId, date);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/partners/bookings", deps.requireAuth, async (req, res, next) => {
    try {
      const items = await deps.cinemaPartnerUseCase.listMyBookings(req.principal!, 30);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/partners/bookings", deps.requireAuth, async (req, res, next) => {
    try {
      const body = InitiatePartnerBookingRequestSchema.parse(req.body);
      const booking = await deps.cinemaPartnerUseCase.initiateBooking(
        req.principal!,
        body,
        req.requestId,
      );
      res.status(201).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/partners/bookings/:id/cancel", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const updated = await deps.cinemaPartnerUseCase.cancelBooking(
        req.principal!,
        id,
        req.requestId,
      );
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/partners/webhooks/:provider", async (req, res, next) => {
    try {
      const provider = ProviderParamSchema.parse(req.params.provider);
      const rawBody =
        (req as RequestWithRawBody).rawBody ?? JSON.stringify(req.body ?? {});
      const signature = req.header("x-partner-signature");
      const payload = PartnerWebhookEventSchema.parse(req.body);

      const result = await deps.cinemaPartnerUseCase.processPartnerWebhook({
        provider,
        rawBody,
        signatureHeader: signature,
        payload,
        requestId: req.requestId,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Admin Commercial Rights Gate Readiness Report
  // ========================================================

  router.get("/v1/admin/commercial-readiness", deps.requireAuth, async (req, res, next) => {
    try {
      const report = await deps.commercialReadinessUseCase.getReadinessReport(req.principal!);
      res.status(200).json(report);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
