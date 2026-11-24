import { injectable } from "inversify";
import { Worker, type ConnectionOptions, type Job, type Queue } from "bullmq";
import type { EventPublisher, Logger } from "@cinebridge/application";
import type { OutboxEvent } from "@cinebridge/domain";

export const DOMAIN_EVENTS_QUEUE = "cinebridge-domain-events";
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
      // Phase 2+ registers domain event handlers (sync triggers, notifications, etc.)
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
