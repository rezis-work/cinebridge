import type { OutboxEvent } from "@cinebridge/domain";

export interface Clock {
  now(): Date;
}

export interface Logger {
  info(msg: string, context?: Record<string, unknown>): void;
  warn(msg: string, context?: Record<string, unknown>): void;
  error(msg: string, context?: Record<string, unknown>): void;
  debug(msg: string, context?: Record<string, unknown>): void;
}

export interface PasswordHasher {
  hash(plainPassword: string): Promise<string>;
  verify(plainPassword: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  generateOpaqueToken(): string;
  hashToken(rawToken: string): string;
}

export interface EventPublisher {
  publish(event: OutboxEvent): Promise<void>;
}

export interface AuthConfig {
  sessionTtlSeconds: number;
  requireAdminMfa: boolean;
}

export interface HealthChecker {
  checkDatabase(): Promise<"ok" | "error" | "in-memory">;
}
