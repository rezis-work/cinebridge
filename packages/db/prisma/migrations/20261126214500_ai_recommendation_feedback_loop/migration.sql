-- CreateEnum
CREATE TYPE "RecommendationFeedback" AS ENUM ('NONE', 'ACCEPTED', 'LIKED', 'DISMISSED', 'ALREADY_SEEN');

-- AlterTable
ALTER TABLE "recommendations"
  ADD COLUMN "feedback" "RecommendationFeedback" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "feedback_reason" VARCHAR(120),
  ADD COLUMN "feedback_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "recommendations_user_id_title_id_idx" ON "recommendations"("user_id", "title_id");
