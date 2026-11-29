import { createHash, randomBytes, randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  AuditEventRepository,
  Clock,
  CreateAuditEventInput,
  CreateSessionInput,
  CreateUserAccountInput,
  EventPublisher,
  HealthChecker,
  Logger,
  OutboxEventRepository,
  PasswordHasher,
  SessionRepository,
  TokenService,
  UserRepository,
} from "@cinebridge/application";
import type {
  AuditEvent,
  Consent,
  OutboxEvent,
  Session,
  UserAccount,
  UserRole,
} from "@cinebridge/domain";

@injectable()
export class FakeClock implements Clock {
  private currentTime: Date;

  constructor(initial: Date = new Date("2026-11-24T12:00:00.000Z")) {
    this.currentTime = new Date(initial);
  }

  now(): Date {
    return new Date(this.currentTime);
  }

  advanceSeconds(seconds: number): void {
    this.currentTime = new Date(this.currentTime.getTime() + seconds * 1000);
  }

  set(date: Date): void {
    this.currentTime = new Date(date);
  }
}

@injectable()
export class SilentLogger implements Logger {
  public readonly entries: Array<{ level: string; msg: string; context?: Record<string, unknown> }> =
    [];

  info(msg: string, context?: Record<string, unknown>): void {
    this.entries.push({ level: "info", msg, context });
  }
  warn(msg: string, context?: Record<string, unknown>): void {
    this.entries.push({ level: "warn", msg, context });
  }
  error(msg: string, context?: Record<string, unknown>): void {
    this.entries.push({ level: "error", msg, context });
  }
  debug(msg: string, context?: Record<string, unknown>): void {
    this.entries.push({ level: "debug", msg, context });
  }
}

@injectable()
export class FastPasswordHasher implements PasswordHasher {
  async hash(plainPassword: string): Promise<string> {
    return `test-hash:${createHash("sha256").update(plainPassword).digest("hex")}`;
  }

  async verify(plainPassword: string, hash: string): Promise<boolean> {
    return (await this.hash(plainPassword)) === hash;
  }
}

@injectable()
export class InMemoryTokenService implements TokenService {
  constructor(private readonly pepper = "test-pepper") {}

  generateOpaqueToken(): string {
    return randomBytes(32).toString("base64url");
  }

  hashToken(rawToken: string): string {
    return createHash("sha256").update(`${this.pepper}:${rawToken}`).digest("hex");
  }
}

@injectable()
export class InMemoryHealthChecker implements HealthChecker {
  async checkDatabase(): Promise<"in-memory"> {
    return "in-memory";
  }
}

@injectable()
export class InMemoryOutboxEventRepository implements OutboxEventRepository {
  public readonly events: OutboxEvent[] = [];

  enqueue(event: Omit<OutboxEvent, "id" | "status" | "attempts" | "nextAttemptAt" | "publishedAt" | "lastError" | "createdAt">): OutboxEvent {
    const now = new Date();
    const record: OutboxEvent = {
      id: randomUUID(),
      ...event,
      status: "PENDING",
      attempts: 0,
      nextAttemptAt: now,
      publishedAt: null,
      lastError: null,
      createdAt: now,
    };
    this.events.push(record);
    return record;
  }

  async claimPendingBatch(limit: number, now: Date): Promise<OutboxEvent[]> {
    const claimed: OutboxEvent[] = [];
    for (const event of this.events) {
      if (claimed.length >= limit) break;
      if (event.status === "PENDING" && event.nextAttemptAt.getTime() <= now.getTime()) {
        event.status = "PROCESSING";
        claimed.push({ ...event });
      }
    }
    return claimed;
  }

  async markPublished(id: string, publishedAt: Date): Promise<void> {
    const record = this.events.find((e) => e.id === id);
    if (record) {
      record.status = "PUBLISHED";
      record.publishedAt = publishedAt;
      record.lastError = null;
    }
  }

  async markFailed(id: string, errorMessage: string, nextAttemptAt: Date | null): Promise<void> {
    const record = this.events.find((e) => e.id === id);
    if (record) {
      record.attempts += 1;
      record.lastError = errorMessage;
      if (nextAttemptAt) {
        record.status = "PENDING";
        record.nextAttemptAt = nextAttemptAt;
      } else {
        record.status = "FAILED";
      }
    }
  }
}

@injectable()
export class InMemoryUserRepository implements UserRepository {
  public readonly accounts = new Map<string, UserAccount>();
  public readonly consents: Consent[] = [];

  constructor(private readonly outboxRepo?: InMemoryOutboxEventRepository) {}

  async findAccountById(userId: string): Promise<UserAccount | null> {
    return this.accounts.get(userId) ?? null;
  }

  async findAccountByEmail(email: string): Promise<UserAccount | null> {
    for (const account of this.accounts.values()) {
      if (account.user.email === email) return account;
    }
    return null;
  }

  async findAccountByUsername(username: string): Promise<UserAccount | null> {
    for (const account of this.accounts.values()) {
      if (account.profile.username === username) return account;
    }
    return null;
  }

  async existsByEmail(email: string): Promise<boolean> {
    return (await this.findAccountByEmail(email)) !== null;
  }

