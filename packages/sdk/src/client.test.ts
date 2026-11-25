import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CineBridgeDeveloperClient,
  CineBridgeSdkError,
  verifyCineBridgeWebhookSignature,
} from "./index.js";

describe("@cinebridge/sdk (TypeScript Developer SDK)", () => {
  it("sends X-API-Key header and parses redistributable catalog responses", async () => {
    let seenKey = "";
    const client = new CineBridgeDeveloperClient({
      apiKey: "cb_live_testkey123",
      baseUrl: "https://api.cinebridge.example",
      fetchFn: async (_url, init) => {
        const headers = init?.headers as Record<string, string>;
        seenKey = headers["X-API-Key"] ?? "";
        return new Response(
          JSON.stringify({
            items: [
              {
                id: "11111111-1111-4111-8111-111111111111",
                type: "MOVIE",
                slug: "interstellar-2014",
                releaseYear: 2014,
                canonicalTitle: "Interstellar",
                originalTitle: null,
                overview: null,
                runtimeMinutes: null,
                posterUrl: null,
                backdropUrl: null,
                genres: [],
                originCountries: [],
                rights: {
                  redistributableOnly: true,
                  includedRedistributableFields: ["canonicalTitle"],
                  omittedRestrictedFields: ["overview", "posterUrl"],
                  attributions: [],
                },
              },
            ],
            nextCursor: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    const res = await client.listTitles({ q: "Interstellar", limit: 10 });
    expect(seenKey).toBe("cb_live_testkey123");
    expect(res.items[0]?.canonicalTitle).toBe("Interstellar");
    expect(res.items[0]?.rights.redistributableOnly).toBe(true);
  });

  it("throws typed CineBridgeSdkError on 403 scope or 429 quota errors", async () => {
    const client = new CineBridgeDeveloperClient({
      apiKey: "cb_live_limited",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            code: "INSUFFICIENT_API_SCOPE",
            detail: "Missing scope catalog:read",
          }),
          { status: 403, headers: { "content-type": "application/json" } },
        ),
    });

    await expect(client.listTitles()).rejects.toThrow(CineBridgeSdkError);
  });

  it("verifies signed outbound CineBridge webhook payloads", () => {
    const secret = "whsec_cb_sdk_test";
    const now = new Date("2026-11-25T12:00:00.000Z");
    const ts = Math.floor(now.getTime() / 1000);
    const body = JSON.stringify({ id: "evt_1", type: "developer.webhook.test" });
    const sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

    expect(
      verifyCineBridgeWebhookSignature({
        rawBody: body,
        signingSecret: secret,
        signatureHeader: `t=${ts},v1=${sig}`,
        now,
      }),
    ).toBe(true);
  });
});
