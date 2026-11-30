-- CreateTable
CREATE TABLE "daily_challenge_attempts" (
    "id" UUID NOT NULL,
    "puzzle_date" VARCHAR(10) NOT NULL,
    "puzzle_number" INTEGER NOT NULL,
    "title_id" UUID NOT NULL,
    "user_id" UUID,
    "guest_token" VARCHAR(64),
    "guesses" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "solved" BOOLEAN NOT NULL DEFAULT false,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "attempts_used" INTEGER NOT NULL DEFAULT 0,
    "duration_sec" INTEGER,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_challenge_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_challenge_attempts_puzzle_date_user_id_key" ON "daily_challenge_attempts"("puzzle_date", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_challenge_attempts_puzzle_date_guest_token_key" ON "daily_challenge_attempts"("puzzle_date", "guest_token");

-- CreateIndex
CREATE INDEX "daily_challenge_attempts_puzzle_date_solved_attempts_used_idx" ON "daily_challenge_attempts"("puzzle_date", "solved", "attempts_used");

-- CreateIndex
CREATE INDEX "daily_challenge_attempts_user_id_puzzle_date_idx" ON "daily_challenge_attempts"("user_id", "puzzle_date" DESC);
