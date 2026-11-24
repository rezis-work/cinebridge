import "reflect-metadata";
import { Container, injectable } from "inversify";
import { Queue } from "bullmq";
import pino, { type Logger as PinoInstance } from "pino";
import {
  DispatchOutboxEventsUseCase,
  TYPES,
  type Clock,
  type EventPublisher,
  type Logger,
  type OutboxEventRepository,
} from "@cinebridge/application";
import type { WorkerEnv } from "@cinebridge/config";
import {
  createPrismaClient,
  DB_TYPES,
  PrismaOutboxEventRepository,
  type PrismaClient,
} from "@cinebridge/db";
import { BullMqEventPublisher, DOMAIN_EVENTS_DLQ, DOMAIN_EVENTS_QUEUE } from "./queues.js";

@injectable()
class WorkerClock implements Clock {
  now(): Date {
    return new Date();
  }
}

@injectable()
class WorkerPinoLogger implements Logger {
  constructor(private readonly instance: PinoInstance) {}

  info(msg: string, context?: Record<string, unknown>): void {
    this.instance.info(context ?? {}, msg);
  }
  warn(msg: string, context?: Record<string, unknown>): void {
    this.instance.warn(context ?? {}, msg);
  }
  error(msg: string, context?: Record<string, unknown>): void {
    this.instance.error(context ?? {}, msg);
  }
  debug(msg: string, context?: Record<string, unknown>): void {
    this.instance.debug(context ?? {}, msg);
  }
}

export interface WorkerContainerOverrides {
  outboxEventRepository?: OutboxEventRepository;
  eventPublisher?: EventPublisher;
  clock?: Clock;
  logger?: Logger;
}

export function createWorkerContainer(
  env: WorkerEnv,
  overrides: WorkerContainerOverrides = {},
) {
  const container = new Container({ defaultScope: "Singleton" });
  const pinoInstance = pino({
    level: env.LOG_LEVEL,
    redact: ["*.password", "*.token", "*.secret"],
  });

  const logger = overrides.logger ?? new WorkerPinoLogger(pinoInstance);
  container.bind<Clock>(TYPES.Clock).toConstantValue(overrides.clock ?? new WorkerClock());
  container.bind<Logger>(TYPES.Logger).toConstantValue(logger);

  let prisma: PrismaClient | null = null;
  if (overrides.outboxEventRepository) {
    container
      .bind<OutboxEventRepository>(TYPES.OutboxEventRepository)
      .toConstantValue(overrides.outboxEventRepository);
  } else {
    prisma = createPrismaClient(env.DATABASE_URL);
    container.bind<PrismaClient>(DB_TYPES.PrismaClient).toConstantValue(prisma);
    container
      .bind<OutboxEventRepository>(TYPES.OutboxEventRepository)
      .to(PrismaOutboxEventRepository);
  }

  let domainQueue: Queue | null = null;
  let dlqQueue: Queue | null = null;

  if (overrides.eventPublisher) {
    container
      .bind<EventPublisher>(TYPES.EventPublisher)
      .toConstantValue(overrides.eventPublisher);
  } else {
    const redisUrl = new URL(env.REDIS_URL);
    const connection = {
      host: redisUrl.hostname,
      port: Number(redisUrl.port || 6379),
      ...(redisUrl.password ? { password: decodeURIComponent(redisUrl.password) } : {}),
    };
    domainQueue = new Queue(DOMAIN_EVENTS_QUEUE, { connection });
    dlqQueue = new Queue(DOMAIN_EVENTS_DLQ, { connection });
    container
      .bind<EventPublisher>(TYPES.EventPublisher)
      .toConstantValue(new BullMqEventPublisher(domainQueue));
  }

  container
    .bind<DispatchOutboxEventsUseCase>(TYPES.DispatchOutboxEventsUseCase)
    .to(DispatchOutboxEventsUseCase);

  return { container, prisma, domainQueue, dlqQueue, logger, pino: pinoInstance };
}
