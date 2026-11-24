-- CreateEnum
CREATE TYPE "ScreeningFormat" AS ENUM ('TWO_D', 'THREE_D', 'IMAX', 'DOLBY', 'FOUR_DX', 'OTHER');

-- CreateEnum
CREATE TYPE "VisitMediaKind" AS ENUM ('PHOTO', 'TICKET', 'SNACK', 'SELFIE');

-- CreateEnum
CREATE TYPE "MalwareScanStatus" AS ENUM ('PENDING', 'CLEAN', 'QUARANTINED');

-- CreateEnum
CREATE TYPE "RedactionStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'REDACTED');

-- CreateEnum
CREATE TYPE "CompanionConsentStatus" AS ENUM ('NOT_APPLICABLE', 'PENDING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "VisitInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED');

-- CreateTable
CREATE TABLE "countries" (
    "code" VARCHAR(2) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "default_currency" VARCHAR(3) NOT NULL,
    "default_timezone" VARCHAR(64) NOT NULL,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "cinemas" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "country_code" VARCHAR(2) NOT NULL,
    "address" VARCHAR(300),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "is_partner" BOOLEAN NOT NULL DEFAULT false,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cinemas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoriums" (
    "id" UUID NOT NULL,
    "cinema_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "supported_formats" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "auditoriums_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "screenings" (
    "id" UUID NOT NULL,
    "cinema_id" UUID NOT NULL,
    "auditorium_id" UUID,
    "title_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "format" "ScreeningFormat" NOT NULL DEFAULT 'TWO_D',
    "language" VARCHAR(12),
    "subtitles" VARCHAR(12),
    "booking_url" VARCHAR(1024),
    "is_partner_confirmed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "screenings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cinema_visits" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "cinema_id" UUID,
    "screening_id" UUID,
    "manual_cinema_name" VARCHAR(160),
    "city" VARCHAR(100),
    "country_code" VARCHAR(2),
    "visited_at" TIMESTAMPTZ(6) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "auditorium" VARCHAR(80),
    "seat" VARCHAR(40),
    "format" "ScreeningFormat" NOT NULL DEFAULT 'TWO_D',
    "ticket_price_minor" INTEGER,
    "currency_code" VARCHAR(3),
    "occasion" VARCHAR(120),
    "personal_rating" DOUBLE PRECISION,
    "story" TEXT,
    "private_notes" TEXT,
    "private_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visibility" "Visibility" NOT NULL DEFAULT 'PRIVATE',
    "share_spending" BOOLEAN NOT NULL DEFAULT false,
    "share_location" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cinema_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_media" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "VisitMediaKind" NOT NULL,
    "original_storage_key" VARCHAR(512) NOT NULL,
    "sanitized_storage_key" VARCHAR(512),
    "thumbnail_storage_key" VARCHAR(512),
    "mime_type" VARCHAR(64) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "exif_stripped" BOOLEAN NOT NULL DEFAULT false,
    "malware_scan_status" "MalwareScanStatus" NOT NULL DEFAULT 'PENDING',
    "redaction_status" "RedactionStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
    "approved_for_public_cover" BOOLEAN NOT NULL DEFAULT false,
    "is_cover" BOOLEAN NOT NULL DEFAULT false,
    "caption" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visit_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_companions" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "user_id" UUID,
    "display_name" VARCHAR(80) NOT NULL,
    "consent_status" "CompanionConsentStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
    "linked_visit_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "visit_companions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_invites" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "inviter_user_id" UUID NOT NULL,
    "invitee_user_id" UUID NOT NULL,
    "status" "VisitInviteStatus" NOT NULL DEFAULT 'PENDING',
    "linked_visit_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "visit_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cinemas_country_code_city_idx" ON "cinemas"("country_code", "city");

-- CreateIndex
CREATE INDEX "cinemas_name_idx" ON "cinemas"("name");

-- CreateIndex
CREATE UNIQUE INDEX "auditoriums_cinema_id_name_key" ON "auditoriums"("cinema_id", "name");

-- CreateIndex
CREATE INDEX "screenings_cinema_id_starts_at_idx" ON "screenings"("cinema_id", "starts_at");

-- CreateIndex
CREATE INDEX "screenings_title_id_starts_at_idx" ON "screenings"("title_id", "starts_at");

-- CreateIndex
CREATE INDEX "cinema_visits_user_id_visited_at_idx" ON "cinema_visits"("user_id", "visited_at" DESC);

-- CreateIndex
CREATE INDEX "cinema_visits_user_id_title_id_idx" ON "cinema_visits"("user_id", "title_id");

-- CreateIndex
CREATE INDEX "cinema_visits_visibility_visited_at_idx" ON "cinema_visits"("visibility", "visited_at" DESC);

-- CreateIndex
CREATE INDEX "visit_media_visit_id_is_cover_idx" ON "visit_media"("visit_id", "is_cover");

-- CreateIndex
CREATE INDEX "visit_companions_visit_id_idx" ON "visit_companions"("visit_id");

-- CreateIndex
CREATE INDEX "visit_companions_user_id_idx" ON "visit_companions"("user_id");

-- CreateIndex
CREATE INDEX "visit_invites_invitee_user_id_status_idx" ON "visit_invites"("invitee_user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "visit_invites_visit_id_invitee_user_id_key" ON "visit_invites"("visit_id", "invitee_user_id");

-- AddForeignKey
ALTER TABLE "auditoriums" ADD CONSTRAINT "auditoriums_cinema_id_fkey" FOREIGN KEY ("cinema_id") REFERENCES "cinemas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "screenings" ADD CONSTRAINT "screenings_cinema_id_fkey" FOREIGN KEY ("cinema_id") REFERENCES "cinemas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "screenings" ADD CONSTRAINT "screenings_auditorium_id_fkey" FOREIGN KEY ("auditorium_id") REFERENCES "auditoriums"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "screenings" ADD CONSTRAINT "screenings_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cinema_visits" ADD CONSTRAINT "cinema_visits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cinema_visits" ADD CONSTRAINT "cinema_visits_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cinema_visits" ADD CONSTRAINT "cinema_visits_cinema_id_fkey" FOREIGN KEY ("cinema_id") REFERENCES "cinemas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cinema_visits" ADD CONSTRAINT "cinema_visits_screening_id_fkey" FOREIGN KEY ("screening_id") REFERENCES "screenings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_media" ADD CONSTRAINT "visit_media_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "cinema_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_media" ADD CONSTRAINT "visit_media_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_companions" ADD CONSTRAINT "visit_companions_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "cinema_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_invites" ADD CONSTRAINT "visit_invites_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "cinema_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_invites" ADD CONSTRAINT "visit_invites_inviter_user_id_fkey" FOREIGN KEY ("inviter_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_invites" ADD CONSTRAINT "visit_invites_invitee_user_id_fkey" FOREIGN KEY ("invitee_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