  async existsByUsername(username: string): Promise<boolean> {
    for (const account of this.accounts.values()) {
      if (account.profile.username === username) return true;
    }
    return false;
  }

  async createAccountWithOutbox(input: CreateUserAccountInput): Promise<UserAccount> {
    const now = new Date();
    const userId = randomUUID();
    const account: UserAccount = {
      user: {
        id: userId,
        email: input.email,
        passwordHash: input.passwordHash,
        role: input.role ?? "USER",
        emailVerifiedAt: null,
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      profile: {
        id: randomUUID(),
        userId,
        username: input.username,
        displayName: input.displayName,
        bio: null,
        avatarAssetKey: null,
        bannerAssetKey: null,
        accentTheme: "amber",
        pinnedFavoriteTitleIds: [],
        showPassportPublicly: true,
        isPrivate: false,
        createdAt: now,
        updatedAt: now,
      },
      preference: {
        id: randomUUID(),
        userId,
        locale: input.locale,
        countryCode: input.countryCode,
        currencyCode: input.currencyCode,
        timezone: input.timezone,
        allowAiDiaryUsage: false,
        defaultDiaryVisibility: input.defaultDiaryVisibility,
        selectedStreamingServices: [],
        updatedAt: now,
      },
    };
    this.accounts.set(userId, account);
    this.consents.push({
      id: randomUUID(),
      userId,
      kind: input.consent.kind,
      granted: true,
      version: input.consent.version,
      grantedAt: now,
      revokedAt: null,
      ipAddress: input.consent.ipAddress,
      createdAt: now,
    });
    if (this.outboxRepo) {
      this.outboxRepo.enqueue({
        aggregateType: "User",
        aggregateId: userId,
        eventType: input.outboxEvent.eventType,
        payload: input.outboxEvent.payload,
      });
    }
    return account;
  }

  setRole(userId: string, role: UserRole, mfaEnabled = false): void {
    const account = this.accounts.get(userId);
    if (account) {
      account.user.role = role;
      account.user.mfaEnabled = mfaEnabled;
    }
  }

  async updatePreferences(
    userId: string,
    input: {
      locale?: string;
      countryCode?: string;
      currencyCode?: string;
      timezone?: string;
      allowAiDiaryUsage?: boolean;
      defaultDiaryVisibility?: "PRIVATE" | "UNLISTED" | "FRIENDS" | "PUBLIC";
      selectedStreamingServices?: string[];
    },
  ): Promise<UserAccount | null> {
    const account = this.accounts.get(userId);
    if (!account) return null;
    account.preference = {
      ...account.preference,
      ...input,
      updatedAt: new Date(),
    };
    return account;
  }

  async updateProfile(
    userId: string,
    input: {
      displayName?: string;
      bio?: string | null;
      avatarAssetKey?: string | null;
      bannerAssetKey?: string | null;
      accentTheme?: "amber" | "rose" | "emerald" | "sky" | "violet";
      pinnedFavoriteTitleIds?: string[];
      showPassportPublicly?: boolean;
      isPrivate?: boolean;
    },
  ): Promise<UserAccount | null> {
    const account = this.accounts.get(userId);
    if (!account) return null;
    account.profile = {
      ...account.profile,
      ...input,
      updatedAt: new Date(),
    };
    return account;
  }
}

@injectable()
export class InMemorySessionRepository implements SessionRepository {
  public readonly sessions = new Map<string, Session>();

  async create(input: CreateSessionInput): Promise<Session> {
    const now = new Date();
    const session: Session = {
      id: randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      createdAt: now,
      lastUsedAt: now,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  async findActiveByTokenHash(tokenHash: string, now: Date): Promise<Session | null> {
    for (const session of this.sessions.values()) {
      if (
        session.tokenHash === tokenHash &&
        session.revokedAt === null &&
        session.expiresAt.getTime() > now.getTime()
      ) {
        return session;
      }
    }
    return null;
  }

  async touch(sessionId: string, lastUsedAt: Date): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) session.lastUsedAt = lastUsedAt;
  }

  async revoke(sessionId: string, revokedAt: Date): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) session.revokedAt = revokedAt;
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<void> {
    for (const session of this.sessions.values()) {
      if (session.userId === userId && !session.revokedAt) {
        session.revokedAt = revokedAt;
      }
    }
  }
}

@injectable()
export class InMemoryAuditEventRepository implements AuditEventRepository {
  public readonly events: AuditEvent[] = [];

  async record(input: CreateAuditEventInput): Promise<AuditEvent> {
    const event: AuditEvent = {
      id: randomUUID(),
      actorUserId: input.actorUserId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      requestId: input.requestId,
      metadata: input.metadata ?? {},
      createdAt: new Date(),
    };
    this.events.push(event);
    return event;
  }
}

@injectable()
export class InMemoryEventPublisher implements EventPublisher {
  public readonly published: OutboxEvent[] = [];
  public failNextCount = 0;

  async publish(event: OutboxEvent): Promise<void> {
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      throw new Error("Simulated queue publish failure");
    }
    this.published.push(event);
  }
}
