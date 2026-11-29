-- Public Profile Showcase customization fields
ALTER TABLE "profiles"
  ALTER COLUMN "avatar_asset_key" TYPE TEXT,
  ADD COLUMN IF NOT EXISTS "banner_asset_key" VARCHAR(512),
  ADD COLUMN IF NOT EXISTS "accent_theme" VARCHAR(24) NOT NULL DEFAULT 'amber',
  ADD COLUMN IF NOT EXISTS "pinned_favorite_title_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ADD COLUMN IF NOT EXISTS "show_passport_publicly" BOOLEAN NOT NULL DEFAULT true;
