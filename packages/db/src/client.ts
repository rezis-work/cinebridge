import { PrismaClient } from "@prisma/client";
import type { HealthChecker } from "@cinebridge/application";

export const DB_TYPES = {
  PrismaClient: Symbol.for("PrismaClient"),
} as const;

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient(
    databaseUrl
      ? {
          datasources: {
            db: { url: databaseUrl },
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
