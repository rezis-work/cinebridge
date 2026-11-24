import { inject, injectable } from "inversify";
import {
  assertAdminMfaPolicy,
  assertHasRole,
  NotFoundError,
  UnauthorizedError,
  type AuthenticatedPrincipal,
  type UserAccount,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type {
  AuditEventRepository,
  SessionRepository,
  UserRepository,
} from "../ports/repositories.js";
import type { AuthConfig, Clock, TokenService } from "../ports/services.js";
import type { AuthSessionResult } from "./sign-up.use-case.js";

@injectable()
export class AuthenticateSessionUseCase {
  constructor(
    @inject(TYPES.SessionRepository) private readonly sessionRepository: SessionRepository,
    @inject(TYPES.UserRepository) private readonly userRepository: UserRepository,
    @inject(TYPES.TokenService) private readonly tokenService: TokenService,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async execute(rawToken: string): Promise<AuthenticatedPrincipal> {
    if (!rawToken || rawToken.trim().length < 16) {
      throw new UnauthorizedError("Authentication required");
    }

    const now = this.clock.now();
    const tokenHash = this.tokenService.hashToken(rawToken);
    const session = await this.sessionRepository.findActiveByTokenHash(tokenHash, now);
    if (!session) {
      throw new UnauthorizedError("Session is invalid or expired", "SESSION_INVALID");
    }

    const account = await this.userRepository.findAccountById(session.userId);
    if (!account || account.user.deletedAt) {
      throw new UnauthorizedError("Account is no longer active", "ACCOUNT_INACTIVE");
    }

    await this.sessionRepository.touch(session.id, now);

    return {
      userId: account.user.id,
      sessionId: session.id,
      role: account.user.role,
      mfaEnabled: account.user.mfaEnabled,
    };
  }
}

@injectable()
export class RotateSessionUseCase {
  constructor(
    @inject(TYPES.SessionRepository) private readonly sessionRepository: SessionRepository,
    @inject(TYPES.UserRepository) private readonly userRepository: UserRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.TokenService) private readonly tokenService: TokenService,
    @inject(TYPES.Clock) private readonly clock: Clock,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
  ) {}

  async execute(input: {
    principal: AuthenticatedPrincipal;
    ipAddress: string | null;
    userAgent: string | null;
    requestId: string | null;
  }): Promise<AuthSessionResult> {
    const account = await this.userRepository.findAccountById(input.principal.userId);
    if (!account || account.user.deletedAt) {
      throw new UnauthorizedError("Account is no longer active", "ACCOUNT_INACTIVE");
    }

    const now = this.clock.now();
    await this.sessionRepository.revoke(input.principal.sessionId, now);

    const accessToken = this.tokenService.generateOpaqueToken();
    const tokenHash = this.tokenService.hashToken(accessToken);
    const expiresAt = new Date(now.getTime() + this.authConfig.sessionTtlSeconds * 1000);

    const session = await this.sessionRepository.create({
      userId: account.user.id,
      tokenHash,
      expiresAt,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    await this.auditEvents.record({
      actorUserId: account.user.id,
      action: "auth.session_rotated",
      targetType: "Session",
      targetId: session.id,
      requestId: input.requestId,
      metadata: { previousSessionId: input.principal.sessionId },
    });

    return { account, session, accessToken };
  }
}

@injectable()
export class LogoutUseCase {
  constructor(
    @inject(TYPES.SessionRepository) private readonly sessionRepository: SessionRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async execute(input: {
    principal: AuthenticatedPrincipal;
    requestId: string | null;
  }): Promise<void> {
    const now = this.clock.now();
    await this.sessionRepository.revoke(input.principal.sessionId, now);
    await this.auditEvents.record({
      actorUserId: input.principal.userId,
      action: "auth.logout",
      targetType: "Session",
      targetId: input.principal.sessionId,
      requestId: input.requestId,
    });
  }
}

@injectable()
export class GetCurrentUserUseCase {
  constructor(@inject(TYPES.UserRepository) private readonly userRepository: UserRepository) {}

  async execute(principal: AuthenticatedPrincipal): Promise<UserAccount> {
    const account = await this.userRepository.findAccountById(principal.userId);
    if (!account || account.user.deletedAt) {
      throw new NotFoundError("User", principal.userId);
    }
    return account;
  }
}

@injectable()
export class GetAdminStatusUseCase {
  constructor(
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  execute(principal: AuthenticatedPrincipal) {
    assertHasRole(principal, ["ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);
    return {
      status: "ok" as const,
      actorUserId: principal.userId,
      role: principal.role,
      mfaEnabled: principal.mfaEnabled,
      timestamp: this.clock.now().toISOString(),
    };
  }
}
