-- CreateEnum
CREATE TYPE "SwipeDecision" AS ENUM ('PASS', 'WATCH', 'SUPER_LIKE');

-- CreateTable
CREATE TABLE "swipe_sessions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(12) NOT NULL,
    "host_user_id" UUID,
    "partner_username" VARCHAR(40),
    "title" VARCHAR(120) NOT NULL DEFAULT 'Movie Night',
    "media_type" VARCHAR(16) NOT NULL DEFAULT 'MOVIE',
    "genres" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "max_runtime_min" INTEGER,
    "deck_title_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "deck_meta" JSONB NOT NULL DEFAULT '{}',
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "swipe_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swipe_participants" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "user_id" UUID,
    "guest_token" VARCHAR(64),
    "display_name" VARCHAR(60) NOT NULL,
    "username" VARCHAR(40),
    "avatar_key" TEXT,
    "is_host" BOOLEAN NOT NULL DEFAULT false,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "swipe_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swipe_votes" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "title_id" UUID NOT NULL,
    "decision" "SwipeDecision" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "swipe_votes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "swipe_sessions_code_key" ON "swipe_sessions"("code");
CREATE INDEX "swipe_sessions_host_user_id_created_at_idx" ON "swipe_sessions"("host_user_id", "created_at" DESC);
CREATE INDEX "swipe_sessions_expires_at_idx" ON "swipe_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "swipe_participants_session_id_user_id_key" ON "swipe_participants"("session_id", "user_id");
CREATE UNIQUE INDEX "swipe_participants_session_id_guest_token_key" ON "swipe_participants"("session_id", "guest_token");
CREATE INDEX "swipe_participants_session_id_idx" ON "swipe_participants"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "swipe_votes_participant_id_title_id_key" ON "swipe_votes"("participant_id", "title_id");
CREATE INDEX "swipe_votes_session_id_title_id_idx" ON "swipe_votes"("session_id", "title_id");

-- AddForeignKey
ALTER TABLE "swipe_participants" ADD CONSTRAINT "swipe_participants_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "swipe_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "swipe_votes" ADD CONSTRAINT "swipe_votes_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "swipe_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "swipe_votes" ADD CONSTRAINT "swipe_votes_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "swipe_participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
