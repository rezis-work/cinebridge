import { inject, injectable } from "inversify";
import { TYPES } from "../tokens.js";
import type { OutboxEventRepository } from "../ports/repositories.js";
import type { Clock, EventPublisher, Logger } from "../ports/services.js";

const MAX_OUTBOX_ATTEMPTS = 5;

export interface DispatchOutboxResult {
  claimed: number;
  published: number;
  failed: number;
}

@injectable()
export class DispatchOutboxEventsUseCase {
  constructor(
    @inject(TYPES.OutboxEventRepository) private readonly outboxRepo: OutboxEventRepository,
    @inject(TYPES.EventPublisher) private readonly publisher: EventPublisher,
    @inject(TYPES.Clock) private readonly clock: Clock,
    @inject(TYPES.Logger) private readonly logger: Logger,
  ) {}

  async execute(batchSize = 25): Promise<DispatchOutboxResult> {
    const now = this.clock.now();
    const events = await this.outboxRepo.claimPendingBatch(batchSize, now);
    let published = 0;
    let failed = 0;

    for (const event of events) {
      try {
        await this.publisher.publish(event);
        await this.outboxRepo.markPublished(event.id, this.clock.now());
        published += 1;
      } catch (err) {
        failed += 1;
        const nextAttemptNumber = event.attempts + 1;
        const message = err instanceof Error ? err.message : "Unknown publish error";
        const nextAttemptAt =
          nextAttemptNumber >= MAX_OUTBOX_ATTEMPTS
            ? null
            : new Date(this.clock.now().getTime() + Math.pow(2, nextAttemptNumber) * 1000);

        await this.outboxRepo.markFailed(event.id, message, nextAttemptAt);
        this.logger.error("Failed to publish outbox event", {
          outboxEventId: event.id,
          eventType: event.eventType,
          attempts: nextAttemptNumber,
          deadLettered: nextAttemptAt === null,
        });
      }
    }

    return { claimed: events.length, published, failed };
  }
}
