-- CreateEnum
CREATE TYPE "PredictionCategory" AS ENUM ('AWARDS', 'BOX_OFFICE', 'RATINGS');

-- CreateEnum
CREATE TYPE "PredictionMarketStatus" AS ENUM ('OPEN', 'LOCKED', 'RESOLVED');

-- AlterTable
ALTER TABLE "preferences"
ADD COLUMN IF NOT EXISTS "alert_settings" JSONB NOT NULL DEFAULT '{"releaseRadar":true,"friendFiveStar":true,"clubOuting":true,"tasteTwin":true,"pushEnabled":false}'::jsonb;

-- CreateTable
CREATE TABLE "prediction_markets" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(96) NOT NULL,
    "category" "PredictionCategory" NOT NULL,
    "season" VARCHAR(24) NOT NULL DEFAULT '2026',
    "title" VARCHAR(160) NOT NULL,
    "subtitle" VARCHAR(280),
    "poster_url" VARCHAR(1024),
    "options" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "status" "PredictionMarketStatus" NOT NULL DEFAULT 'OPEN',
    "correct_option_index" INTEGER,
    "points_base" INTEGER NOT NULL DEFAULT 100,
    "closes_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_markets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prediction_picks" (
    "id" UUID NOT NULL,
    "market_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "option_index" INTEGER NOT NULL,
    "confidence" INTEGER NOT NULL DEFAULT 1,
    "points_awarded" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_picks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prediction_markets_slug_key" ON "prediction_markets"("slug");

-- CreateIndex
CREATE INDEX "prediction_markets_category_status_closes_at_idx" ON "prediction_markets"("category", "status", "closes_at");

-- CreateIndex
CREATE UNIQUE INDEX "prediction_picks_market_id_user_id_key" ON "prediction_picks"("market_id", "user_id");

-- CreateIndex
CREATE INDEX "prediction_picks_user_id_idx" ON "prediction_picks"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- AddForeignKey
ALTER TABLE "prediction_picks" ADD CONSTRAINT "prediction_picks_market_id_fkey" FOREIGN KEY ("market_id") REFERENCES "prediction_markets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
