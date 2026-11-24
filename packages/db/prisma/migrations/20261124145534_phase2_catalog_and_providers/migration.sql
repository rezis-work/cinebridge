-- CreateEnum
CREATE TYPE "TitleType" AS ENUM ('MOVIE', 'SERIES');

-- CreateEnum
CREATE TYPE "ExternalEntityType" AS ENUM ('TITLE', 'PERSON', 'SEASON', 'EPISODE');

-- CreateEnum
CREATE TYPE "LicensePolicy" AS ENUM ('NON_COMMERCIAL_ATTRIBUTION', 'CC_BY_SA_ATTRIBUTION', 'COMMERCIAL_LICENSED', 'FIRST_PARTY');

-- CreateEnum
CREATE TYPE "MediaAssetKind" AS ENUM ('POSTER', 'BACKDROP', 'STILL', 'PROFILE', 'TRAILER_THUMB');

-- CreateEnum
CREATE TYPE "SyncJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "MergeReviewStatus" AS ENUM ('PENDING', 'MERGED', 'KEPT_SEPARATE');

-- CreateTable
CREATE TABLE "titles" (
    "id" UUID NOT NULL,
    "type" "TitleType" NOT NULL,
    "canonical_title" VARCHAR(300) NOT NULL,
    "original_title" VARCHAR(300),
    "slug" VARCHAR(180) NOT NULL,
    "overview" TEXT,
    "release_year" INTEGER,
    "release_date" TIMESTAMPTZ(6),
    "runtime_minutes" INTEGER,
    "status" VARCHAR(64),
    "original_language" VARCHAR(12),
    "origin_countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "popularity_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "series_status" VARCHAR(64),
    "network_name" VARCHAR(120),
    "is_tombstoned" BOOLEAN NOT NULL DEFAULT false,
    "tombstoned_at" TIMESTAMPTZ(6),
    "tombstone_reason" TEXT,
    "merged_into_title_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "titles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genres" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,

    CONSTRAINT "genres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "title_genres" (
    "title_id" UUID NOT NULL,
    "genre_id" UUID NOT NULL,

    CONSTRAINT "title_genres_pkey" PRIMARY KEY ("title_id","genre_id")
);

