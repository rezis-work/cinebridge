import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { PaymentProvider, VerifiedStripeWebhookEvent } from "@cinebridge/application";
import { UnauthorizedError, type PlanTier, type SubscriptionStatus } from "@cinebridge/domain";

const StripeWebhookSchema = z.object({
  id: z.string().min(4),
  type: z.string().min(1),
  data: z.object({
    object: z.record(z.unknown()),
  }),
});

export function signStripeWebhookPayload(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds: number,
): string {
  const signedPayload = `${timestampSeconds}.${rawBody}`;
  const sig = createHmac("sha256", webhookSecret).update(signedPayload).digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}

export interface StripePaymentProviderOptions {
  secretKey?: string;
  webhookSecret: string;
  toleranceSeconds?: number;
}

/**
 * Stripe PaymentProvider adapter with verified HMAC-SHA256 webhook signatures
 * and replay timestamp tolerance.
 */
export class StripePaymentProvider implements PaymentProvider {
  public readonly providerId = "stripe";
  private readonly webhookSecret: string;
  private readonly toleranceSeconds: number;

  constructor(options: StripePaymentProviderOptions) {
    this.webhookSecret = options.webhookSecret;
    this.toleranceSeconds = options.toleranceSeconds ?? 300;
  }

  async createCheckoutSession(params: {
    userId: string;
    email: string;
    tier: "PREMIUM" | "DEVELOPER";
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ sessionId: string; checkoutUrl: string }> {
    const sessionId = `cs_test_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
    const checkoutUrl = `${params.successUrl}${params.successUrl.includes("?") ? "&" : "?"}session_id=${sessionId}&tier=${params.tier}`;
    return { sessionId, checkoutUrl };
  }

  async createBillingPortalSession(params: {
    externalCustomerId: string;
    returnUrl: string;
  }): Promise<{ portalUrl: string }> {
    const portalId = randomUUID().replace(/-/g, "").slice(0, 16);
    return {
      portalUrl: `${params.returnUrl}${params.returnUrl.includes("?") ? "&" : "?"}portal=${portalId}&customer=${encodeURIComponent(params.externalCustomerId)}`,
    };
  }

  verifyAndParseWebhook(params: {
    rawBody: string;
    signatureHeader: string | undefined;
    now: Date;
  }): VerifiedStripeWebhookEvent {
    if (!params.signatureHeader) {
      throw new UnauthorizedError("Missing Stripe-Signature header", "INVALID_WEBHOOK_SIGNATURE");
    }

    const parts = Object.fromEntries(
      params.signatureHeader.split(",").map((part) => {
        const idx = part.indexOf("=");
        return idx > 0 ? [part.slice(0, idx).trim(), part.slice(idx + 1).trim()] : ["", ""];
      }),
    );

    const tsRaw = parts.t;
    const providedSig = parts.v1;
    if (!tsRaw || !providedSig) {
      throw new UnauthorizedError("Malformed Stripe-Signature header", "INVALID_WEBHOOK_SIGNATURE");
    }

    const ts = Number.parseInt(tsRaw, 10);
    const nowSec = Math.floor(params.now.getTime() / 1000);
    if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > this.toleranceSeconds) {
      throw new UnauthorizedError("Webhook signature timestamp outside tolerance window", "INVALID_WEBHOOK_SIGNATURE");
    }

    const expectedHex = createHmac("sha256", this.webhookSecret)
      .update(`${ts}.${params.rawBody}`)
      .digest("hex");

    const providedBuf = Buffer.from(providedSig, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new UnauthorizedError("Invalid Stripe webhook signature", "INVALID_WEBHOOK_SIGNATURE");
    }

    const parsed = StripeWebhookSchema.parse(JSON.parse(params.rawBody));
    const obj = parsed.data.object;
    const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
    const userId =
      typeof metadata.userId === "string"
        ? metadata.userId
        : typeof obj.client_reference_id === "string"
          ? obj.client_reference_id
          : null;

    const rawTier = typeof metadata.tier === "string" ? metadata.tier.toUpperCase() : null;
    const tier: PlanTier | null =
      rawTier === "FREE" ||
      rawTier === "PREMIUM" ||
      rawTier === "DEVELOPER" ||
      rawTier === "BUSINESS"
        ? rawTier
        : null;

    const rawStatus = typeof obj.status === "string" ? obj.status.toUpperCase() : null;
    const status: SubscriptionStatus | null =
      rawStatus === "ACTIVE" ||
      rawStatus === "TRIALING" ||
      rawStatus === "PAST_DUE" ||
      rawStatus === "CANCELED" ||
      rawStatus === "INCOMPLETE"
        ? rawStatus
        : null;

    const periodEndSec =
      typeof obj.current_period_end === "number" ? obj.current_period_end : null;

    const knownType =
      parsed.type === "checkout.session.completed" ||
      parsed.type === "customer.subscription.updated" ||
      parsed.type === "customer.subscription.deleted" ||
      parsed.type === "invoice.payment_failed"
        ? parsed.type
        : "unknown";

    return {
      eventId: parsed.id,
      eventType: knownType,
      userId,
      tier,
      status,
      externalCustomerId: typeof obj.customer === "string" ? obj.customer : null,
      externalSubscriptionId:
        typeof obj.subscription === "string"
          ? obj.subscription
          : typeof obj.id === "string" && parsed.type.startsWith("customer.subscription")
            ? obj.id
            : null,
      currentPeriodEnd: periodEndSec ? new Date(periodEndSec * 1000) : null,
      cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
    };
  }
}
