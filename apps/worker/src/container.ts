import "reflect-metadata";
import { Container, injectable } from "inversify";
import { Queue } from "bullmq";
import pino, { type Logger as PinoInstance } from "pino";
import {
  CatalogProviderRegistry,
  DispatchOutboxEventsUseCase,
  RunProviderSyncUseCase,
  SyncCatalogItemUseCase,
  TYPES,
  type CatalogRepository,
  type CatalogRuntimeConfig,
  type Clock,
  type EventPublisher,
  type Logger,
  type MovieMetadataProvider,
  type OutboxEventRepository,
  type ProviderOpsRepository,
  type TVProvider,
} from "@cinebridge/application";
import type { WorkerEnv } from "@cinebridge/config";
import {
  createPrismaClient,
  DB_TYPES,
  PrismaCatalogRepository,
  PrismaOutboxEventRepository,
  PrismaProviderOpsRepository,
  type PrismaClient,
} from "@cinebridge/db";
import { TmdbMovieMetadataProvider, TvMazeProvider } from "@cinebridge/integrations";
import {
  BullMqEventPublisher,
  CATALOG_SYNC_QUEUE,
  DOMAIN_EVENTS_DLQ,
  DOMAIN_EVENTS_QUEUE,
} from "./queues.js";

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
  catalogRepository?: CatalogRepository;
  providerOpsRepository?: ProviderOpsRepository;
  eventPublisher?: EventPublisher;
  movieProviders?: MovieMetadataProvider[];
  tvProviders?: TVProvider[];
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
  container
    .bind<CatalogRuntimeConfig>(TYPES.CatalogRuntimeConfig)
    .toConstantValue({ commercialMode: env.COMMERCIAL_MODE });

  const needsPrisma =
    !overrides.outboxEventRepository ||
    !overrides.catalogRepository ||
    !overrides.providerOpsRepository;

  let prisma: PrismaClient | null = null;
  if (needsPrisma) {
    prisma = createPrismaClient(env.DATABASE_URL);
    container.bind<PrismaClient>(DB_TYPES.PrismaClient).toConstantValue(prisma);
  }

  if (overrides.outboxEventRepository) {
    container
      .bind<OutboxEventRepository>(TYPES.OutboxEventRepository)
      .toConstantValue(overrides.outboxEventRepository);
  } else {
    container
      .bind<OutboxEventRepository>(TYPES.OutboxEventRepository)
      .to(PrismaOutboxEventRepository);
  }

  if (overrides.catalogRepository) {
    container
      .bind<CatalogRepository>(TYPES.CatalogRepository)
      .toConstantValue(overrides.catalogRepository);
  } else {
    container.bind<CatalogRepository>(TYPES.CatalogRepository).to(PrismaCatalogRepository);
  }

  if (overrides.providerOpsRepository) {
    container
      .bind<ProviderOpsRepository>(TYPES.ProviderOpsRepository)
      .toConstantValue(overrides.providerOpsRepository);
  } else {
    container
      .bind<ProviderOpsRepository>(TYPES.ProviderOpsRepository)
      .to(PrismaProviderOpsRepository);
  }

  const movieProviders = overrides.movieProviders ?? [
    new TmdbMovieMetadataProvider({
      apiKey: env.TMDB_API_KEY,
      baseUrl: env.TMDB_API_BASE_URL,
      commercialAllowed: env.TMDB_COMMERCIAL_LICENSED,
    }),
  ];
  for (const p of movieProviders) {
    container.bind<MovieMetadataProvider>(TYPES.MovieMetadataProvider).toConstantValue(p);
  }

  const tvProviders = overrides.tvProviders ?? [
    new TvMazeProvider({
      apiKey: env.TVMAZE_API_KEY,
      baseUrl: env.TVMAZE_API_BASE_URL,
      commercialAllowed: env.TVMAZE_COMMERCIAL_LICENSED,
    }),
  ];
  for (const p of tvProviders) {
    container.bind<TVProvider>(TYPES.TVProvider).toConstantValue(p);
  }

  container
    .bind<CatalogProviderRegistry>(TYPES.CatalogProviderRegistry)
    .to(CatalogProviderRegistry);

  let domainQueue: Queue | null = null;
  let syncQueue: Queue | null = null;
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
      ...(redisUrl.username ? { username: decodeURIComponent(redisUrl.username) } : {}),
      ...(redisUrl.password ? { password: decodeURIComponent(redisUrl.password) } : {}),
      ...(redisUrl.protocol === "rediss:" ? { tls: {} } : {}),
      family: 0,
      maxRetriesPerRequest: null,
    };
    domainQueue = new Queue(DOMAIN_EVENTS_QUEUE, { connection });
    syncQueue = new Queue(CATALOG_SYNC_QUEUE, { connection });
    dlqQueue = new Queue(DOMAIN_EVENTS_DLQ, { connection });
    container
      .bind<EventPublisher>(TYPES.EventPublisher)
      .toConstantValue(new BullMqEventPublisher(domainQueue));
  }

  container
    .bind<DispatchOutboxEventsUseCase>(TYPES.DispatchOutboxEventsUseCase)
    .to(DispatchOutboxEventsUseCase);
  container.bind<SyncCatalogItemUseCase>(TYPES.SyncCatalogItemUseCase).to(SyncCatalogItemUseCase);
  container.bind<RunProviderSyncUseCase>(TYPES.RunProviderSyncUseCase).to(RunProviderSyncUseCase);

  return { container, prisma, domainQueue, syncQueue, dlqQueue, logger, pino: pinoInstance };
}
