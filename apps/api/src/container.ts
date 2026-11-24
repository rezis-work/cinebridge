import "reflect-metadata";
import { Container } from "inversify";
import { Redis } from "ioredis";
import {
  AdminCatalogOpsUseCase,
  AuthenticateSessionUseCase,
  CatalogProviderRegistry,
  CollectionUseCase,
  GetAdminStatusUseCase,
  GetCurrentUserUseCase,
  GetSeriesSeasonsUseCase,
  GetTitleDetailUseCase,
  GetTrendingTitlesUseCase,
  GetUpcomingEpisodesUseCase,
  LoginUseCase,
  LogoutUseCase,
  PersonalLibraryUseCase,
  RotateSessionUseCase,
  RunProviderSyncUseCase,
  SearchCatalogUseCase,
  SignUpUseCase,
  SyncCatalogItemUseCase,
  TYPES,
  type AuthConfig,
  type AuditEventRepository,
  type CacheService,
  type CatalogRepository,
  type CatalogRuntimeConfig,
  type Clock,
  type CollectionRepository,
  type HealthChecker,
  type Logger,
  type MovieMetadataProvider,
  type PasswordHasher,
  type PersonalLibraryRepository,
  type ProviderOpsRepository,
  type SessionRepository,
  type TokenService,
  type TVProvider,
  type UserRepository,
} from "@cinebridge/application";
import type { ApiEnv } from "@cinebridge/config";
import {
  createPrismaClient,
  DB_TYPES,
  PrismaAuditEventRepository,
  PrismaCatalogRepository,
  PrismaCollectionRepository,
  PrismaHealthChecker,
  PrismaPersonalLibraryRepository,
  PrismaProviderOpsRepository,
  PrismaSessionRepository,
  PrismaUserRepository,
  type PrismaClient,
} from "@cinebridge/db";
import {
  RedisCacheService,
  TmdbMovieMetadataProvider,
  TvMazeProvider,
} from "@cinebridge/integrations";
import {
  Argon2PasswordHasher,
  createPinoInstance,
  HmacTokenService,
  PinoLoggerAdapter,
  SystemClock,
} from "./infrastructure/security.js";

export interface ApiContainerOverrides {
  prisma?: PrismaClient;
  redis?: Redis;
  userRepository?: UserRepository;
  sessionRepository?: SessionRepository;
  auditEventRepository?: AuditEventRepository;
  catalogRepository?: CatalogRepository;
  providerOpsRepository?: ProviderOpsRepository;
  personalLibraryRepository?: PersonalLibraryRepository;
  collectionRepository?: CollectionRepository;
  cacheService?: CacheService;
  movieProviders?: MovieMetadataProvider[];
  tvProviders?: TVProvider[];
  passwordHasher?: PasswordHasher;
  tokenService?: TokenService;
  clock?: Clock;
  logger?: Logger;
  healthChecker?: HealthChecker;
}

export interface ApiComposition {
  container: Container;
  prisma: PrismaClient | null;
  redis: Redis | null;
  pino: ReturnType<typeof createPinoInstance>;
}

/**
 * InversifyJS composition root for the API server.
 * Business logic inside packages/domain and packages/application never accesses this container directly.
 */
