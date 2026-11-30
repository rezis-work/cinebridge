-- CreateTable
CREATE TABLE "connection_challenge_solves" (
    "id" UUID NOT NULL,
    "puzzle_date" VARCHAR(10) NOT NULL,
    "user_id" UUID,
    "guest_token" VARCHAR(64),
    "start_person_id" UUID NOT NULL,
    "end_person_id" UUID NOT NULL,
    "hops_used" INTEGER NOT NULL,
    "optimal_hops" INTEGER NOT NULL,
    "path_title_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "connection_challenge_solves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "connection_challenge_solves_puzzle_date_user_id_key" ON "connection_challenge_solves"("puzzle_date", "user_id");

-- CreateIndex
CREATE INDEX "connection_challenge_solves_puzzle_date_hops_used_idx" ON "connection_challenge_solves"("puzzle_date", "hops_used");

-- CreateIndex
CREATE INDEX "connection_challenge_solves_user_id_created_at_idx" ON "connection_challenge_solves"("user_id", "created_at" DESC);
