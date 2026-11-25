import { createHmac, timingSafeEqual } from "node:crypto";

export const SDK_VERSION = "1.0.0";

export interface RedistributableTitle {
  id: string;
  type: "MOVIE" | "SERIES";
  slug: string;
  releaseYear: number | null;
  canonicalTitle: string | null;
  originalTitle: string | null;
  overview: string | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  originCountries: string[];
  rights: {
    redistributableOnly: true;
    includedRedistributableFields: string[];
    omittedRestrictedFields: string[];
    attributions: string[];
  };
}

export interface UpcomingReleaseItem {
  episodeId: string;
  seriesId: string;
  seriesSlug: string;
  seasonNumber: number;
  episodeNumber: number;
  airDate: string | null;
  redistributableOnly: true;
}

export class CineBridgeSdkError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CineBridgeSdkError";
  }
}

export interface CineBridgeClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

/**
 * Official CineBridge Licensed Developer TypeScript SDK (v1.0.0).
 * Generated against the /v1/developer OpenAPI 3.1.0 specification.
 */
export class CineBridgeDeveloperClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: CineBridgeClientOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? "http://localhost:4000").replace(/\/$/, "");
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private async get<T>(path: string): Promise<T> {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      method: "GET",
      headers: {
        "X-API-Key": this.apiKey,
        "X-CineBridge-SDK": `ts/${SDK_VERSION}`,
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      let code = "API_ERROR";
      let detail = res.statusText;
      try {
        const body = (await res.json()) as { code?: string; detail?: string; title?: string };
        if (body.code) code = body.code;
        if (body.detail) detail = body.detail;
        else if (body.title) detail = body.title;
      } catch {
        // ignore JSON parse errors
      }
      throw new CineBridgeSdkError(res.status, code, detail);
    }
    return (await res.json()) as T;
  }

  async listTitles(params?: {
    q?: string;
    type?: "MOVIE" | "SERIES";
    yearFrom?: number;
    yearTo?: number;
    cursor?: string;
    limit?: number;
  }): Promise<{ items: RedistributableTitle[]; nextCursor: string | null }> {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.type) qs.set("type", params.type);
    if (params?.yearFrom) qs.set("yearFrom", String(params.yearFrom));
    if (params?.yearTo) qs.set("yearTo", String(params.yearTo));
    if (params?.cursor) qs.set("cursor", params.cursor);
    if (params?.limit) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.get<{ items: RedistributableTitle[]; nextCursor: string | null }>(
      `/v1/developer/catalog/titles${suffix}`,
    );
  }

  async getTitle(titleId: string): Promise<RedistributableTitle> {
    return this.get<RedistributableTitle>(
      `/v1/developer/catalog/titles/${encodeURIComponent(titleId)}`,
    );
  }

  async listUpcomingReleases(limit = 20): Promise<{ items: UpcomingReleaseItem[] }> {
    return this.get<{ items: UpcomingReleaseItem[] }>(
      `/v1/developer/releases/upcoming?limit=${encodeURIComponent(String(limit))}`,
    );
  }
}

export function verifyCineBridgeWebhookSignature(params: {
  rawBody: string;
  signingSecret: string;
  signatureHeader: string | undefined;
  now?: Date;
  toleranceSeconds?: number;
}): boolean {
  if (!params.signatureHeader) return false;
  const parts = Object.fromEntries(
    params.signatureHeader.split(",").map((part) => {
      const idx = part.indexOf("=");
      return idx > 0 ? [part.slice(0, idx).trim(), part.slice(idx + 1).trim()] : ["", ""];
    }),
  );

  const ts = Number.parseInt(parts.t ?? "", 10);
  const sig = parts.v1;
  if (!Number.isFinite(ts) || !sig) return false;

  const nowSec = Math.floor((params.now ?? new Date()).getTime() / 1000);
  const tolerance = params.toleranceSeconds ?? 300;
  if (Math.abs(nowSec - ts) > tolerance) return false;

  const expected = createHmac("sha256", params.signingSecret)
    .update(`${ts}.${params.rawBody}`)
    .digest("hex");
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
