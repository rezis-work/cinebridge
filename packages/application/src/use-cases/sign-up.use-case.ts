import { inject, injectable } from "inversify";
import {
  assertStrongPassword,
  ConflictError,
  normalizeEmail,
  normalizeUsername,
  type Session,
  type UserAccount,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type {
  AuditEventRepository,
  SessionRepository,
  UserRepository,
} from "../ports/repositories.js";
import type { AuthConfig, Clock, PasswordHasher, TokenService } from "../ports/services.js";

export interface SignUpInput {
  email: string;
  password: string;
  username: string;
  displayName: string;
  locale?: string;
  countryCode?: string;
  timezone?: string;
  acceptedTermsVersion: string;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export interface AuthSessionResult {
  account: UserAccount;
  session: Session;
  accessToken: string;
}

@injectable()
export class SignUpUseCase {
  constructor(
    @inject(TYPES.UserRepository) private readonly userRepository: UserRepository,
    @inject(TYPES.SessionRepository) private readonly sessionRepository: SessionRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.PasswordHasher) private readonly passwordHasher: PasswordHasher,
    @inject(TYPES.TokenService) private readonly tokenService: TokenService,
    @inject(TYPES.Clock) private readonly clock: Clock,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
  ) {}

  async execute(input: SignUpInput): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const username = normalizeUsername(input.username);
    assertStrongPassword(input.password);

    const [emailExists, usernameExists] = await Promise.all([
      this.userRepository.existsByEmail(email),
      this.userRepository.existsByUsername(username),
    ]);

    if (emailExists) {
      throw new ConflictError("An account with this email already exists", "EMAIL_TAKEN");
    }
    if (usernameExists) {
      throw new ConflictError("This username is already taken", "USERNAME_TAKEN");
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const now = this.clock.now();
    const countryCode = (input.countryCode ?? "US").toUpperCase();
    const currencyCode = countryCode === "GE" ? "GEL" : "USD";

    const account = await this.userRepository.createAccountWithOutbox({
      email,
      passwordHash,
      username,
      displayName: input.displayName.trim(),
      locale: input.locale ?? "en",
      countryCode,
      currencyCode,
      timezone: input.timezone ?? "UTC",
      defaultDiaryVisibility: "PRIVATE",
      consent: {
        kind: "TERMS_OF_SERVICE",
        version: input.acceptedTermsVersion,
        ipAddress: input.ipAddress,
      },
      outboxEvent: {
        eventType: "iam.user.registered",
        payload: {
          email,
          username,
          registeredAt: now.toISOString(),
        },
      },
    });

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
      action: "auth.signup",
      targetType: "User",
      targetId: account.user.id,
      requestId: input.requestId,
      metadata: { username },
    });

    return { account, session, accessToken };
  }
}
