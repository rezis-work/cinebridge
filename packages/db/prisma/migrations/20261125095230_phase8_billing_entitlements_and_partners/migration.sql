-- CreateEnum
CREATE TYPE "PlanTier" AS ENUM ('FREE', 'PREMIUM', 'DEVELOPER', 'BUSINESS');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "EntitlementSource" AS ENUM ('PLAN', 'OVERRIDE');

-- CreateEnum
CREATE TYPE "PartnerBookingStatus" AS ENUM ('INITIATED', 'REDIRECTED', 'PENDING_PARTNER', 'CONFIRMED', 'FAILED', 'CANCELED', 'EXPIRED');

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "tier" "PlanTier" NOT NULL DEFAULT 'FREE',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "provider" VARCHAR(64) NOT NULL DEFAULT 'internal',
    "external_customer_id" VARCHAR(128),
    "external_subscription_id" VARCHAR(128),
    "current_period_start" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "current_period_end" TIMESTAMPTZ(6),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entitlements" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "limit_value" INTEGER,
    "source" "EntitlementSource" NOT NULL DEFAULT 'PLAN',
    "expires_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_webhook_events" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "external_event_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(120) NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "processed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_bookings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "cinema_id" UUID NOT NULL,
    "title_id" UUID,
    "partner_provider" VARCHAR(64) NOT NULL,
    "partner_showtime_id" VARCHAR(128) NOT NULL,
    "partner_reference" VARCHAR(128),
    "referral_url" VARCHAR(1024) NOT NULL,
    "seat_summary" VARCHAR(120),
    "ticket_count" INTEGER NOT NULL DEFAULT 1,
    "total_price_minor" INTEGER,
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'GEL',
    "status" "PartnerBookingStatus" NOT NULL DEFAULT 'REDIRECTED',
    "partner_confirmed_at" TIMESTAMPTZ(6),
    "linked_visit_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "partner_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_user_id_key" ON "subscriptions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_external_subscription_id_key" ON "subscriptions"("external_subscription_id");

-- CreateIndex
CREATE INDEX "subscriptions_tier_status_idx" ON "subscriptions"("tier", "status");

-- CreateIndex
CREATE UNIQUE INDEX "entitlements_user_id_key_key" ON "entitlements"("user_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "billing_webhook_events_provider_external_event_id_key" ON "billing_webhook_events"("provider", "external_event_id");

-- CreateIndex
CREATE INDEX "partner_bookings_user_id_created_at_idx" ON "partner_bookings"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "partner_bookings_status_idx" ON "partner_bookings"("status");

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_bookings" ADD CONSTRAINT "partner_bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_bookings" ADD CONSTRAINT "partner_bookings_cinema_id_fkey" FOREIGN KEY ("cinema_id") REFERENCES "cinemas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_bookings" ADD CONSTRAINT "partner_bookings_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
