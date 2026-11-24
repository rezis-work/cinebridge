import { createHmac, randomBytes } from "node:crypto";
import argon2 from "argon2";
import { injectable } from "inversify";
import pino, { type Logger as PinoInstance } from "pino";
import type { Clock, Logger, PasswordHasher, TokenService } from "@cinebridge/application";

export function createPinoInstance(level: string): PinoInstance {
  return pino({
    level,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "res.headers['set-cookie']",
        "*.password",
        "*.passwordHash",
        "*.accessToken",
        "*.token",
        "*.secret",
      ],
      censor: "[REDACTED]",
    },
  });
}

@injectable()
export class PinoLoggerAdapter implements Logger {
  constructor(private readonly instance: PinoInstance) {}

  info(msg: string, context?: Record<string, unknown>): void {
    this.instance.info(context ?? {}, msg);
  }
  warn(msg: string, context?: Record<string, unknown>): void {
    this.instance.warn(context ?? {}, msg);
  }
  error(msg: string, context?: Record<string, unknown>): void {
    this.instance.error(context ?? {}, msg);
  }
  debug(msg: string, context?: Record<string, unknown>): void {
    this.instance.debug(context ?? {}, msg);
  }
}

@injectable()
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

@injectable()
export class Argon2PasswordHasher implements PasswordHasher {
  async hash(plainPassword: string): Promise<string> {
    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verify(plainPassword: string, hash: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plainPassword);
    } catch {
      return false;
    }
  }
}

@injectable()
export class HmacTokenService implements TokenService {
  constructor(private readonly pepper: string) {}

  generateOpaqueToken(): string {
    return randomBytes(32).toString("base64url");
  }

  hashToken(rawToken: string): string {
    return createHmac("sha256", this.pepper).update(rawToken).digest("hex");
  }
}
