-- CreateTable
CREATE TABLE "cinema_bingo_cards" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "year" INTEGER NOT NULL DEFAULT 2026,
    "theme_key" VARCHAR(48) NOT NULL DEFAULT 'cinephile_2026',
    "manual_stamps" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "completed_count" INTEGER NOT NULL DEFAULT 0,
    "bingo_lines" INTEGER NOT NULL DEFAULT 0,
    "is_blackout" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cinema_bingo_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cinema_bingo_cards_user_id_year_theme_key_key" ON "cinema_bingo_cards"("user_id", "year", "theme_key");

-- CreateIndex
CREATE INDEX "cinema_bingo_cards_year_bingo_lines_completed_count_idx" ON "cinema_bingo_cards"("year", "bingo_lines" DESC, "completed_count" DESC);
