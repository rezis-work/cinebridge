import "reflect-metadata";
import { Container } from "inversify";
import {
  AuthenticateSessionUseCase,
  GetAdminStatusUseCase,
  GetCurrentUserUseCase,
  LoginUseCase,
  LogoutUseCase,
  RotateSessionUseCase,
  SignUpUseCase,
  TYPES,
  type AuthConfig,
  type AuditEventRepository,
  type Clock,
  type HealthChecker,
  type Logger,
  type PasswordHasher,
  type SessionRepository,
  type TokenService,
  type UserRepository,
} from "@cinebridge/application";
import type { ApiEnv } from "@cinebridge/config";
import {
  createPrismaClient,
  DB_TYPES,
  PrismaAuditEventRepository,
  PrismaHealthChecker,
  PrismaSessionRepository,
  PrismaUserRepository,
  type PrismaClient,
} from "@cinebridge/db";
import {
  Argon2PasswordHasher,
  createPinoInstance,
  HmacTokenService,
  PinoLoggerAdapter,
  SystemClock,
} from "./infrastructure/security.js";

export interface ApiContainerOverrides {
  prisma?: PrismaClient;
  userRepository?: UserRepository;
  sessionRepository?: SessionRepository;
  auditEventRepository?: AuditEventRepository;
  passwordHasher?: PasswordHasher;
  tokenService?: TokenService;
  clock?: Clock;
  logger?: Logger;
  healthChecker?: HealthChecker;
}

export interface ApiComposition {
  container: Container;
  prisma: PrismaClient | null;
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

  container.bind<AuthConfig>(TYPES.AuthConfig).toConstantValue(authConfig);
  container
    .bind<Clock>(TYPES.Clock)
    .toConstantValue(overrides.clock ?? new SystemClock());
  container
    .bind<Logger>(TYPES.Logger)
    .toConstantValue(overrides.logger ?? new PinoLoggerAdapter(pinoInstance));
  container
    .bind<PasswordHasher>(TYPES.PasswordHasher)
    .toConstantValue(overrides.passwordHasher ?? new Argon2PasswordHasher());
  container
    .bind<TokenService>(TYPES.TokenService)
    .toConstantValue(overrides.tokenService ?? new HmacTokenService(env.SESSION_TOKEN_PEPPER));

  const usingCustomRepositories = Boolean(
    overrides.userRepository && overrides.sessionRepository && overrides.auditEventRepository,
  );

  let prisma: PrismaClient | null = null;
  if (usingCustomRepositories) {
    container.bind<UserRepository>(TYPES.UserRepository).toConstantValue(overrides.userRepository!);
    container
      .bind<SessionRepository>(TYPES.SessionRepository)
      .toConstantValue(overrides.sessionRepository!);
    container
      .bind<AuditEventRepository>(TYPES.AuditEventRepository)
      .toConstantValue(overrides.auditEventRepository!);
    container
      .bind<HealthChecker>(TYPES.HealthChecker)
      .toConstantValue(
        overrides.healthChecker ?? {
          checkDatabase: async () => "in-memory",
        },
      );
  } else {
    prisma = overrides.prisma ?? createPrismaClient(env.DATABASE_URL);
    container.bind<PrismaClient>(DB_TYPES.PrismaClient).toConstantValue(prisma);
    container.bind<UserRepository>(TYPES.UserRepository).to(PrismaUserRepository);
    container.bind<SessionRepository>(TYPES.SessionRepository).to(PrismaSessionRepository);
    container
      .bind<AuditEventRepository>(TYPES.AuditEventRepository)
      .to(PrismaAuditEventRepository);
    container
      .bind<HealthChecker>(TYPES.HealthChecker)
      .toConstantValue(overrides.healthChecker ?? new PrismaHealthChecker(prisma));
  }

  // Use cases
  container.bind<SignUpUseCase>(TYPES.SignUpUseCase).to(SignUpUseCase);
  container.bind<LoginUseCase>(TYPES.LoginUseCase).to(LoginUseCase);
  container.bind<LogoutUseCase>(TYPES.LogoutUseCase).to(LogoutUseCase);
  container.bind<RotateSessionUseCase>(TYPES.RotateSessionUseCase).to(RotateSessionUseCase);
  container
    .bind<AuthenticateSessionUseCase>(TYPES.AuthenticateSessionUseCase)
    .to(AuthenticateSessionUseCase);
  container.bind<GetCurrentUserUseCase>(TYPES.GetCurrentUserUseCase).to(GetCurrentUserUseCase);
  container.bind<GetAdminStatusUseCase>(TYPES.GetAdminStatusUseCase).to(GetAdminStatusUseCase);

  return { container, prisma, pino: pinoInstance };
}
