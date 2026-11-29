import type {
  AuditEvent,
  ConsentKind,
  OutboxEvent,
  Session,
  UserAccount,
  UserRole,
  Visibility,
} from "@cinebridge/domain";

export interface CreateUserAccountInput {
  email: string;
  passwordHash: string;
  username: string;
  displayName: string;
  role?: UserRole;
  locale: string;
  countryCode: string;
  currencyCode: string;
  timezone: string;
  defaultDiaryVisibility: Visibility;
  consent: {
    kind: ConsentKind;
    version: string;
    ipAddress: string | null;
  };
  outboxEvent: {
    eventType: string;
    payload: Record<string, unknown>;
  };
}

export interface UpdatePreferencesInput {
  locale?: string;
  countryCode?: string;
  currencyCode?: string;
  timezone?: string;
  allowAiDiaryUsage?: boolean;
  defaultDiaryVisibility?: Visibility;
  selectedStreamingServices?: string[];
}

export interface UpdateProfileInput {
  displayName?: string;
  bio?: string | null;
  avatarAssetKey?: string | null;
  bannerAssetKey?: string | null;
  accentTheme?: "amber" | "rose" | "emerald" | "sky" | "violet";
  pinnedFavoriteTitleIds?: string[];
  showPassportPublicly?: boolean;
  isPrivate?: boolean;
}

export interface UserRepository {
  findAccountById(userId: string): Promise<UserAccount | null>;
  findAccountByEmail(email: string): Promise<UserAccount | null>;
  findAccountByUsername(username: string): Promise<UserAccount | null>;
  existsByEmail(email: string): Promise<boolean>;
  existsByUsername(username: string): Promise<boolean>;
  createAccountWithOutbox(input: CreateUserAccountInput): Promise<UserAccount>;
  updatePreferences(userId: string, input: UpdatePreferencesInput): Promise<UserAccount | null>;
  updateProfile?(userId: string, input: UpdateProfileInput): Promise<UserAccount | null>;
}

export interface CreateSessionInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface SessionRepository {
  create(input: CreateSessionInput): Promise<Session>;
  findActiveByTokenHash(tokenHash: string, now: Date): Promise<Session | null>;
  touch(sessionId: string, lastUsedAt: Date): Promise<void>;
  revoke(sessionId: string, revokedAt: Date): Promise<void>;
  revokeAllForUser(userId: string, revokedAt: Date): Promise<void>;
}

export interface CreateAuditEventInput {
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  requestId: string | null;
  metadata?: Record<string, unknown>;
}

export interface AuditEventRepository {
  record(input: CreateAuditEventInput): Promise<AuditEvent>;
}

export interface OutboxEventRepository {
  claimPendingBatch(limit: number, now: Date): Promise<OutboxEvent[]>;
  markPublished(id: string, publishedAt: Date): Promise<void>;
  markFailed(id: string, errorMessage: string, nextAttemptAt: Date | null): Promise<void>;
}
