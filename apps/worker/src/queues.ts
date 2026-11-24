import { injectable } from "inversify";
import { Worker, type ConnectionOptions, type Job, type Queue } from "bullmq";
import type {
  EventPublisher,
  Logger,
  RunProviderSyncInput,
  RunProviderSyncUseCase,
} from "@cinebridge/application";
import type { OutboxEvent } from "@cinebridge/domain";

export const DOMAIN_EVENTS_QUEUE = "cinebridge-domain-events";
export const CATALOG_SYNC_QUEUE = "cinebridge-catalog-sync";
export const DOMAIN_EVENTS_DLQ = "cinebridge-domain-events-dlq";

@injectable()
export class BullMqEventPublisher implements EventPublisher {
  constructor(private readonly queue: Queue) {}

  async publish(event: OutboxEvent): Promise<void> {
    await this.queue.add(
      event.eventType,
      {
        outboxEventId: event.id,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        eventType: event.eventType,
        payload: event.payload,
        createdAt: event.createdAt.toISOString(),
      },
      {
        jobId: event.id,
        attempts: 5,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: 500,
        removeOnFail: false,
      },
    );
  }
}

export function createDomainEventsWorker(
  connection: ConnectionOptions,
  dlq: Queue,
  logger: Logger,
): Worker {
  const worker = new Worker(
    DOMAIN_EVENTS_QUEUE,
    async (job: Job) => {
      logger.info("Processing domain event job", {
        jobId: job.id,
        eventType: job.name,
        attemptsMade: job.attemptsMade,
      });
    },
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    logger.error("Domain event job failed", {
      jobId: job.id,
      eventType: job.name,
      attemptsMade: job.attemptsMade,
      maxAttempts,
      error: err.message,
    });

    if (job.attemptsMade >= maxAttempts) {
      await dlq.add(
        `dlq:${job.name}`,
        {
          originalJobId: job.id,
          originalQueue: DOMAIN_EVENTS_QUEUE,
          data: job.data,
          failedReason: err.message,
          failedAt: new Date().toISOString(),
        },
        { removeOnComplete: false },
      );
      logger.warn("Forwarded exhausted job to dead-letter queue", {
        jobId: job.id,
        eventType: job.name,
      });
    }
  });

  return worker;
}

export function createCatalogSyncWorker(
  connection: ConnectionOptions,
  runProviderSync: RunProviderSyncUseCase,
  dlq: Queue,
  logger: Logger,
): Worker {
  const worker = new Worker<RunProviderSyncInput>(
    CATALOG_SYNC_QUEUE,
    async (job: Job<RunProviderSyncInput>) => {
      logger.info("Starting catalog sync job", {
        jobId: job.id,
        providerId: job.data.providerId,
        mode: job.data.mode,
      });
      const result = await runProviderSync.execute(job.data);
      logger.info("Completed catalog sync job", {
        jobId: job.id,
        syncJobId: result.id,
        itemsProcessed: result.itemsProcessed,
        itemsCreated: result.itemsCreated,
        itemsUpdated: result.itemsUpdated,
      });
      return result;
    },
    {
      connection,
      concurrency: 2,
    },
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= maxAttempts) {
      await dlq.add(
        `dlq:catalog-sync:${job.data.providerId}`,
        {
          originalJobId: job.id,
          originalQueue: CATALOG_SYNC_QUEUE,
          data: job.data,
          failedReason: err.message,
          failedAt: new Date().toISOString(),
        },
        { removeOnComplete: false },
      );
    }
  });

  return worker;
}
