import "reflect-metadata";
import { Container } from "inversify";
import { Redis } from "ioredis";
import {
  AdminCatalogOpsUseCase,
  AIMovieCompanionUseCase,
  AuthenticateSessionUseCase,
  BillingUseCase,
  CatalogProviderRegistry,
  CinemaDiaryUseCase,
  CinemaPartnerUseCase,
  CollectionUseCase,
  CommercialReadinessUseCase,
  CommunityExpansionUseCase,
  DeveloperPlatformUseCase,
  DiscoveryEnrichmentUseCase,
  GetAdminStatusUseCase,
  GetCurrentUserUseCase,
  GetSeriesSeasonsUseCase,
  GetTitleDetailUseCase,
  GetTrendingTitlesUseCase,
  GetUpcomingEpisodesUseCase,
  LoginUseCase,
  LogoutUseCase,
  ModerationUseCase,
  PersonalLibraryUseCase,
  RotateSessionUseCase,
  RunProviderSyncUseCase,
  SearchCatalogUseCase,
  SignUpUseCase,
  SocialUseCase,
  SyncCatalogItemUseCase,
  TYPES,
  type AIConfig,
  type AIProvider,
  type AIRepository,
  type AuthConfig,
  type AuditEventRepository,
  type AvailabilityProvider,
  type BillingRepository,
  type CacheService,
  type CatalogRepository,
  type CatalogRuntimeConfig,
  type CinemaProvider,
  type Clock,
  type CollectionRepository,
  type CommunityRepository,
  type DeveloperConfig,
  type DeveloperRepository,
  type DeveloperWebhookDispatcher,
  type DiaryRepository,
  type DiscoveryRepository,
  type HealthChecker,
  type Logger,
  type MalwareScanner,
  type MediaProcessor,
  type MovieMetadataProvider,
  type PartnerBookingRepository,
  type PasswordHasher,
  type PaymentProvider,
  type PersonalLibraryRepository,
  type ProviderOpsRepository,
  type SessionRepository,
  type SocialRepository,
  type StorageConfig,
  type StorageProvider,
  type TokenService,
  type TrailerProvider,
  type TVProvider,
  type UserRepository,
  type VectorStoreProvider,
} from "@cinebridge/application";
import type { ApiEnv } from "@cinebridge/config";
import {
  createPrismaClient,
  DB_TYPES,
  PrismaAIRepository,
  PrismaAuditEventRepository,
  PrismaBillingRepository,
  PrismaCatalogRepository,
  PrismaCollectionRepository,
  PrismaCommunityRepository,
  PrismaDeveloperRepository,
  PrismaDiaryRepository,
  PrismaDiscoveryRepository,
  PrismaHealthChecker,
  PrismaPartnerBookingRepository,
  PrismaPersonalLibraryRepository,
  PrismaProviderOpsRepository,
  PrismaSessionRepository,
  PrismaSocialRepository,
  PrismaUserRepository,
  type PrismaClient,
} from "@cinebridge/db";
import {
  AuthorizedCinemaPartnerProvider,
  HttpDeveloperWebhookDispatcher,
  InMemoryVectorStoreProvider,
  OpenAIProvider,
  RedisCacheService,
  S3StorageProvider,
  SharpMediaProcessor,
  SignatureMalwareScanner,
  StripePaymentProvider,
  TmdbMovieMetadataProvider,
  TmdbWatchProvidersAvailabilityProvider,
  TvMazeProvider,
  UpstashVectorStoreProvider,
  WatchmodeAvailabilityProvider,
  YouTubeTrailerProvider,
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
  diaryRepository?: DiaryRepository;
  discoveryRepository?: DiscoveryRepository;
  socialRepository?: SocialRepository;
  aiRepository?: AIRepository;
  aiProvider?: AIProvider;
  vectorStoreProvider?: VectorStoreProvider;
  aiConfig?: AIConfig;
  billingRepository?: BillingRepository;
  partnerBookingRepository?: PartnerBookingRepository;
  paymentProvider?: PaymentProvider;
  cinemaProvider?: CinemaProvider;
  developerRepository?: DeveloperRepository;
  developerWebhookDispatcher?: DeveloperWebhookDispatcher;
  developerConfig?: DeveloperConfig;
  communityRepository?: CommunityRepository;
  cacheService?: CacheService;
  storageProvider?: StorageProvider;
  storageConfig?: StorageConfig;
  mediaProcessor?: MediaProcessor;
  malwareScanner?: MalwareScanner;
  movieProviders?: MovieMetadataProvider[];
  tvProviders?: TVProvider[];
  availabilityProviders?: AvailabilityProvider[];
  trailerProviders?: TrailerProvider[];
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
  const storageConfig: StorageConfig = overrides.storageConfig ?? {
    privateBucket: env.STORAGE_BUCKET_PRIVATE,
    signedUrlTtlSeconds: 300,
    maxUploadBytes: 10 * 1024 * 1024, // 10 MB
  };
  const aiConfig: AIConfig = overrides.aiConfig ?? {
    dailyRequestLimit: env.AI_DAILY_REQUEST_LIMIT,
    dailyTokenLimit: env.AI_DAILY_TOKEN_LIMIT,
    vectorNamespace: env.UPSTASH_VECTOR_NAMESPACE,
  };
  const developerConfig: DeveloperConfig = overrides.developerConfig ?? {
    apiKeyPepper: env.SESSION_TOKEN_PEPPER,
    defaultMonthlyQuota: 1000,
    defaultRateLimitPerMinute: 60,
    webhookMaxRetries: 2,
  };

  container.bind<AuthConfig>(TYPES.AuthConfig).toConstantValue(authConfig);
  container.bind<CatalogRuntimeConfig>(TYPES.CatalogRuntimeConfig).toConstantValue(catalogConfig);
  container.bind<StorageConfig>(TYPES.StorageConfig).toConstantValue(storageConfig);
  container.bind<AIConfig>(TYPES.AIConfig).toConstantValue(aiConfig);
  container.bind<DeveloperConfig>(TYPES.DeveloperConfig).toConstantValue(developerConfig);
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
  const usingCustomDiaryRepo = Boolean(overrides.diaryRepository);
  const usingCustomDiscoveryRepo = Boolean(overrides.discoveryRepository);
  const usingCustomSocialRepo = Boolean(overrides.socialRepository);
  const usingCustomAIRepo = Boolean(overrides.aiRepository);
  const usingCustomBillingRepos = Boolean(
    overrides.billingRepository && overrides.partnerBookingRepository,
  );
  const usingCustomDeveloperRepo = Boolean(overrides.developerRepository);
  const usingCustomCommunityRepo = Boolean(overrides.communityRepository);

  let prisma: PrismaClient | null = null;
  if (
    !usingCustomIamRepos ||
    !usingCustomCatalogRepos ||
    !usingCustomLibraryRepos ||
    !usingCustomDiaryRepo ||
    !usingCustomDiscoveryRepo ||
    !usingCustomSocialRepo ||
    !usingCustomAIRepo ||
    !usingCustomBillingRepos ||
    !usingCustomDeveloperRepo ||
    !usingCustomCommunityRepo
  ) {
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

  if (usingCustomDiaryRepo) {
    container
      .bind<DiaryRepository>(TYPES.DiaryRepository)
      .toConstantValue(overrides.diaryRepository!);
  } else {
    container.bind<DiaryRepository>(TYPES.DiaryRepository).to(PrismaDiaryRepository);
  }

  if (usingCustomDiscoveryRepo) {
    container
      .bind<DiscoveryRepository>(TYPES.DiscoveryRepository)
      .toConstantValue(overrides.discoveryRepository!);
  } else {
    container.bind<DiscoveryRepository>(TYPES.DiscoveryRepository).to(PrismaDiscoveryRepository);
  }

  if (usingCustomSocialRepo) {
    container
      .bind<SocialRepository>(TYPES.SocialRepository)
      .toConstantValue(overrides.socialRepository!);
  } else {
    container.bind<SocialRepository>(TYPES.SocialRepository).to(PrismaSocialRepository);
  }

  if (usingCustomAIRepo) {
    container.bind<AIRepository>(TYPES.AIRepository).toConstantValue(overrides.aiRepository!);
  } else {
    container.bind<AIRepository>(TYPES.AIRepository).to(PrismaAIRepository);
  }

  if (usingCustomBillingRepos) {
    container
      .bind<BillingRepository>(TYPES.BillingRepository)
      .toConstantValue(overrides.billingRepository!);
    container
      .bind<PartnerBookingRepository>(TYPES.PartnerBookingRepository)
      .toConstantValue(overrides.partnerBookingRepository!);
  } else {
    container.bind<BillingRepository>(TYPES.BillingRepository).to(PrismaBillingRepository);
    container
      .bind<PartnerBookingRepository>(TYPES.PartnerBookingRepository)
      .to(PrismaPartnerBookingRepository);
  }

  if (usingCustomDeveloperRepo) {
    container
      .bind<DeveloperRepository>(TYPES.DeveloperRepository)
      .toConstantValue(overrides.developerRepository!);
  } else {
    container.bind<DeveloperRepository>(TYPES.DeveloperRepository).to(PrismaDeveloperRepository);
  }

  if (usingCustomCommunityRepo) {
    container
      .bind<CommunityRepository>(TYPES.CommunityRepository)
      .toConstantValue(overrides.communityRepository!);
  } else {
    container.bind<CommunityRepository>(TYPES.CommunityRepository).to(PrismaCommunityRepository);
  }

  container
    .bind<HealthChecker>(TYPES.HealthChecker)
    .toConstantValue(
      overrides.healthChecker ??
        (prisma ? new PrismaHealthChecker(prisma) : { checkDatabase: async () => "in-memory" }),
    );

  // Cache service
  let redis: Redis | null = null;
  if (overrides.cacheService) {
    container.bind<CacheService>(TYPES.CacheService).toConstantValue(overrides.cacheService);
  } else {
    redis =
      overrides.redis ??
      new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, family: 0 });
    container.bind<CacheService>(TYPES.CacheService).toConstantValue(new RedisCacheService(redis));
  }

  // Private Media Storage & Security Pipeline
  container
    .bind<StorageProvider>(TYPES.StorageProvider)
    .toConstantValue(
      overrides.storageProvider ??
        new S3StorageProvider({
          endpoint: env.STORAGE_ENDPOINT,
          region: env.STORAGE_REGION,
          accessKeyId: env.STORAGE_ACCESS_KEY_ID,
          secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
          forcePathStyle: true,
        }),
    );
  container
    .bind<MediaProcessor>(TYPES.MediaProcessor)
    .toConstantValue(overrides.mediaProcessor ?? new SharpMediaProcessor());
  container
    .bind<MalwareScanner>(TYPES.MalwareScanner)
    .toConstantValue(overrides.malwareScanner ?? new SignatureMalwareScanner());

  // Multi-injected external catalog providers (Specification Section 08)
  const movieProviders = overrides.movieProviders ?? [
    new TmdbMovieMetadataProvider({
      apiKey: env.TMDB_API_KEY,
      baseUrl: env.TMDB_API_BASE_URL,
      commercialAllowed: env.TMDB_COMMERCIAL_LICENSED,
    }),
  ];
  for (const provider of movieProviders) {
    container.bind<MovieMetadataProvider>(TYPES.MovieMetadataProvider).toConstantValue(provider);
  }

  const tvProviders = overrides.tvProviders ?? [
    new TvMazeProvider({
      apiKey: env.TVMAZE_API_KEY,
      baseUrl: env.TVMAZE_API_BASE_URL,
      commercialAllowed: env.TVMAZE_COMMERCIAL_LICENSED,
    }),
  ];
  for (const provider of tvProviders) {
    container.bind<TVProvider>(TYPES.TVProvider).toConstantValue(provider);
  }

  const availabilityProviders = overrides.availabilityProviders ?? [
    new TmdbWatchProvidersAvailabilityProvider({
      apiKey: env.TMDB_API_KEY,
      baseUrl: env.TMDB_API_BASE_URL,
      commercialAllowed: true,
    }),
    new WatchmodeAvailabilityProvider({
      apiKey: env.WATCHMODE_API_KEY,
      baseUrl: env.WATCHMODE_API_BASE_URL,
      commercialAllowed: env.WATCHMODE_COMMERCIAL_LICENSED,
    }),
  ];
  for (const provider of availabilityProviders) {
    container.bind<AvailabilityProvider>(TYPES.AvailabilityProvider).toConstantValue(provider);
  }

  const trailerProviders = overrides.trailerProviders ?? [
    new YouTubeTrailerProvider({
      apiKey: env.YOUTUBE_API_KEY,
      baseUrl: env.YOUTUBE_API_BASE_URL,
    }),
  ];
  for (const provider of trailerProviders) {
    container.bind<TrailerProvider>(TYPES.TrailerProvider).toConstantValue(provider);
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

  // Cinema Diary Use Case
  container.bind<CinemaDiaryUseCase>(TYPES.CinemaDiaryUseCase).to(CinemaDiaryUseCase);

  // Discovery Enrichment Use Case
  container
    .bind<DiscoveryEnrichmentUseCase>(TYPES.DiscoveryEnrichmentUseCase)
    .to(DiscoveryEnrichmentUseCase);

  // AI Movie Companion & Upstash Vector Providers
  container.bind<AIProvider>(TYPES.AIProvider).toConstantValue(
    overrides.aiProvider ??
      new OpenAIProvider({
        apiKey: env.OPENAI_API_KEY,
        baseUrl: env.OPENAI_API_BASE_URL,
        model: env.OPENAI_MODEL,
        embeddingModel: env.OPENAI_EMBEDDING_MODEL,
        embeddingDimensions: env.UPSTASH_VECTOR_DIMENSIONS,
      }),
  );
  container.bind<VectorStoreProvider>(TYPES.VectorStoreProvider).toConstantValue(
    overrides.vectorStoreProvider ??
      (env.UPSTASH_VECTOR_REST_URL && env.UPSTASH_VECTOR_REST_TOKEN
        ? new UpstashVectorStoreProvider({
            url: env.UPSTASH_VECTOR_REST_URL,
            token: env.UPSTASH_VECTOR_REST_TOKEN,
            defaultNamespace: env.UPSTASH_VECTOR_NAMESPACE,
          })
        : new InMemoryVectorStoreProvider()),
  );

  // Social & Moderation Use Cases
  container.bind<SocialUseCase>(TYPES.SocialUseCase).to(SocialUseCase);
  container.bind<ModerationUseCase>(TYPES.ModerationUseCase).to(ModerationUseCase);

  // AI Movie Companion Use Case
  container
    .bind<AIMovieCompanionUseCase>(TYPES.AIMovieCompanionUseCase)
    .to(AIMovieCompanionUseCase);

  // Billing, Entitlements, Partnerships & Commercial Rights Gate
  container.bind<PaymentProvider>(TYPES.PaymentProvider).toConstantValue(
    overrides.paymentProvider ??
      new StripePaymentProvider({
        secretKey: env.STRIPE_SECRET_KEY,
        webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      }),
  );
  container.bind<CinemaProvider>(TYPES.CinemaProvider).toConstantValue(
    overrides.cinemaProvider ??
      new AuthorizedCinemaPartnerProvider({
        webhookSecret: env.PARTNER_WEBHOOK_SECRET,
      }),
  );
  container.bind<BillingUseCase>(TYPES.BillingUseCase).to(BillingUseCase);
  container.bind<CinemaPartnerUseCase>(TYPES.CinemaPartnerUseCase).to(CinemaPartnerUseCase);
  container
    .bind<CommercialReadinessUseCase>(TYPES.CommercialReadinessUseCase)
    .to(CommercialReadinessUseCase);

  // Licensed Developer Platform
  container
    .bind<DeveloperWebhookDispatcher>(TYPES.DeveloperWebhookDispatcher)
    .toConstantValue(overrides.developerWebhookDispatcher ?? new HttpDeveloperWebhookDispatcher());
  container
    .bind<DeveloperPlatformUseCase>(TYPES.DeveloperPlatformUseCase)
    .to(DeveloperPlatformUseCase);

  // Phase 10: Film Clubs, Movie Night Outings & Milestones
  container
    .bind<CommunityExpansionUseCase>(TYPES.CommunityExpansionUseCase)
    .to(CommunityExpansionUseCase);

  return { container, prisma, redis, pino: pinoInstance };
}
