import { injectable } from "inversify";
import type { Redis } from "ioredis";
import type { CacheEntry, CacheService } from "@cinebridge/application";

/**
 * Redis-backed cache supporting Stale-While-Revalidate (stores logical expiresAt while
 * keeping stale value in Redis for 4x TTL so outages can fall back safely where permitted).
 */
@injectable()
export class RedisCacheService implements CacheService {
  constructor(private readonly redis: Redis) {}

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    try {
      const raw = await this.redis.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as CacheEntry<T>;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    try {
      const now = Date.now();
      const entry: CacheEntry<T> = {
        value,
        storedAt: now,
        expiresAt: now + ttlSeconds * 1000,
      };
      const staleWindowSeconds = Math.max(ttlSeconds * 4, ttlSeconds + 300);
      await this.redis.set(key, JSON.stringify(entry), "EX", staleWindowSeconds);
    } catch {
      // Cache write errors should never fail core request paths
    }
  }
}
