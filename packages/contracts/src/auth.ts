import { z } from "zod";

export const UserRoleSchema = z.enum(["USER", "MODERATOR", "ADMIN"]);
export const VisibilitySchema = z.enum(["PRIVATE", "UNLISTED", "FRIENDS", "PUBLIC"]);

export const SignUpRequestSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(10).max(128),
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{1,28}[a-zA-Z0-9])?$/),
  displayName: z.string().min(1).max(80),
  locale: z.string().min(2).max(12).optional(),
  countryCode: z.string().length(2).optional(),
  timezone: z.string().min(1).max(64).optional(),
  acceptedTermsVersion: z.string().min(1).max(32).default("2026-11"),
});

export const LoginRequestSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

export const ProfileAccentThemeSchema = z.enum(["amber", "rose", "emerald", "sky", "violet"]);

export const ProfileDtoSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  displayName: z.string(),
  bio: z.string().nullable(),
  avatarAssetKey: z.string().nullable(),
  bannerAssetKey: z.string().nullable().optional(),
  accentTheme: ProfileAccentThemeSchema.optional(),
  pinnedFavoriteTitleIds: z.array(z.string().uuid()).max(4).optional(),
  showPassportPublicly: z.boolean().optional(),
  isPrivate: z.boolean(),
});

export const PreferenceDtoSchema = z.object({
  locale: z.string(),
  countryCode: z.string(),
  currencyCode: z.string(),
  timezone: z.string(),
  allowAiDiaryUsage: z.boolean(),
  defaultDiaryVisibility: VisibilitySchema,
  selectedStreamingServices: z.array(z.string()),
});

export const UpdatePreferencesRequestSchema = z.object({
  locale: z.string().min(2).max(12).optional(),
  countryCode: z.string().length(2).optional(),
  currencyCode: z.string().length(3).optional(),
  timezone: z.string().min(1).max(64).optional(),
  allowAiDiaryUsage: z.boolean().optional(),
  defaultDiaryVisibility: VisibilitySchema.optional(),
  selectedStreamingServices: z.array(z.string().min(1).max(64)).max(30).optional(),
});

export const UpdateProfileRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  avatarAssetKey: z.string().max(150_000).nullable().optional(),
  bannerAssetKey: z.string().max(512).nullable().optional(),
  accentTheme: ProfileAccentThemeSchema.optional(),
  pinnedFavoriteTitleIds: z.array(z.string().uuid()).max(4).optional(),
  showPassportPublicly: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
});

export const CurrentUserResponseSchema = z.object({
  user: z.object({
    id: z.string().uuid(),
    email: z.string().email(),
    role: UserRoleSchema,
    emailVerifiedAt: z.string().datetime().nullable(),
    mfaEnabled: z.boolean(),
    createdAt: z.string().datetime(),
  }),
  profile: ProfileDtoSchema,
  preference: PreferenceDtoSchema,
});

export const AuthSessionResponseSchema = CurrentUserResponseSchema.extend({
  session: z.object({
    id: z.string().uuid(),
    accessToken: z.string(),
    expiresAt: z.string().datetime(),
  }),
});

export const AdminStatusResponseSchema = z.object({
  status: z.literal("ok"),
  actorUserId: z.string().uuid(),
  role: UserRoleSchema,
  mfaEnabled: z.boolean(),
  timestamp: z.string().datetime(),
});

export type SignUpRequest = z.infer<typeof SignUpRequestSchema>;
export type LoginRequest = z.infer<typeof LoginRequestSchema>;
export type CurrentUserResponse = z.infer<typeof CurrentUserResponseSchema>;
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;
export type AdminStatusResponse = z.infer<typeof AdminStatusResponseSchema>;
