import { z } from "zod";

const booleanFromString = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === "boolean") return val;
    return val.toLowerCase() === "true" || val === "1";
  });

const optionalNonEmptyString = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().optional(),
);

const optionalUrl = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().url().optional(),
);

export const BaseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6380"),
  COMMERCIAL_MODE: booleanFromString.default(false),
  TMDB_API_KEY: optionalNonEmptyString,
  TMDB_API_BASE_URL: z.string().url().default("https://api.themoviedb.org/3"),
  TVMAZE_API_KEY: optionalNonEmptyString,
  TVMAZE_API_BASE_URL: z.string().url().default("https://api.tvmaze.com"),
  WATCHMODE_API_KEY: optionalNonEmptyString,
  WATCHMODE_API_BASE_URL: z.string().url().default("https://api.watchmode.com/v1"),
  YOUTUBE_API_KEY: optionalNonEmptyString,
  YOUTUBE_API_BASE_URL: z.string().url().default("https://www.googleapis.com/youtube/v3"),
  STORAGE_ENDPOINT: z.string().url().default("http://localhost:9100"),
  STORAGE_REGION: z.string().default("us-east-1"),
  STORAGE_BUCKET_PRIVATE: z.string().default("cinebridge-private"),
  STORAGE_ACCESS_KEY_ID: z.string().default("cinebridge_s3"),
  STORAGE_SECRET_ACCESS_KEY: z.string().default("cinebridge_s3_secret"),
  OPENAI_API_KEY: optionalNonEmptyString,
  OPENAI_API_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  OPENAI_EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  LANGSMITH_TRACING: booleanFromString.default(false),
  LANGSMITH_API_KEY: optionalNonEmptyString,
  LANGSMITH_ENDPOINT: optionalUrl,
  LANGSMITH_PROJECT: z.string().default("cinebridge-ai"),
  LANGCHAIN_TRACING_V2: booleanFromString.default(false),
  LANGCHAIN_API_KEY: optionalNonEmptyString,
  LANGCHAIN_ENDPOINT: optionalUrl,
  LANGCHAIN_PROJECT: z.string().default("cinebridge-ai"),
  UPSTASH_VECTOR_REST_URL: optionalUrl,
  UPSTASH_VECTOR_REST_TOKEN: optionalNonEmptyString,
  UPSTASH_VECTOR_NAMESPACE: z.string().default("catalog-titles"),
  UPSTASH_VECTOR_DIMENSIONS: z.coerce.number().int().min(32).max(3072).default(1536),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(1).max(10000).default(50),
  AI_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).max(5000000).default(100000),
  STRIPE_SECRET_KEY: optionalNonEmptyString,
  STRIPE_WEBHOOK_SECRET: z.string().default("whsec_cinebridge_dev_secret_key_32chars"),
  PARTNER_WEBHOOK_SECRET: z.string().default("whsec_cinebridge_partner_dev_secret_32"),
  TMDB_COMMERCIAL_LICENSED: booleanFromString.default(false),
  TVMAZE_COMMERCIAL_LICENSED: booleanFromString.default(false),
  WATCHMODE_COMMERCIAL_LICENSED: booleanFromString.default(false),
});

export const ApiEnvSchema = BaseEnvSchema.extend({
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  SESSION_COOKIE_NAME: z.string().min(1).default("cb_session"),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).default(60 * 60 * 24 * 7),
  SESSION_TOKEN_PEPPER: z
    .string()
    .min(16, "SESSION_TOKEN_PEPPER must be at least 16 characters"),
  COOKIE_SECURE: booleanFromString.default(false),
  ADMIN_REQUIRE_MFA: booleanFromString.default(false),
});

export const WorkerEnvSchema = BaseEnvSchema.extend({
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(200).default(2000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(200).default(25),
  CATALOG_AUTO_SYNC_ENABLED: booleanFromString.default(true),
  CATALOG_FRESHNESS_INTERVAL_HOURS: z.coerce.number().min(1).max(168).default(12),
  CATALOG_DEEP_INTERVAL_DAYS: z.coerce.number().min(1).max(30).default(7),
});

export type ApiEnv = z.infer<typeof ApiEnvSchema>;
export type WorkerEnv = z.infer<typeof WorkerEnvSchema>;

export function parseApiEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  return ApiEnvSchema.parse(source);
}

export function parseWorkerEnv(
  source: Record<string, string | undefined> = process.env,
): WorkerEnv {
  return WorkerEnvSchema.parse(source);
}
