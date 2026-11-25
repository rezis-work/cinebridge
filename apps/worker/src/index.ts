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

  const shutdown = async (signal: string) => {
    pino.info({ signal }, "Shutting down CineBridge worker");
    clearInterval(pollTimer);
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
