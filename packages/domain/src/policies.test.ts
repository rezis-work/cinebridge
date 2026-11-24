import { describe, expect, it } from "vitest";
import {
  assertAdminMfaPolicy,
  assertHasRole,
  assertStrongPassword,
  ForbiddenError,
  normalizeEmail,
  normalizeUsername,
  ValidationError,
} from "./index.js";

describe("domain identity policies", () => {
  it("normalizes valid emails and rejects invalid ones", () => {
    expect(normalizeEmail("  User@CineBridge.io ")).toBe("user@cinebridge.io");
    expect(() => normalizeEmail("not-an-email")).toThrow(ValidationError);
  });

  it("normalizes valid usernames and enforces format rules", () => {
    expect(normalizeUsername("  Film_Buff.26 ")).toBe("film_buff.26");
    expect(() => normalizeUsername("ab")).toThrow(ValidationError);
    expect(() => normalizeUsername("-badstart")).toThrow(ValidationError);
    expect(() => normalizeUsername("bad space")).toThrow(ValidationError);
  });

  it("enforces strong password rules", () => {
    expect(() => assertStrongPassword("CineBridge2026!")).not.toThrow();
    expect(() => assertStrongPassword("short1")).toThrow(ValidationError);
    expect(() => assertStrongPassword("alllettersonly")).toThrow(ValidationError);
  });

  it("enforces RBAC and admin MFA policy", () => {
    const userPrincipal = {
      userId: "u1",
      sessionId: "s1",
      role: "USER" as const,
      mfaEnabled: false,
    };
    const adminNoMfa = {
      userId: "a1",
      sessionId: "s2",
      role: "ADMIN" as const,
      mfaEnabled: false,
    };
    const adminWithMfa = {
      userId: "a2",
      sessionId: "s3",
      role: "ADMIN" as const,
      mfaEnabled: true,
    };

    expect(() => assertHasRole(userPrincipal, ["ADMIN"])).toThrow(ForbiddenError);
    expect(() => assertHasRole(adminNoMfa, ["ADMIN"])).not.toThrow();
    expect(() => assertAdminMfaPolicy(adminNoMfa, true)).toThrow(ForbiddenError);
    expect(() => assertAdminMfaPolicy(adminWithMfa, true)).not.toThrow();
  });
});