export function createApiContainer(
  env: ApiEnv,
  overrides: ApiContainerOverrides = {},
): ApiComposition {
  const container = new Container({ defaultScope: "Singleton" });
  const pinoInstance = createPinoInstance(env.LOG_LEVEL);

  const authConfig: AuthConfig = {
    sessionTtlSeconds: env.SESSION_TTL_SECONDS,
    requireAdminMfa: env.ADMIN_REQUIRE_MFA,
  };
  const catalogConfig: CatalogRuntimeConfig = {
    commercialMode: env.COMMERCIAL_MODE,
  };

  container.bind<AuthConfig>(TYPES.AuthConfig).toConstantValue(authConfig);
  container.bind<CatalogRuntimeConfig>(TYPES.CatalogRuntimeConfig).toConstantValue(catalogConfig);
  container.bind<Clock>(TYPES.Clock).toConstantValue(overrides.clock ?? new SystemClock());
  container
    .bind<Logger>(TYPES.Logger)
    .toConstantValue(overrides.logger ?? new PinoLoggerAdapter(pinoInstance));
  container
    .bind<PasswordHasher>(TYPES.PasswordHasher)
    .toConstantValue(overrides.passwordHasher ?? new Argon2PasswordHasher());
  container
    .bind<TokenService>(TYPES.TokenService)
    .toConstantValue(overrides.tokenService ?? new HmacTokenService(env.SESSION_TOKEN_PEPPER));

  const usingCustomIamRepos = Boolean(
    overrides.userRepository && overrides.sessionRepository && overrides.auditEventRepository,
  );
  const usingCustomCatalogRepos = Boolean(
    overrides.catalogRepository && overrides.providerOpsRepository,
  );
  const usingCustomLibraryRepos = Boolean(
    overrides.personalLibraryRepository && overrides.collectionRepository,
  );

  let prisma: PrismaClient | null = null;
  if (!usingCustomIamRepos || !usingCustomCatalogRepos || !usingCustomLibraryRepos) {
    prisma = overrides.prisma ?? createPrismaClient(env.DATABASE_URL);
    container.bind<PrismaClient>(DB_TYPES.PrismaClient).toConstantValue(prisma);
  }

  if (usingCustomIamRepos) {
    container.bind<UserRepository>(TYPES.UserRepository).toConstantValue(overrides.userRepository!);
    container
      .bind<SessionRepository>(TYPES.SessionRepository)
      .toConstantValue(overrides.sessionRepository!);
    container
      .bind<AuditEventRepository>(TYPES.AuditEventRepository)
      .toConstantValue(overrides.auditEventRepository!);
  } else {
    container.bind<UserRepository>(TYPES.UserRepository).to(PrismaUserRepository);
    container.bind<SessionRepository>(TYPES.SessionRepository).to(PrismaSessionRepository);
    container
      .bind<AuditEventRepository>(TYPES.AuditEventRepository)
      .to(PrismaAuditEventRepository);
  }

  if (usingCustomCatalogRepos) {
    container
      .bind<CatalogRepository>(TYPES.CatalogRepository)
      .toConstantValue(overrides.catalogRepository!);
    container
      .bind<ProviderOpsRepository>(TYPES.ProviderOpsRepository)
      .toConstantValue(overrides.providerOpsRepository!);
  } else {
    container.bind<CatalogRepository>(TYPES.CatalogRepository).to(PrismaCatalogRepository);
    container
      .bind<ProviderOpsRepository>(TYPES.ProviderOpsRepository)
      .to(PrismaProviderOpsRepository);
  }

  if (usingCustomLibraryRepos) {
    container
      .bind<PersonalLibraryRepository>(TYPES.PersonalLibraryRepository)
      .toConstantValue(overrides.personalLibraryRepository!);
    container
      .bind<CollectionRepository>(TYPES.CollectionRepository)
      .toConstantValue(overrides.collectionRepository!);
  } else {
    container
      .bind<PersonalLibraryRepository>(TYPES.PersonalLibraryRepository)
      .to(PrismaPersonalLibraryRepository);
    container.bind<CollectionRepository>(TYPES.CollectionRepository).to(PrismaCollectionRepository);
  }

  container
    .bind<HealthChecker>(TYPES.HealthChecker)
    .toConstantValue(
      overrides.healthChecker ??
        (prisma ? new PrismaHealthChecker(prisma) : { checkDatabase: async () => "in-memory" }),
    );

  // Cache service (Redis in runtime, overrideable in tests)
  let redis: Redis | null = null;
  if (overrides.cacheService) {
    container.bind<CacheService>(TYPES.CacheService).toConstantValue(overrides.cacheService);
  } else {
    redis =
      overrides.redis ?? new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    container.bind<CacheService>(TYPES.CacheService).toConstantValue(new RedisCacheService(redis));
  }

  // Multi-injected external catalog providers (Specification Section 08)
  const movieProviders = overrides.movieProviders ?? [
    new TmdbMovieMetadataProvider({
      apiKey: env.TMDB_API_KEY,
      baseUrl: env.TMDB_API_BASE_URL,
      commercialAllowed: false,
    }),
  ];
  for (const provider of movieProviders) {
    container.bind<MovieMetadataProvider>(TYPES.MovieMetadataProvider).toConstantValue(provider);
  }

  const tvProviders = overrides.tvProviders ?? [
    new TvMazeProvider({
      baseUrl: env.TVMAZE_API_BASE_URL,
      commercialAllowed: false,
    }),
  ];
  for (const provider of tvProviders) {
    container.bind<TVProvider>(TYPES.TVProvider).toConstantValue(provider);
  }

  container
    .bind<CatalogProviderRegistry>(TYPES.CatalogProviderRegistry)
    .to(CatalogProviderRegistry);

  // IAM Use cases
  container.bind<SignUpUseCase>(TYPES.SignUpUseCase).to(SignUpUseCase);
  container.bind<LoginUseCase>(TYPES.LoginUseCase).to(LoginUseCase);
  container.bind<LogoutUseCase>(TYPES.LogoutUseCase).to(LogoutUseCase);
  container.bind<RotateSessionUseCase>(TYPES.RotateSessionUseCase).to(RotateSessionUseCase);
  container
    .bind<AuthenticateSessionUseCase>(TYPES.AuthenticateSessionUseCase)
    .to(AuthenticateSessionUseCase);
  container.bind<GetCurrentUserUseCase>(TYPES.GetCurrentUserUseCase).to(GetCurrentUserUseCase);
  container.bind<GetAdminStatusUseCase>(TYPES.GetAdminStatusUseCase).to(GetAdminStatusUseCase);

  // Catalog & Search Use cases
  container.bind<SyncCatalogItemUseCase>(TYPES.SyncCatalogItemUseCase).to(SyncCatalogItemUseCase);
  container.bind<RunProviderSyncUseCase>(TYPES.RunProviderSyncUseCase).to(RunProviderSyncUseCase);
  container.bind<SearchCatalogUseCase>(TYPES.SearchCatalogUseCase).to(SearchCatalogUseCase);
  container.bind<GetTitleDetailUseCase>(TYPES.GetTitleDetailUseCase).to(GetTitleDetailUseCase);
  container
    .bind<GetTrendingTitlesUseCase>(TYPES.GetTrendingTitlesUseCase)
    .to(GetTrendingTitlesUseCase);
  container
    .bind<GetSeriesSeasonsUseCase>(TYPES.GetSeriesSeasonsUseCase)
    .to(GetSeriesSeasonsUseCase);
  container
    .bind<GetUpcomingEpisodesUseCase>(TYPES.GetUpcomingEpisodesUseCase)
    .to(GetUpcomingEpisodesUseCase);
  container.bind<AdminCatalogOpsUseCase>(TYPES.AdminCatalogOpsUseCase).to(AdminCatalogOpsUseCase);

  // Personal Library & Collections Use cases
  container.bind<PersonalLibraryUseCase>(TYPES.PersonalLibraryUseCase).to(PersonalLibraryUseCase);
  container.bind<CollectionUseCase>(TYPES.CollectionUseCase).to(CollectionUseCase);

  return { container, prisma, redis, pino: pinoInstance };
}
