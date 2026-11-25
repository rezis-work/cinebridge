export const TYPES = {
  // Core infrastructure
  Clock: Symbol.for("Clock"),
  Logger: Symbol.for("Logger"),
  PasswordHasher: Symbol.for("PasswordHasher"),
  TokenService: Symbol.for("TokenService"),
  EventPublisher: Symbol.for("EventPublisher"),
  AuthConfig: Symbol.for("AuthConfig"),
  HealthChecker: Symbol.for("HealthChecker"),
  CacheService: Symbol.for("CacheService"),
  CatalogRuntimeConfig: Symbol.for("CatalogRuntimeConfig"),
  StorageConfig: Symbol.for("StorageConfig"),
  AIConfig: Symbol.for("AIConfig"),
  DeveloperConfig: Symbol.for("DeveloperConfig"),
  MediaProcessor: Symbol.for("MediaProcessor"),
  MalwareScanner: Symbol.for("MalwareScanner"),

  // Repositories
  UserRepository: Symbol.for("UserRepository"),
  SessionRepository: Symbol.for("SessionRepository"),
  AuditEventRepository: Symbol.for("AuditEventRepository"),
  OutboxEventRepository: Symbol.for("OutboxEventRepository"),
  CatalogRepository: Symbol.for("CatalogRepository"),
  ProviderOpsRepository: Symbol.for("ProviderOpsRepository"),
  PersonalLibraryRepository: Symbol.for("PersonalLibraryRepository"),
  CollectionRepository: Symbol.for("CollectionRepository"),
  DiaryRepository: Symbol.for("DiaryRepository"),
  DiscoveryRepository: Symbol.for("DiscoveryRepository"),
  SocialRepository: Symbol.for("SocialRepository"),
  AIRepository: Symbol.for("AIRepository"),
  BillingRepository: Symbol.for("BillingRepository"),
  PartnerBookingRepository: Symbol.for("PartnerBookingRepository"),
  DeveloperRepository: Symbol.for("DeveloperRepository"),
  DeveloperWebhookDispatcher: Symbol.for("DeveloperWebhookDispatcher"),
  CommunityRepository: Symbol.for("CommunityRepository"),
  SearchEngineProvider: Symbol.for("SearchEngineProvider"),

  // Provider capability symbols (multi-injected into registries)
  MovieMetadataProvider: Symbol.for("MovieMetadataProvider"),
  TVProvider: Symbol.for("TVProvider"),
  AvailabilityProvider: Symbol.for("AvailabilityProvider"),
  TrailerProvider: Symbol.for("TrailerProvider"),
  CinemaProvider: Symbol.for("CinemaProvider"),
  AIProvider: Symbol.for("AIProvider"),
  VectorStoreProvider: Symbol.for("VectorStoreProvider"),
  StorageProvider: Symbol.for("StorageProvider"),
  PaymentProvider: Symbol.for("PaymentProvider"),
  NotificationProvider: Symbol.for("NotificationProvider"),

  // Registries
  CatalogProviderRegistry: Symbol.for("CatalogProviderRegistry"),

  // IAM & Operations Use Cases
  SignUpUseCase: Symbol.for("SignUpUseCase"),
  LoginUseCase: Symbol.for("LoginUseCase"),
  LogoutUseCase: Symbol.for("LogoutUseCase"),
  RotateSessionUseCase: Symbol.for("RotateSessionUseCase"),
  AuthenticateSessionUseCase: Symbol.for("AuthenticateSessionUseCase"),
  GetCurrentUserUseCase: Symbol.for("GetCurrentUserUseCase"),
  GetAdminStatusUseCase: Symbol.for("GetAdminStatusUseCase"),
  DispatchOutboxEventsUseCase: Symbol.for("DispatchOutboxEventsUseCase"),

  // Catalog & Search Use Cases
  SyncCatalogItemUseCase: Symbol.for("SyncCatalogItemUseCase"),
  RunProviderSyncUseCase: Symbol.for("RunProviderSyncUseCase"),
  SearchCatalogUseCase: Symbol.for("SearchCatalogUseCase"),
  GetTitleDetailUseCase: Symbol.for("GetTitleDetailUseCase"),
  GetTrendingTitlesUseCase: Symbol.for("GetTrendingTitlesUseCase"),
  GetSeriesSeasonsUseCase: Symbol.for("GetSeriesSeasonsUseCase"),
  GetUpcomingEpisodesUseCase: Symbol.for("GetUpcomingEpisodesUseCase"),
  AdminCatalogOpsUseCase: Symbol.for("AdminCatalogOpsUseCase"),

  // Personal Library & Collections Use Cases
  PersonalLibraryUseCase: Symbol.for("PersonalLibraryUseCase"),
  CollectionUseCase: Symbol.for("CollectionUseCase"),

  // Cinema Diary Use Cases
  CinemaDiaryUseCase: Symbol.for("CinemaDiaryUseCase"),

  // Discovery Enrichment & Preferences Use Cases
  DiscoveryEnrichmentUseCase: Symbol.for("DiscoveryEnrichmentUseCase"),

  // Social & Moderation Use Cases
  SocialUseCase: Symbol.for("SocialUseCase"),
  ModerationUseCase: Symbol.for("ModerationUseCase"),

  // AI Movie Companion Use Case
  AIMovieCompanionUseCase: Symbol.for("AIMovieCompanionUseCase"),

  // Billing, Entitlements, Partnerships & Commercial Rights Gate Use Cases
  BillingUseCase: Symbol.for("BillingUseCase"),
  CinemaPartnerUseCase: Symbol.for("CinemaPartnerUseCase"),
  CommercialReadinessUseCase: Symbol.for("CommercialReadinessUseCase"),

  // Licensed Developer Platform Use Case
  DeveloperPlatformUseCase: Symbol.for("DeveloperPlatformUseCase"),

  // Phase 10: Film Clubs, Movie Night Outings & Milestones Use Case
  CommunityExpansionUseCase: Symbol.for("CommunityExpansionUseCase"),
} as const;
