import "reflect-metadata";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  TYPES,
  type DispatchOutboxEventsUseCase,
  type RunProviderSyncUseCase,
} from "@cinebridge/application";
import { parseWorkerEnv } from "@cinebridge/config";
import { CatalogAutoSyncService } from "@cinebridge/db";
import { createWorkerContainer } from "./container.js";
import { createCatalogSyncWorker, createDomainEventsWorker } from "./queues.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: resolve(currentDir, "../../../.env") });

async function main() {
  const env = parseWorkerEnv(process.env);
  const { container, prisma, domainQueue, syncQueue, dlqQueue, logger, pino } =
    createWorkerContainer(env);
  const dispatchOutbox = container.get<DispatchOutboxEventsUseCase>(
    TYPES.DispatchOutboxEventsUseCase,
  );
  const runProviderSync = container.get<RunProviderSyncUseCase>(TYPES.RunProviderSyncUseCase);

  const redisUrl = new URL(env.REDIS_URL);
  const connection = {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || 6379),
    ...(redisUrl.username ? { username: decodeURIComponent(redisUrl.username) } : {}),
    ...(redisUrl.password ? { password: decodeURIComponent(redisUrl.password) } : {}),
    ...(redisUrl.protocol === "rediss:" ? { tls: {} } : {}),
    family: 0,
    maxRetriesPerRequest: null,
  };

  const domainWorker = createDomainEventsWorker(connection, dlqQueue!, logger);
  const catalogSyncWorker = createCatalogSyncWorker(
    connection,
    runProviderSync,
    dlqQueue!,
    logger,
  );

  let isPolling = false;
  const pollTimer = setInterval(async () => {
    if (isPolling) return;
    isPolling = true;
    try {
      const result = await dispatchOutbox.execute(env.OUTBOX_BATCH_SIZE);
      if (result.claimed > 0) {
        pino.info(result, "Dispatched transactional outbox batch");
      }
    } catch (err) {
      pino.error({ err }, "Outbox polling tick failed");
    } finally {
      isPolling = false;
    }
  }, env.OUTBOX_POLL_INTERVAL_MS);

  pino.info({ intervalMs: env.OUTBOX_POLL_INTERVAL_MS }, "CineBridge worker started");

  // ========================================================
  // Automated Scheduled Catalog Sync + Credits Backfill + Vector Indexing
  // ========================================================
  let isCatalogSyncing = false;
  let initialSyncTimer: NodeJS.Timeout | null = null;
  let freshnessSyncTimer: NodeJS.Timeout | null = null;
  let deepSyncTimer: NodeJS.Timeout | null = null;

  if (prisma && env.CATALOG_AUTO_SYNC_ENABLED && env.NODE_ENV !== "test") {
    const autoSync = new CatalogAutoSyncService(prisma, {
      tmdbApiKey: env.TMDB_API_KEY,
      tmdbBaseUrl: env.TMDB_API_BASE_URL,
      tvmazeBaseUrl: env.TVMAZE_API_BASE_URL,
      openaiApiKey: env.OPENAI_API_KEY,
      openaiEmbeddingModel: env.OPENAI_EMBEDDING_MODEL,
      upstashVectorUrl: env.UPSTASH_VECTOR_REST_URL,
      upstashVectorToken: env.UPSTASH_VECTOR_REST_TOKEN,
      upstashVectorNamespace: env.UPSTASH_VECTOR_NAMESPACE,
      upstashVectorDimensions: env.UPSTASH_VECTOR_DIMENSIONS,
      log: (msg, meta) => pino.info(meta ?? {}, `[CatalogAutoSync] ${msg}`),
    });

    const runLockedSync = async (mode: "freshness" | "deep") => {
      if (isCatalogSyncing) {
        pino.info({ mode }, "Skipping catalog auto-sync tick: another sync is already running");
        return;
      }
      isCatalogSyncing = true;
      try {
        const summary =
          mode === "freshness"
            ? await autoSync.runFreshnessSync()
            : await autoSync.runDeepExpansionSync();
        pino.info(summary, `Scheduled ${mode} catalog sync finished`);
        if (mode === "freshness") {
          pino.info(
            {
              newlyEmbedded: summary.vectorsIndexed,
              episodesSynced: summary.scheduleEpisodesSynced,
              refreshedAt: new Date().toISOString(),
            },
            "Weekly Personal Drops radar refreshed with latest releases & Upstash Vectors",
          );
        }
      } catch (err) {
        pino.error({ err, mode }, `Scheduled ${mode} catalog sync failed`);
      } finally {
        isCatalogSyncing = false;
      }
    };

    const freshnessMs = Math.round(env.CATALOG_FRESHNESS_INTERVAL_HOURS * 3_600_000);
    const deepMs = Math.round(env.CATALOG_DEEP_INTERVAL_DAYS * 86_400_000);

    // Wait 10 minutes after boot before first automatic freshness sync so deploys stay gentle on DB
    initialSyncTimer = setTimeout(() => void runLockedSync("freshness"), 10 * 60_000);
    freshnessSyncTimer = setInterval(() => void runLockedSync("freshness"), freshnessMs);
    deepSyncTimer = setInterval(() => void runLockedSync("deep"), deepMs);

    pino.info(
      {
        freshnessIntervalHours: env.CATALOG_FRESHNESS_INTERVAL_HOURS,
        deepIntervalDays: env.CATALOG_DEEP_INTERVAL_DAYS,
        hasTmdbKey: Boolean(env.TMDB_API_KEY),
        hasUpstashVector: Boolean(env.UPSTASH_VECTOR_REST_URL && env.UPSTASH_VECTOR_REST_TOKEN),
      },
      "Scheduled catalog auto-sync enabled",
    );
  }

  const shutdown = async (signal: string) => {
    pino.info({ signal }, "Shutting down CineBridge worker");
    clearInterval(pollTimer);
    if (initialSyncTimer) clearTimeout(initialSyncTimer);
    if (freshnessSyncTimer) clearInterval(freshnessSyncTimer);
    if (deepSyncTimer) clearInterval(deepSyncTimer);
    await domainWorker.close();
    await catalogSyncWorker.close();
    if (domainQueue) await domainQueue.close();
    if (syncQueue) await syncQueue.close();
    if (dlqQueue) await dlqQueue.close();
    if (prisma) await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
