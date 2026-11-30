-- CreateTable
CREATE TABLE "title_elo_ratings" (
    "title_id" UUID NOT NULL,
    "elo" DOUBLE PRECISION NOT NULL DEFAULT 1500,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "losses" INTEGER NOT NULL DEFAULT 0,
    "matches" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "title_elo_ratings_pkey" PRIMARY KEY ("title_id")
);

-- CreateTable
CREATE TABLE "title_matchup_stats" (
    "id" UUID NOT NULL,
    "title_a_id" UUID NOT NULL,
    "title_b_id" UUID NOT NULL,
    "wins_a" INTEGER NOT NULL DEFAULT 0,
    "wins_b" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "title_matchup_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bracket_tournaments" (
    "id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "theme_key" VARCHAR(48) NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "creator_user_id" UUID,
    "creator_name" VARCHAR(80) NOT NULL DEFAULT 'Cinephile',
    "seed_title_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "champion_title_id" UUID,
    "runner_up_title_id" UUID,
    "rounds" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "plays_count" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bracket_tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "title_elo_ratings_elo_idx" ON "title_elo_ratings"("elo" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "title_matchup_stats_title_a_id_title_b_id_key" ON "title_matchup_stats"("title_a_id", "title_b_id");

-- CreateIndex
CREATE UNIQUE INDEX "bracket_tournaments_code_key" ON "bracket_tournaments"("code");

-- CreateIndex
CREATE INDEX "bracket_tournaments_creator_user_id_created_at_idx" ON "bracket_tournaments"("creator_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bracket_tournaments_created_at_idx" ON "bracket_tournaments"("created_at" DESC);
