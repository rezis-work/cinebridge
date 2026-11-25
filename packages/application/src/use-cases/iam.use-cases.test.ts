import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { UnauthorizedError } from "@cinebridge/domain";
import { SignUpUseCase } from "./sign-up.use-case.js";
import { LoginUseCase } from "./login.use-case.js";
import { AuthenticateSessionUseCase } from "./session.use-cases.js";
import type {
  AuditEventRepository,
  SessionRepository,
  UserRepository,
} from "../ports/repositories.js";
import type { AuthConfig, Clock, PasswordHasher, TokenService } from "../ports/services.js";

describe("IAM use cases (constructor DI isolation)", () => {
  it("authenticates a valid session and rejects an unknown token without any container", async () => {
    const now = new Date("2026-11-24T12:00:00.000Z");
    const clock: Clock = { now: () => now };
    const authConfig: AuthConfig = { sessionTtlSeconds: 3600, requireAdminMfa: false };
    const passwordHasher: PasswordHasher = {
      hash: async (p) => `hashed:${p}`,
      verify: async (p, h) => h === `hashed:${p}`,
    };
    const tokenService: TokenService = {
      generateOpaqueToken: () => "opaque-token-1234567890-abcdef",
      hashToken: (t) => `sha:${t}`,
    };

    const accounts = new Map<string, Awaited<ReturnType<UserRepository["createAccountWithOutbox"]>>>();
    const sessions = new Map<string, Awaited<ReturnType<SessionRepository["create"]>>>();

    const userRepo: UserRepository = {
      findAccountById: async (id) => accounts.get(id) ?? null,
      findAccountByEmail: async (email) =>
        [...accounts.values()].find((a) => a.user.email === email) ?? null,
      findAccountByUsername: async (username) =>
        [...accounts.values()].find((a) => a.profile.username === username) ?? null,
      existsByEmail: async (email) =>
        [...accounts.values()].some((a) => a.user.email === email),
      existsByUsername: async (username) =>
        [...accounts.values()].some((a) => a.profile.username === username),
      createAccountWithOutbox: async (input) => {
        const id = "00000000-0000-4000-8000-000000000001";
        const account = {
          user: {
            id,
            email: input.email,
            passwordHash: input.passwordHash,
            role: input.role ?? ("USER" as const),
            emailVerifiedAt: null,
            mfaEnabled: false,
            mfaSecretEncrypted: null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          },
          profile: {
            id: "00000000-0000-4000-8000-000000000002",
            userId: id,
            username: input.username,
            displayName: input.displayName,
            bio: null,
            avatarAssetKey: null,
            isPrivate: false,
            createdAt: now,
            updatedAt: now,
          },
          preference: {
            id: "00000000-0000-4000-8000-000000000003",
            userId: id,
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
        accounts.set(id, account);
        return account;
      },
      updatePreferences: async () => null,
    };

    const sessionRepo: SessionRepository = {
      create: async (input) => {
        const s = {
          id: "00000000-0000-4000-8000-000000000099",
          ...input,
          revokedAt: null,
          createdAt: now,
          lastUsedAt: now,
        };
        sessions.set(s.id, s);
        return s;
      },
      findActiveByTokenHash: async (tokenHash, at) =>
        [...sessions.values()].find(
          (s) => s.tokenHash === tokenHash && !s.revokedAt && s.expiresAt > at,
        ) ?? null,
      touch: async () => undefined,
      revoke: async () => undefined,
      revokeAllForUser: async () => undefined,
    };

    const auditRepo: AuditEventRepository = {
      record: async (input) => ({
        id: "audit-1",
        ...input,
        metadata: input.metadata ?? {},
        createdAt: now,
      }),
    };

    const signUp = new SignUpUseCase(
      userRepo,
      sessionRepo,
      auditRepo,
      passwordHasher,
      tokenService,
      clock,
      authConfig,
    );
    const login = new LoginUseCase(
      userRepo,
      sessionRepo,
      auditRepo,
      passwordHasher,
      tokenService,
      clock,
      authConfig,
    );
    const authenticate = new AuthenticateSessionUseCase(sessionRepo, userRepo, tokenService, clock);

    const signedUp = await signUp.execute({
      email: "alex@cinebridge.io",
      password: "ValidPassword2026!",
      username: "alex_cinema",
      displayName: "Alex",
      acceptedTermsVersion: "2026-11",
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      requestId: "req-1",
    });

    const principal = await authenticate.execute(signedUp.accessToken);
    expect(principal.userId).toBe(signedUp.account.user.id);

    await expect(
      login.execute({
        email: "alex@cinebridge.io",
        password: "WrongPassword123!",
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
        requestId: "req-2",
      }),
    ).rejects.toThrow(UnauthorizedError);
  });
});
