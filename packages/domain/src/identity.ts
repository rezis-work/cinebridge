export const USER_ROLES = ["USER", "MODERATOR", "ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const VISIBILITIES = ["PRIVATE", "UNLISTED", "FRIENDS", "PUBLIC"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const OUTBOX_STATUSES = ["PENDING", "PROCESSING", "PUBLISHED", "FAILED"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

export const CONSENT_KINDS = [
  "TERMS_OF_SERVICE",
  "PRIVACY_POLICY",
  "AI_DIARY_USAGE",
  "LOCATION_SHARING",
  "MARKETING",
] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  emailVerifiedAt: Date | null;
  mfaEnabled: boolean;
  mfaSecretEncrypted: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export const PROFILE_ACCENT_THEMES = ["amber", "rose", "emerald", "sky", "violet"] as const;
export type ProfileAccentTheme = (typeof PROFILE_ACCENT_THEMES)[number];

export interface Profile {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  bannerAssetKey?: string | null;
  accentTheme?: ProfileAccentTheme;
  pinnedFavoriteTitleIds?: string[];
  showPassportPublicly?: boolean;
  isPrivate: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Preference {
  id: string;
  userId: string;
  locale: string;
  countryCode: string;
  currencyCode: string;
  timezone: string;
  allowAiDiaryUsage: boolean;
  defaultDiaryVisibility: Visibility;
  selectedStreamingServices: string[];
  updatedAt: Date;
}

export interface Session {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  lastUsedAt: Date;
}

export interface UserBlock {
  id: string;
  blockerId: string;
  blockedId: string;
  createdAt: Date;
}

export interface Consent {
  id: string;
  userId: string;
  kind: ConsentKind;
  granted: boolean;
  version: string;
  grantedAt: Date;
  revokedAt: Date | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface AuditEvent {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  requestId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface OutboxEvent {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: Date;
  publishedAt: Date | null;
  lastError: string | null;
  createdAt: Date;
}

export interface UserAccount {
  user: User;
  profile: Profile;
  preference: Preference;
}

export interface AuthenticatedPrincipal {
  userId: string;
  sessionId: string;
  role: UserRole;
  mfaEnabled: boolean;
}
