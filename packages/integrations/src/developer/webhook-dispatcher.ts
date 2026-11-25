import type { DeveloperWebhookDispatcher } from "@cinebridge/application";
import type { FetchLike } from "../tmdb.provider.js";

export class HttpDeveloperWebhookDispatcher implements DeveloperWebhookDispatcher {
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;

  constructor(options: { fetchFn?: FetchLike; timeoutMs?: number } = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5_000;
  }

  async deliver(params: {
    url: string;
    body: string;
    signatureHeader: string;
    eventId: string;
    eventType: string;
  }): Promise<{ ok: boolean; httpStatus: number | null; error?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(params.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CineBridge-Signature": params.signatureHeader,
          "X-CineBridge-Event": params.eventType,
          "X-CineBridge-Delivery": params.eventId,
        },
        body: params.body,
        signal: controller.signal,
      });
      return {
        ok: res.ok,
        httpStatus: res.status,
        error: res.ok ? undefined : `Webhook receiver returned HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
