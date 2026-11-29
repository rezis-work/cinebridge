import { PrismaClient } from "@prisma/client";
import type { HealthChecker } from "@cinebridge/application";

export const DB_TYPES = {
  PrismaClient: Symbol.for("PrismaClient"),
} as const;

function withSafePoolParams(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    if (!parsed.searchParams.has("connection_limit")) {
      parsed.searchParams.set("connection_limit", "4");
    }
    if (!parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", "15");
    }
    return parsed.toString();
  } catch {
    return databaseUrl;
  }
}

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  const effectiveUrl = databaseUrl ? withSafePoolParams(databaseUrl) : undefined;
  return new PrismaClient(
    effectiveUrl
      ? {
          datasources: {
            db: { url: effectiveUrl },
          },
        }
      : undefined,
  );
}

export class PrismaHealthChecker implements HealthChecker {
  constructor(private readonly prisma: PrismaClient) {}

  async checkDatabase(): Promise<"ok" | "error"> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return "ok";
    } catch {
      return "error";
    }
  }
}
