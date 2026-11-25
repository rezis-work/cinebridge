import type { SearchEngineDocument, SearchEngineProvider } from "@cinebridge/application";
import type { FetchLike } from "../tmdb.provider.js";

/**
 * Scale-out adapter for Typesense (Spec Page 12).
 * Plugs cleanly into SearchEngineProvider when catalog/query benchmarks warrant graduating
 * beyond PostgreSQL FTS + pg_trgm.
 */
export class TypesenseSearchEngineProvider implements SearchEngineProvider {
  public readonly engineName = "typesense" as const;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly collectionName: string;
  private readonly fetchFn: FetchLike;

  constructor(options: {
    baseUrl: string;
    apiKey: string;
    collectionName?: string;
    fetchFn?: FetchLike;
  }) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.apiKey = options.apiKey;
    this.collectionName = options.collectionName ?? "cinebridge_titles";
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async indexDocuments(docs: SearchEngineDocument[]): Promise<{ indexed: number }> {
    if (docs.length === 0) return { indexed: 0 };
    const ndjson = docs.map((d) => JSON.stringify(d)).join("\n");
    const res = await this.fetchFn(
      `${this.baseUrl}/collections/${this.collectionName}/documents/import?action=upsert`,
      {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          "X-TYPESENSE-API-KEY": this.apiKey,
        },
        body: ndjson,
      },
    );
    if (!res.ok) {
      throw new Error(`Typesense import failed with HTTP ${res.status}`);
    }
    return { indexed: docs.length };
  }

  async searchTitleIds(params: {
    query: string;
    type?: "MOVIE" | "SERIES";
    genre?: string;
    limit: number;
  }): Promise<{ titleIds: string[]; totalEstimate: number }> {
    const qs = new URLSearchParams({
      q: params.query || "*",
      query_by: "canonicalTitle,genres",
      per_page: String(params.limit),
    });
    const filters: string[] = [];
    if (params.type) filters.push(`type:=${params.type}`);
    if (params.genre) filters.push(`genres:=${params.genre}`);
    if (filters.length > 0) qs.set("filter_by", filters.join(" && "));

    const res = await this.fetchFn(
      `${this.baseUrl}/collections/${this.collectionName}/documents/search?${qs.toString()}`,
      {
        method: "GET",
        headers: { "X-TYPESENSE-API-KEY": this.apiKey },
      },
    );
    if (!res.ok) {
      throw new Error(`Typesense search failed with HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      found?: number;
      hits?: Array<{ document?: { id?: string } }>;
    };
    const titleIds = (data.hits ?? [])
      .map((h) => h.document?.id)
      .filter((id): id is string => Boolean(id));
    return {
      titleIds,
      totalEstimate: data.found ?? titleIds.length,
    };
  }
}
