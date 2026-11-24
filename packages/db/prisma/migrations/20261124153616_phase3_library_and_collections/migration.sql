-- CreateEnum
CREATE TYPE "WatchStatus" AS ENUM ('WATCH_LATER', 'WATCHING', 'WATCHED', 'DROPPED', 'REWATCH');

-- CreateEnum
CREATE TYPE "CollectionType" AS ENUM ('MANUAL', 'CINEMA_MEMORIES', 'SHARED', 'SMART', 'CHALLENGE', 'PRIVATE_ARCHIVE');

-- CreateEnum
CREATE TYPE "CollectionSortMode" AS ENUM ('MANUAL', 'ADDED_AT_DESC', 'RELEASE_YEAR_DESC', 'RATING_DESC');

-- CreateEnum
CREATE TYPE "CollectionItemTargetType" AS ENUM ('TITLE', 'CINEMA_VISIT');

-- CreateEnum
CREATE TYPE "CollectionMemberRole" AS ENUM ('EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "CollectionMemberStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED');

-- CreateTable
CREATE TABLE "watch_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "status" "WatchStatus" NOT NULL DEFAULT 'WATCH_LATER',
    "is_favorite" BOOLEAN NOT NULL DEFAULT false,
    "rewatch_count" INTEGER NOT NULL DEFAULT 0,
    "watched_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "watch_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "episode_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "season_id" UUID NOT NULL,
    "episode_id" UUID NOT NULL,
    "watched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "episode_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ratings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "type" "CollectionType" NOT NULL DEFAULT 'MANUAL',
    "visibility" "Visibility" NOT NULL DEFAULT 'PRIVATE',
    "cover_asset_key" VARCHAR(512),
    "theme" VARCHAR(64),
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_mode" "CollectionSortMode" NOT NULL DEFAULT 'MANUAL',
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "share_token_hash" VARCHAR(128),
    "smart_filter" JSONB,
    "challenge_config" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_items" (
    "id" UUID NOT NULL,
    "collection_id" UUID NOT NULL,
    "target_type" "CollectionItemTargetType" NOT NULL,
    "title_id" UUID,
    "cinema_visit_id" UUID,
    "position" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "added_by_user_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_tombstoned" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "collection_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_members" (
    "id" UUID NOT NULL,
    "collection_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "CollectionMemberRole" NOT NULL DEFAULT 'VIEWER',
    "status" "CollectionMemberStatus" NOT NULL DEFAULT 'PENDING',
    "invited_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "collection_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "watch_entries_user_id_status_updated_at_idx" ON "watch_entries"("user_id", "status", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "watch_entries_user_id_is_favorite_idx" ON "watch_entries"("user_id", "is_favorite");

-- CreateIndex
CREATE INDEX "watch_entries_user_id_watched_at_idx" ON "watch_entries"("user_id", "watched_at");

-- CreateIndex
CREATE UNIQUE INDEX "watch_entries_user_id_title_id_key" ON "watch_entries"("user_id", "title_id");

-- CreateIndex
CREATE INDEX "episode_progress_user_id_title_id_idx" ON "episode_progress"("user_id", "title_id");

-- CreateIndex
CREATE UNIQUE INDEX "episode_progress_user_id_episode_id_key" ON "episode_progress"("user_id", "episode_id");

-- CreateIndex
CREATE INDEX "ratings_title_id_idx" ON "ratings"("title_id");

-- CreateIndex
CREATE UNIQUE INDEX "ratings_user_id_title_id_key" ON "ratings"("user_id", "title_id");

-- CreateIndex
CREATE UNIQUE INDEX "collections_share_token_hash_key" ON "collections"("share_token_hash");

-- CreateIndex
CREATE INDEX "collections_owner_id_is_archived_is_pinned_idx" ON "collections"("owner_id", "is_archived", "is_pinned");

-- CreateIndex
CREATE INDEX "collections_visibility_is_archived_updated_at_idx" ON "collections"("visibility", "is_archived", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "collection_items_collection_id_is_tombstoned_position_idx" ON "collection_items"("collection_id", "is_tombstoned", "position");

-- CreateIndex
CREATE INDEX "collection_items_cinema_visit_id_idx" ON "collection_items"("cinema_visit_id");

-- CreateIndex
CREATE INDEX "collection_members_user_id_status_idx" ON "collection_members"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "collection_members_collection_id_user_id_key" ON "collection_members"("collection_id", "user_id");

-- AddForeignKey
ALTER TABLE "watch_entries" ADD CONSTRAINT "watch_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watch_entries" ADD CONSTRAINT "watch_entries_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "episode_progress" ADD CONSTRAINT "episode_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "episode_progress" ADD CONSTRAINT "episode_progress_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "episode_progress" ADD CONSTRAINT "episode_progress_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "seasons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "episode_progress" ADD CONSTRAINT "episode_progress_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "episodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_members" ADD CONSTRAINT "collection_members_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_members" ADD CONSTRAINT "collection_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
