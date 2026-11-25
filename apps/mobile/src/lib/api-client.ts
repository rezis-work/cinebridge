import type {
  CreateCinemaVisitRequest,
  UploadVisitMediaRequest,
} from "@cinebridge/contracts";

export interface MobileApiConfig {
  baseUrl: string;
  getToken: () => string | null;
}

export interface MobileTitleItem {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  genres: string[];
  posterUrl: string | null;
}

export interface MobileVisitItem {
  id: string;
  titleId: string;
  visitedAt: string;
  format: string | null;
  seatLabel: string | null;
  visibility: string;
  title?: { canonicalTitle: string };
  cinema?: { name: string } | null;
}

export interface MobileCollectionItem {
  id: string;
  name: string;
  type: string;
  visibility: string;
  itemCount?: number;
}

export interface MobileFeedPost {
  id: string;
  kind: string;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  likesCount: number;
  commentsCount: number;
  author?: { username: string; displayName: string };
}

export class MobileApiClient {
  constructor(private readonly config: MobileApiConfig) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = this.config.getToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const res = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      headers: {
        ...headers,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`HTTP ${res.status}: ${errText}`);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async getTrendingTitles(): Promise<MobileTitleItem[]> {
    const res = await this.request<{ items: MobileTitleItem[] }>("/v1/catalog/trending?limit=20");
    return res.items;
  }

  async getMyVisits(): Promise<MobileVisitItem[]> {
    const res = await this.request<{ items: MobileVisitItem[] }>("/v1/cinema-visits?limit=30");
    return res.items;
  }

  async getMyCollections(): Promise<MobileCollectionItem[]> {
    const res = await this.request<{ items: MobileCollectionItem[] }>("/v1/collections");
    return res.items;
  }

  async getFeed(scope: "discovery" | "following"): Promise<MobileFeedPost[]> {
    const res = await this.request<{ items: MobileFeedPost[] }>(
      `/v1/social/feed?scope=${scope}&limit=30`,
    );
    return res.items;
  }

  async createCinemaVisit(payload: CreateCinemaVisitRequest): Promise<{ id: string }> {
    return this.request<{ id: string }>("/v1/cinema-visits", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async uploadVisitMedia(
    visitId: string,
    payload: UploadVisitMediaRequest,
  ): Promise<{ id: string }> {
    return this.request<{ id: string }>(`/v1/cinema-visits/${visitId}/media`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }
}
