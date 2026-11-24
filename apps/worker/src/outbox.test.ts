import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { TYPES, type DispatchOutboxEventsUseCase } from "@cinebridge/application";
import { parseWorkerEnv } from "@cinebridge/config";
import {
  FakeClock,
  InMemoryCatalogRepository,
  InMemoryEventPublisher,
  InMemoryOutboxEventRepository,
  InMemoryProviderOpsRepository,
  SilentLogger,
} from "@cinebridge/testing";
import { createWorkerContainer } from "./container.js";

describe("Worker Outbox Dispatcher (InversifyJS)", () => {
  const env = parseWorkerEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
  });

  it("publishes pending outbox events and marks them PUBLISHED", async () => {
    const clock = new FakeClock(new Date("2026-11-24T12:00:00.000Z"));
    const outboxRepo = new InMemoryOutboxEventRepository();
    const publisher = new InMemoryEventPublisher();
    const logger = new SilentLogger();

    const event = outboxRepo.enqueue({
      aggregateType: "User",
      aggregateId: "user-1",
      eventType: "iam.user.registered",
      payload: { username: "nino" },
    });
    event.nextAttemptAt = clock.now();

    const { container } = createWorkerContainer(env, {
      outboxEventRepository: outboxRepo,
      catalogRepository: new InMemoryCatalogRepository(),
      providerOpsRepository: new InMemoryProviderOpsRepository(),
      eventPublisher: publisher,
      clock,
      logger,
    });

    const useCase = container.get<DispatchOutboxEventsUseCase>(TYPES.DispatchOutboxEventsUseCase);
    const result = await useCase.execute(10);

    expect(result).toEqual({ claimed: 1, published: 1, failed: 0 });
    expect(publisher.published).toHaveLength(1);
    expect(outboxRepo.events[0]?.status).toBe("PUBLISHED");
  });

  it("retries failed publishes with exponential backoff and marks FAILED after max attempts", async () => {
    const clock = new FakeClock(new Date("2026-11-24T12:00:00.000Z"));
    const outboxRepo = new InMemoryOutboxEventRepository();
    const publisher = new InMemoryEventPublisher();
    publisher.failNextCount = 5;

    const event = outboxRepo.enqueue({
      aggregateType: "User",
      aggregateId: "user-2",
      eventType: "iam.user.registered",
      payload: { username: "dato" },
    });
    event.nextAttemptAt = clock.now();

    const { container } = createWorkerContainer(env, {
      outboxEventRepository: outboxRepo,
      catalogRepository: new InMemoryCatalogRepository(),
      providerOpsRepository: new InMemoryProviderOpsRepository(),
      eventPublisher: publisher,
      clock,
      logger: new SilentLogger(),
    });
    const useCase = container.get<DispatchOutboxEventsUseCase>(TYPES.DispatchOutboxEventsUseCase);

    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await useCase.execute(10);
      expect(res.failed).toBe(1);
      clock.advanceSeconds(60);
    }

    expect(outboxRepo.events[0]?.attempts).toBe(5);
    expect(outboxRepo.events[0]?.status).toBe("FAILED");
    expect(outboxRepo.events[0]?.lastError).toContain("Simulated queue publish failure");
  });
});
