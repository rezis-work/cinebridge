import { ForbiddenError, ValidationError } from "./errors.js";
import type { AuthenticatedPrincipal, UserRole } from "./identity.js";

const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])?$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email) || email.length > 254) {
    throw new ValidationError("Please provide a valid email address", { field: "email" });
  }
  return email;
}

export function normalizeUsername(raw: string): string {
  const username = raw.trim().toLowerCase();
  if (!USERNAME_REGEX.test(username)) {
    throw new ValidationError(
      "Username must be 3-30 lowercase letters, numbers, dots, underscores, or hyphens",
      { field: "username" },
    );
  }
  return username;
}

export function assertStrongPassword(password: string): void {
  if (password.length < 10 || password.length > 128) {
    throw new ValidationError("Password must be between 10 and 128 characters", {
      field: "password",
    });
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  if (!hasLetter || !hasDigit) {
    throw new ValidationError("Password must contain at least one letter and one number", {
      field: "password",
    });
  }
}

export function assertHasRole(principal: AuthenticatedPrincipal, allowed: readonly UserRole[]): void {
  if (!allowed.includes(principal.role)) {
    throw new ForbiddenError("Insufficient role permissions");
  }
}

export function assertAdminMfaPolicy(
  principal: AuthenticatedPrincipal,
  requireAdminMfa: boolean,
): void {
  if (requireAdminMfa && principal.role === "ADMIN" && !principal.mfaEnabled) {
    throw new ForbiddenError("Admin MFA enrollment is required", "ADMIN_MFA_REQUIRED");
  }
}
