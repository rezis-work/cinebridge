import { Index } from "@upstash/vector";
import type {
  VectorQueryResult,
  VectorStoreProvider,
  VectorUpsertItem,
} from "@cinebridge/application";
import { cosineSimilarity } from "@cinebridge/domain";
import { ResilientProviderExecutor, type ResilienceOptions } from "../resilience.js";

export interface UpstashVectorOptions {
  url: string;
  token: string;
  defaultNamespace?: string;
  resilience?: Partial<ResilienceOptions>;
  /** Optional custom @upstash/vector Index instance for unit/contract testing. */
  indexClient?: Index;
}

/**
 * Production serverless vector store backed by Upstash Vector (@upstash/vector).
 * Supports namespaces, metadata filtering, and resilience (timeout/retry/circuit breaker).
 */
export class UpstashVectorStoreProvider implements VectorStoreProvider {
  public readonly providerId = "upstash-vector";
  private readonly index: Index;
  private readonly defaultNamespace: string;
  private readonly executor: ResilientProviderExecutor;

  constructor(options: UpstashVectorOptions) {
    this.defaultNamespace = options.defaultNamespace ?? "catalog-titles";
    this.index =
      options.indexClient ??
      new Index({
        url: options.url,
        token: options.token,
      });
    this.executor = new ResilientProviderExecutor({
      providerId: "upstash-vector",
      timeoutMs: 4_000,
      maxRetries: 2,
      failureThreshold: 5,
      ...options.resilience,
    });
  }

  async upsert(items: VectorUpsertItem[], namespace = this.defaultNamespace): Promise<void> {
    if (items.length === 0) return;
    await this.executor.execute(async () => {
      const ns = this.index.namespace(namespace);
      await ns.upsert(
        items.map((item) => ({
          id: item.id,
          vector: item.vector,
          metadata: item.metadata,
        })),
      );
    });
  }

  async query(params: {
    vector: number[];
    topK: number;
    filter?: string;
    namespace?: string;
  }): Promise<VectorQueryResult[]> {
    return this.executor.execute(async () => {
      const ns = this.index.namespace(params.namespace ?? this.defaultNamespace);
      const hits = await ns.query({
        vector: params.vector,
        topK: params.topK,
        includeMetadata: true,
        ...(params.filter ? { filter: params.filter } : {}),
      });
      return hits.map((h) => ({
        id: String(h.id),
        score: h.score,
        metadata: (h.metadata as Record<string, unknown> | undefined) ?? undefined,
      }));
    });
  }

  async fetchVectors(
    ids: string[],
    namespace = this.defaultNamespace,
  ): Promise<Map<string, number[]>> {
    const result = new Map<string, number[]>();
    if (ids.length === 0) return result;
    const uniqueIds = [...new Set(ids)].slice(0, 32);
    return this.executor.execute(async () => {
      const ns = this.index.namespace(namespace);
      const records = await ns.fetch(uniqueIds, { includeVectors: true });
      for (const rec of records) {
        if (rec && Array.isArray(rec.vector) && rec.vector.length > 0) {
          result.set(String(rec.id), rec.vector as number[]);
        }
      }
      return result;
    });
  }

  async delete(ids: string[], namespace = this.defaultNamespace): Promise<void> {
    if (ids.length === 0) return;
    await this.executor.execute(async () => {
      const ns = this.index.namespace(namespace);
      await ns.delete(ids);
    });
  }
}

/**
 * Local in-memory vector store implementing the exact same VectorStoreProvider contract
 * as UpstashVectorStoreProvider. Used automatically in offline dev/CI when
 * UPSTASH_VECTOR_REST_URL / UPSTASH_VECTOR_REST_TOKEN are not configured.
 */
export class InMemoryVectorStoreProvider implements VectorStoreProvider {
  public readonly providerId = "in-memory-vector";
  private readonly namespaces = new Map<string, Map<string, VectorUpsertItem>>();

  private getNs(namespace: string): Map<string, VectorUpsertItem> {
    let map = this.namespaces.get(namespace);
    if (!map) {
      map = new Map<string, VectorUpsertItem>();
      this.namespaces.set(namespace, map);
    }
    return map;
  }

  async upsert(items: VectorUpsertItem[], namespace = "catalog-titles"): Promise<void> {
    const ns = this.getNs(namespace);
    for (const item of items) {
      ns.set(item.id, item);
    }
  }

  async query(params: {
    vector: number[];
    topK: number;
    filter?: string;
    namespace?: string;
  }): Promise<VectorQueryResult[]> {
    const ns = this.getNs(params.namespace ?? "catalog-titles");
    const scored: VectorQueryResult[] = [];

    for (const item of ns.values()) {
      const score = cosineSimilarity(params.vector, item.vector);
      scored.push({
        id: item.id,
        score,
        metadata: item.metadata as unknown as Record<string, unknown>,
      });
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, params.topK);
  }

  async fetchVectors(
    ids: string[],
    namespace = "catalog-titles",
  ): Promise<Map<string, number[]>> {
    const ns = this.getNs(namespace);
    const result = new Map<string, number[]>();
    for (const id of ids) {
      const item = ns.get(id);
      if (item && item.vector.length > 0) {
        result.set(id, item.vector);
      }
    }
    return result;
  }

  async delete(ids: string[], namespace = "catalog-titles"): Promise<void> {
    const ns = this.getNs(namespace);
    for (const id of ids) {
      ns.delete(id);
    }
  }
}