-- CreateTable
CREATE TABLE "seasons" (
    "id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "season_number" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "overview" TEXT,
    "air_date" TIMESTAMPTZ(6),
    "episode_count" INTEGER NOT NULL DEFAULT 0,
    "poster_url" VARCHAR(1024),

    CONSTRAINT "seasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "episodes" (
    "id" UUID NOT NULL,
    "season_id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "episode_number" INTEGER NOT NULL,
    "name" VARCHAR(300) NOT NULL,
    "overview" TEXT,
    "air_date" TIMESTAMPTZ(6),
    "runtime_minutes" INTEGER,
    "is_special" BOOLEAN NOT NULL DEFAULT false,
    "still_url" VARCHAR(1024),

    CONSTRAINT "episodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "people" (
    "id" UUID NOT NULL,
    "canonical_name" VARCHAR(200) NOT NULL,
    "known_for_department" VARCHAR(64),
    "biography" TEXT,
    "birth_date" TIMESTAMPTZ(6),
    "profile_image_url" VARCHAR(1024),
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credits" (
    "id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "department" VARCHAR(64) NOT NULL,
    "role_name" VARCHAR(128) NOT NULL,
    "character_name" VARCHAR(200),
    "billing_order" INTEGER,

    CONSTRAINT "credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_identifiers" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "entity_type" "ExternalEntityType" NOT NULL,
    "external_id" VARCHAR(128) NOT NULL,
    "canonical_entity_id" UUID NOT NULL,
    "title_id" UUID,
    "person_id" UUID,
    "raw_url" VARCHAR(1024),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "external_identifiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_provenance" (
    "id" UUID NOT NULL,
    "entity_type" "ExternalEntityType" NOT NULL,
    "entity_id" UUID NOT NULL,
    "field_name" VARCHAR(64) NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "license_policy" "LicensePolicy" NOT NULL,
    "attribution_text" VARCHAR(512) NOT NULL,
    "redistributable" BOOLEAN NOT NULL DEFAULT false,
    "source_updated_at" TIMESTAMPTZ(6),
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "field_provenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "title_id" UUID,
    "person_id" UUID,
    "kind" "MediaAssetKind" NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "source_url" VARCHAR(1024) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "language" VARCHAR(12),
    "license_policy" "LicensePolicy" NOT NULL,
    "attribution_text" VARCHAR(512) NOT NULL,
    "redistributable" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "releases" (
    "id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "country_code" VARCHAR(2) NOT NULL,
    "release_date" TIMESTAMPTZ(6),
    "certification" VARCHAR(32),
    "release_type" VARCHAR(32) NOT NULL,
    "provider" VARCHAR(64) NOT NULL,

    CONSTRAINT "releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_merge_reviews" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "external_id" VARCHAR(128) NOT NULL,
    "candidate_title_id" UUID NOT NULL,
    "incoming_title" VARCHAR(300) NOT NULL,
    "incoming_year" INTEGER,
    "incoming_runtime" INTEGER,
    "confidence_score" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "MergeReviewStatus" NOT NULL DEFAULT 'PENDING',
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_merge_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_configs" (
    "id" UUID NOT NULL,
    "provider_id" VARCHAR(64) NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "commercial_allowed" BOOLEAN NOT NULL DEFAULT false,
    "attribution_text" VARCHAR(512) NOT NULL,
    "license_policy" "LicensePolicy" NOT NULL,
    "daily_quota_limit" INTEGER NOT NULL DEFAULT 10000,
    "cache_ttl_seconds" INTEGER NOT NULL DEFAULT 3600,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "provider_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_jobs" (
    "id" UUID NOT NULL,
    "provider_id" VARCHAR(64) NOT NULL,
    "job_type" VARCHAR(64) NOT NULL,
    "status" "SyncJobStatus" NOT NULL DEFAULT 'RUNNING',
    "checkpoint" VARCHAR(256),
    "items_processed" INTEGER NOT NULL DEFAULT 0,
    "items_created" INTEGER NOT NULL DEFAULT 0,
    "items_updated" INTEGER NOT NULL DEFAULT 0,
    "duplicates_skipped" INTEGER NOT NULL DEFAULT 0,
    "reviews_queued" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_usage" (
    "id" UUID NOT NULL,
    "provider_id" VARCHAR(64) NOT NULL,
    "usage_date" DATE NOT NULL,
    "request_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "cache_hit_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "provider_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "titles_slug_key" ON "titles"("slug");

-- CreateIndex
CREATE INDEX "titles_type_is_tombstoned_popularity_score_idx" ON "titles"("type", "is_tombstoned", "popularity_score" DESC);

-- CreateIndex
CREATE INDEX "titles_release_year_idx" ON "titles"("release_year");

-- CreateIndex
CREATE INDEX "titles_original_language_idx" ON "titles"("original_language");

-- CreateIndex
CREATE UNIQUE INDEX "genres_slug_key" ON "genres"("slug");

-- CreateIndex
CREATE INDEX "title_genres_genre_id_idx" ON "title_genres"("genre_id");

-- CreateIndex
CREATE UNIQUE INDEX "seasons_title_id_season_number_key" ON "seasons"("title_id", "season_number");

-- CreateIndex
CREATE INDEX "episodes_air_date_idx" ON "episodes"("air_date");

-- CreateIndex
CREATE INDEX "episodes_title_id_idx" ON "episodes"("title_id");

-- CreateIndex
CREATE UNIQUE INDEX "episodes_season_id_episode_number_key" ON "episodes"("season_id", "episode_number");

-- CreateIndex
CREATE INDEX "people_canonical_name_idx" ON "people"("canonical_name");

-- CreateIndex
CREATE INDEX "credits_title_id_billing_order_idx" ON "credits"("title_id", "billing_order");

-- CreateIndex
CREATE INDEX "credits_person_id_idx" ON "credits"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "credits_title_id_person_id_department_role_name_key" ON "credits"("title_id", "person_id", "department", "role_name");

-- CreateIndex
CREATE INDEX "external_identifiers_canonical_entity_id_idx" ON "external_identifiers"("canonical_entity_id");

-- CreateIndex
CREATE INDEX "external_identifiers_title_id_idx" ON "external_identifiers"("title_id");

-- CreateIndex
CREATE INDEX "external_identifiers_person_id_idx" ON "external_identifiers"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_identifiers_provider_entity_type_external_id_key" ON "external_identifiers"("provider", "entity_type", "external_id");

-- CreateIndex
CREATE INDEX "field_provenance_entity_type_entity_id_idx" ON "field_provenance"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "field_provenance_provider_idx" ON "field_provenance"("provider");

-- CreateIndex
CREATE UNIQUE INDEX "field_provenance_entity_type_entity_id_field_name_key" ON "field_provenance"("entity_type", "entity_id", "field_name");

-- CreateIndex
CREATE INDEX "media_assets_title_id_kind_idx" ON "media_assets"("title_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_provider_source_url_key" ON "media_assets"("provider", "source_url");

-- CreateIndex
CREATE INDEX "releases_title_id_idx" ON "releases"("title_id");

-- CreateIndex
CREATE UNIQUE INDEX "releases_title_id_country_code_release_type_provider_key" ON "releases"("title_id", "country_code", "release_type", "provider");

-- CreateIndex
CREATE INDEX "catalog_merge_reviews_status_created_at_idx" ON "catalog_merge_reviews"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_merge_reviews_provider_external_id_candidate_title__key" ON "catalog_merge_reviews"("provider", "external_id", "candidate_title_id");

-- CreateIndex
CREATE UNIQUE INDEX "provider_configs_provider_id_key" ON "provider_configs"("provider_id");

-- CreateIndex
CREATE INDEX "sync_jobs_provider_id_created_at_idx" ON "sync_jobs"("provider_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "provider_usage_provider_id_usage_date_key" ON "provider_usage"("provider_id", "usage_date");

-- AddForeignKey
ALTER TABLE "title_genres" ADD CONSTRAINT "title_genres_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "title_genres" ADD CONSTRAINT "title_genres_genre_id_fkey" FOREIGN KEY ("genre_id") REFERENCES "genres"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "episodes" ADD CONSTRAINT "episodes_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "seasons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "episodes" ADD CONSTRAINT "episodes_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credits" ADD CONSTRAINT "credits_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credits" ADD CONSTRAINT "credits_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_identifiers" ADD CONSTRAINT "external_identifiers_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_identifiers" ADD CONSTRAINT "external_identifiers_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "releases" ADD CONSTRAINT "releases_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_merge_reviews" ADD CONSTRAINT "catalog_merge_reviews_candidate_title_id_fkey" FOREIGN KEY ("candidate_title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enable pg_trgm for typo-tolerant autocomplete & catalog search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram GIN indexes for typo-tolerant title & person search
CREATE INDEX IF NOT EXISTS "titles_canonical_title_trgm_idx"
  ON "titles" USING GIN ("canonical_title" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "titles_original_title_trgm_idx"
  ON "titles" USING GIN ("original_title" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "people_canonical_name_trgm_idx"
  ON "people" USING GIN ("canonical_name" gin_trgm_ops);

-- Full-text GIN index for title + overview search
CREATE INDEX IF NOT EXISTS "titles_fts_idx"
  ON "titles" USING GIN (
    to_tsvector('simple', coalesce("canonical_title", '') || ' ' || coalesce("overview", ''))
  );
