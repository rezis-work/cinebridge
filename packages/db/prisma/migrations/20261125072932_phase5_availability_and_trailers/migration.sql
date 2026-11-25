-- CreateEnum
CREATE TYPE "OfferType" AS ENUM ('SUBSCRIPTION', 'RENT', 'BUY', 'FREE');

-- AlterTable
ALTER TABLE "preferences" ADD COLUMN     "selected_streaming_services" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "streaming_services" (
    "id" UUID NOT NULL,
    "provider_key" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "logo_url" VARCHAR(1024),
    "home_url" VARCHAR(1024),
    "supported_countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "streaming_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_offers" (
    "id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "country_code" VARCHAR(2) NOT NULL,
    "offer_type" "OfferType" NOT NULL,
    "price_minor" INTEGER,
    "currency_code" VARCHAR(3),
    "quality" VARCHAR(32),
    "deep_link_url" VARCHAR(1024) NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "attribution_text" VARCHAR(512) NOT NULL,
    "last_checked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaving_at" TIMESTAMPTZ(6),
    "is_available" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "availability_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "title_trailers" (
    "id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "external_video_id" VARCHAR(64) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "embed_url" VARCHAR(1024) NOT NULL,
    "channel_name" VARCHAR(200),
    "language" VARCHAR(12),
    "captions_available" BOOLEAN NOT NULL DEFAULT false,
    "is_official" BOOLEAN NOT NULL DEFAULT true,
    "attribution_text" VARCHAR(512) NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "title_trailers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "streaming_services_provider_key_key" ON "streaming_services"("provider_key");

-- CreateIndex
CREATE INDEX "availability_offers_title_id_country_code_is_available_idx" ON "availability_offers"("title_id", "country_code", "is_available");

-- CreateIndex
CREATE UNIQUE INDEX "availability_offers_title_id_service_id_country_code_offer__key" ON "availability_offers"("title_id", "service_id", "country_code", "offer_type", "provider");

-- CreateIndex
CREATE INDEX "title_trailers_title_id_idx" ON "title_trailers"("title_id");

-- CreateIndex
CREATE UNIQUE INDEX "title_trailers_provider_external_video_id_key" ON "title_trailers"("provider", "external_video_id");

-- AddForeignKey
ALTER TABLE "availability_offers" ADD CONSTRAINT "availability_offers_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_offers" ADD CONSTRAINT "availability_offers_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "streaming_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "title_trailers" ADD CONSTRAINT "title_trailers_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
