import { inject, injectable } from "inversify";
import { normalizeEmail, UnauthorizedError } from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type {
  AuditEventRepository,
  SessionRepository,
  UserRepository,
} from "../ports/repositories.js";
import type { AuthConfig, Clock, PasswordHasher, TokenService } from "../ports/services.js";
import type { AuthSessionResult } from "./sign-up.use-case.js";

export interface LoginInput {
  email: string;
  password: string;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
}

@injectable()
export class LoginUseCase {
  constructor(
    @inject(TYPES.UserRepository) private readonly userRepository: UserRepository,
    @inject(TYPES.SessionRepository) private readonly sessionRepository: SessionRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.PasswordHasher) private readonly passwordHasher: PasswordHasher,
    @inject(TYPES.TokenService) private readonly tokenService: TokenService,
    @inject(TYPES.Clock) private readonly clock: Clock,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
  ) {}

  async execute(input: LoginInput): Promise<AuthSessionResult> {
    let email: string;
    try {
      email = normalizeEmail(input.email);
    } catch {
      throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
    }

    const account = await this.userRepository.findAccountByEmail(email);
    if (!account || account.user.deletedAt) {
      throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
    }

    const valid = await this.passwordHasher.verify(input.password, account.user.passwordHash);
    if (!valid) {
      await this.auditEvents.record({
        actorUserId: account.user.id,
        action: "auth.login_failed",
        targetType: "User",
        targetId: account.user.id,
        requestId: input.requestId,
        metadata: { reason: "invalid_password" },
      });
      throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
    }

    const now = this.clock.now();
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
      action: "auth.login",
      targetType: "Session",
      targetId: session.id,
      requestId: input.requestId,
    });

    return { account, session, accessToken };
  }
}
