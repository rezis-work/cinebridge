export const TYPES = {
  // Core infrastructure
  Clock: Symbol.for("Clock"),
  Logger: Symbol.for("Logger"),
  PasswordHasher: Symbol.for("PasswordHasher"),
  TokenService: Symbol.for("TokenService"),
  EventPublisher: Symbol.for("EventPublisher"),
  AuthConfig: Symbol.for("AuthConfig"),
  HealthChecker: Symbol.for("HealthChecker"),

  // Repositories
  UserRepository: Symbol.for("UserRepository"),
  SessionRepository: Symbol.for("SessionRepository"),
  AuditEventRepository: Symbol.for("AuditEventRepository"),
  OutboxEventRepository: Symbol.for("OutboxEventRepository"),

  // Provider capability symbols (multi-injected into registries in Phase 2+)
  MovieMetadataProvider: Symbol.for("MovieMetadataProvider"),
  TVProvider: Symbol.for("TVProvider"),
  AvailabilityProvider: Symbol.for("AvailabilityProvider"),
  TrailerProvider: Symbol.for("TrailerProvider"),
  CinemaProvider: Symbol.for("CinemaProvider"),
  AIProvider: Symbol.for("AIProvider"),
  StorageProvider: Symbol.for("StorageProvider"),
  PaymentProvider: Symbol.for("PaymentProvider"),
  NotificationProvider: Symbol.for("NotificationProvider"),

  // IAM & Operations Use Cases
  SignUpUseCase: Symbol.for("SignUpUseCase"),
  LoginUseCase: Symbol.for("LoginUseCase"),
  LogoutUseCase: Symbol.for("LogoutUseCase"),
  RotateSessionUseCase: Symbol.for("RotateSessionUseCase"),
  AuthenticateSessionUseCase: Symbol.for("AuthenticateSessionUseCase"),
  GetCurrentUserUseCase: Symbol.for("GetCurrentUserUseCase"),
  GetAdminStatusUseCase: Symbol.for("GetAdminStatusUseCase"),
  DispatchOutboxEventsUseCase: Symbol.for("DispatchOutboxEventsUseCase"),
} as const;
