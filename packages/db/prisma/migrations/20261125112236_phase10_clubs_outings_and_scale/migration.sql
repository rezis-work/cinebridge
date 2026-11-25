-- CreateEnum
CREATE TYPE "ClubVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "ClubMemberRole" AS ENUM ('OWNER', 'MODERATOR', 'MEMBER');

-- CreateEnum
CREATE TYPE "ClubMemberStatus" AS ENUM ('ACTIVE', 'INVITED', 'BANNED');

-- CreateEnum
CREATE TYPE "OutingLegalWatchMode" AS ENUM ('IN_THEATER', 'LICENSED_STREAMING', 'WATCH_PARTY_SYNC_ONLY');

-- CreateEnum
CREATE TYPE "OutingStatus" AS ENUM ('PLANNING', 'CONFIRMED', 'COMPLETED', 'CANCELED');

-- CreateEnum
CREATE TYPE "OutingRsvpStatus" AS ENUM ('GOING', 'MAYBE', 'DECLINED', 'INVITED');

-- CreateEnum
CREATE TYPE "OutingPollKind" AS ENUM ('DATE', 'VENUE', 'TITLE');

-- CreateTable
CREATE TABLE "clubs" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "description" TEXT,
    "visibility" "ClubVisibility" NOT NULL DEFAULT 'PUBLIC',
    "focus_genres" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clubs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_members" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "ClubMemberRole" NOT NULL DEFAULT 'MEMBER',
    "status" "ClubMemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "club_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_discussions" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "title_id" UUID,
    "topic" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "scheduled_for" TIMESTAMPTZ(6),
    "contains_spoilers" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "club_discussions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outings" (
    "id" UUID NOT NULL,
    "club_id" UUID,
    "host_user_id" UUID NOT NULL,
    "title_id" UUID,
    "name" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "venue_shortlist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "proposed_dates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confirmed_date" TIMESTAMPTZ(6),
    "confirmed_venue" VARCHAR(160),
    "legal_watch_mode" "OutingLegalWatchMode" NOT NULL DEFAULT 'IN_THEATER',
    "status" "OutingStatus" NOT NULL DEFAULT 'PLANNING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "outings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outing_members" (
    "id" UUID NOT NULL,
    "outing_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "rsvp_status" "OutingRsvpStatus" NOT NULL DEFAULT 'GOING',
    "logged_visit_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "outing_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outing_polls" (
    "id" UUID NOT NULL,
    "outing_id" UUID NOT NULL,
    "question" VARCHAR(200) NOT NULL,
    "kind" "OutingPollKind" NOT NULL,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "closes_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outing_polls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outing_poll_votes" (
    "id" UUID NOT NULL,
    "poll_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "option_index" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outing_poll_votes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clubs_slug_key" ON "clubs"("slug");

-- CreateIndex
CREATE INDEX "clubs_visibility_is_archived_idx" ON "clubs"("visibility", "is_archived");

-- CreateIndex
CREATE INDEX "club_members_user_id_idx" ON "club_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "club_members_club_id_user_id_key" ON "club_members"("club_id", "user_id");

-- CreateIndex
CREATE INDEX "club_discussions_club_id_created_at_idx" ON "club_discussions"("club_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "outings_host_user_id_created_at_idx" ON "outings"("host_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "outings_club_id_idx" ON "outings"("club_id");

-- CreateIndex
CREATE INDEX "outing_members_user_id_idx" ON "outing_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "outing_members_outing_id_user_id_key" ON "outing_members"("outing_id", "user_id");

-- CreateIndex
CREATE INDEX "outing_polls_outing_id_idx" ON "outing_polls"("outing_id");

-- CreateIndex
CREATE UNIQUE INDEX "outing_poll_votes_poll_id_user_id_key" ON "outing_poll_votes"("poll_id", "user_id");

-- AddForeignKey
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_discussions" ADD CONSTRAINT "club_discussions_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_discussions" ADD CONSTRAINT "club_discussions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_discussions" ADD CONSTRAINT "club_discussions_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outings" ADD CONSTRAINT "outings_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outings" ADD CONSTRAINT "outings_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outings" ADD CONSTRAINT "outings_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outing_members" ADD CONSTRAINT "outing_members_outing_id_fkey" FOREIGN KEY ("outing_id") REFERENCES "outings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outing_members" ADD CONSTRAINT "outing_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outing_polls" ADD CONSTRAINT "outing_polls_outing_id_fkey" FOREIGN KEY ("outing_id") REFERENCES "outings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outing_poll_votes" ADD CONSTRAINT "outing_poll_votes_poll_id_fkey" FOREIGN KEY ("poll_id") REFERENCES "outing_polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outing_poll_votes" ADD CONSTRAINT "outing_poll_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
