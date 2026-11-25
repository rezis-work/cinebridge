-- CreateEnum
CREATE TYPE "DeveloperTier" AS ENUM ('FREE_SANDBOX', 'DEVELOPER', 'ENTERPRISE');

-- CreateEnum
CREATE TYPE "DeveloperAccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED', 'DLQ');

-- CreateTable
CREATE TABLE "developer_accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organization_name" VARCHAR(120) NOT NULL,
    "website_url" VARCHAR(512),
    "tier" "DeveloperTier" NOT NULL DEFAULT 'FREE_SANDBOX',
    "status" "DeveloperAccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "monthly_quota" INTEGER NOT NULL DEFAULT 1000,
    "rate_limit_per_minute" INTEGER NOT NULL DEFAULT 60,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "developer_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" UUID NOT NULL,
    "developer_account_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "key_prefix" VARCHAR(24) NOT NULL,
    "key_hash" VARCHAR(128) NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_used_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_usage" (
    "id" UUID NOT NULL,
    "developer_account_id" UUID NOT NULL,
    "api_key_id" UUID,
    "month_key" VARCHAR(7) NOT NULL,
    "endpoint" VARCHAR(120) NOT NULL,
    "request_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "last_request_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "developer_webhook_endpoints" (
    "id" UUID NOT NULL,
    "developer_account_id" UUID NOT NULL,
    "url" VARCHAR(1024) NOT NULL,
    "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "signing_secret" VARCHAR(128) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failure_count" INTEGER NOT NULL DEFAULT 0,
    "last_delivered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "developer_webhook_endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "developer_webhook_deliveries" (
    "id" UUID NOT NULL,
    "endpoint_id" UUID NOT NULL,
    "event_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(120) NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "signature_header" VARCHAR(256) NOT NULL,
    "status" "WebhookDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "http_status" INTEGER,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "developer_webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "developer_accounts_user_id_key" ON "developer_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "api_keys_developer_account_id_idx" ON "api_keys"("developer_account_id");

-- CreateIndex
CREATE INDEX "api_usage_developer_account_id_month_key_idx" ON "api_usage"("developer_account_id", "month_key");

-- CreateIndex
CREATE UNIQUE INDEX "api_usage_developer_account_id_month_key_endpoint_key" ON "api_usage"("developer_account_id", "month_key", "endpoint");

-- CreateIndex
CREATE INDEX "developer_webhook_endpoints_developer_account_id_idx" ON "developer_webhook_endpoints"("developer_account_id");

-- CreateIndex
CREATE INDEX "developer_webhook_deliveries_endpoint_id_created_at_idx" ON "developer_webhook_deliveries"("endpoint_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "developer_accounts" ADD CONSTRAINT "developer_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_developer_account_id_fkey" FOREIGN KEY ("developer_account_id") REFERENCES "developer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_usage" ADD CONSTRAINT "api_usage_developer_account_id_fkey" FOREIGN KEY ("developer_account_id") REFERENCES "developer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_usage" ADD CONSTRAINT "api_usage_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "developer_webhook_endpoints" ADD CONSTRAINT "developer_webhook_endpoints_developer_account_id_fkey" FOREIGN KEY ("developer_account_id") REFERENCES "developer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "developer_webhook_deliveries" ADD CONSTRAINT "developer_webhook_deliveries_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "developer_webhook_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;
