import { describe, expect, it } from "vitest";
import type { FieldProvenance, TitleSummary } from "./catalog.js";
import {
  assertApiKeyScope,
  generateDeveloperApiKey,
  hashDeveloperApiKey,
  projectRedistributableTitle,
  signDeveloperOutboundWebhook,
  verifyDeveloperOutboundWebhook,
} from "./developer-policies.js";

const SAMPLE_TITLE: TitleSummary = {
  id: "11111111-1111-4111-8111-111111111111",
  type: "MOVIE",
  canonicalTitle: "Interstellar",
  originalTitle: "Interstellar",
  slug: "interstellar-2014",
  overview: "TMDB RESTRICTED SYNOPSIS THAT MUST NEVER LEAK",
  releaseYear: 2014,
  releaseDate: new Date("2014-11-07T00:00:00.000Z"),
  runtimeMinutes: 169,
  status: "Released",
  originalLanguage: "en",
  originCountries: ["US", "GB"],
  posterUrl: "https://image.tmdb.org/t/p/w780/restricted-poster.jpg",
  backdropUrl: "https://image.tmdb.org/t/p/w780/restricted-backdrop.jpg",
  popularityScore: 98.5,
  isTombstoned: false,
  genres: [{ id: "g1", slug: "sci-fi", name: "Sci-Fi" }],
};

describe("Phase 9 Developer Platform Rights-Filter, Key Hashing & Webhook Policies", () => {
  it("strips all non-redistributable fields and emits only fields with redistributable=true", () => {
    const now = new Date("2026-11-25T12:00:00.000Z");
    const provenances: FieldProvenance[] = [
      {
        id: "p1",
        entityType: "TITLE",
        entityId: SAMPLE_TITLE.id,
        fieldName: "canonicalTitle",
        provider: "cinebridge-editorial",
        licensePolicy: "COMMERCIAL_LICENSED",
        attributionText: "CineBridge Licensed Catalog",
        redistributable: true,
        sourceUpdatedAt: now,
        fetchedAt: now,
      },
      {
        id: "p2",
        entityType: "TITLE",
        entityId: SAMPLE_TITLE.id,
        fieldName: "overview",
        provider: "tmdb",
        licensePolicy: "NON_COMMERCIAL_ONLY",
        attributionText: "TMDB",
        redistributable: false,
        sourceUpdatedAt: now,
        fetchedAt: now,
      },
      {
        id: "p3",
        entityType: "TITLE",
        entityId: SAMPLE_TITLE.id,
        fieldName: "posterUrl",
        provider: "tmdb",
        licensePolicy: "NON_COMMERCIAL_ONLY",
        attributionText: "TMDB",
        redistributable: false,
        sourceUpdatedAt: now,
        fetchedAt: now,
      },
    ];

    const projected = projectRedistributableTitle(SAMPLE_TITLE, provenances);
    expect(projected.canonicalTitle).toBe("Interstellar");
    expect(projected.overview).toBeNull();
    expect(projected.posterUrl).toBeNull();
    expect(projected.backdropUrl).toBeNull();
    expect(projected.genres).toEqual([]);
    expect(JSON.stringify(projected)).not.toContain("TMDB RESTRICTED SYNOPSIS");
    expect(JSON.stringify(projected)).not.toContain("restricted-poster.jpg");
    expect(projected.rights.includedRedistributableFields).toEqual(["canonicalTitle"]);
    expect(projected.rights.omittedRestrictedFields).toContain("overview");
    expect(projected.rights.omittedRestrictedFields).toContain("posterUrl");
  });

  it("hashes API keys deterministically and enforces scopes", () => {
    const { plaintextKey, keyPrefix } = generateDeveloperApiKey();
    expect(plaintextKey.startsWith("cb_live_")).toBe(true);
    expect(plaintextKey.startsWith(keyPrefix)).toBe(true);

    const hash1 = hashDeveloperApiKey(plaintextKey, "pepper-123");
    const hash2 = hashDeveloperApiKey(plaintextKey, "pepper-123");
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain(plaintextKey);

    expect(() => assertApiKeyScope(["catalog:read"], "catalog:read")).not.toThrow();
    expect(() => assertApiKeyScope(["releases:read"], "catalog:read")).toThrow(
      /missing required scope/i,
    );
  });

  it("signs and verifies outbound developer webhooks with constant-time HMAC-SHA256", () => {
    const secret = "whsec_cb_test_secret_12345";
    const now = new Date("2026-11-25T12:00:00.000Z");
    const ts = Math.floor(now.getTime() / 1000);
    const body = JSON.stringify({ event: "catalog.title.updated", titleId: SAMPLE_TITLE.id });

    const header = signDeveloperOutboundWebhook(body, secret, ts);
    expect(
      verifyDeveloperOutboundWebhook({ rawBody: body, secret, signatureHeader: header, now }),
    ).toBe(true);
    expect(
      verifyDeveloperOutboundWebhook({ rawBody: body + "!", secret, signatureHeader: header, now }),
    ).toBe(false);
  });
});
