import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ForbiddenError } from "./errors.js";
import type { FieldProvenance, TitleDetail, TitleSummary } from "./catalog.js";
import type { DeveloperScope, RedistributableTitleDto } from "./developer.js";

export const REDISTRIBUTABLE_GUARDED_FIELDS = [
  "canonicalTitle",
  "originalTitle",
  "overview",
  "runtimeMinutes",
  "posterUrl",
  "backdropUrl",
  "genres",
  "originCountries",
] as const;

export function generateDeveloperApiKey(): {
  plaintextKey: string;
  keyPrefix: string;
} {
  const randomPart = randomBytes(24).toString("base64url");
  const plaintextKey = `cb_live_${randomPart}`;
  const keyPrefix = plaintextKey.slice(0, 16);
  return { plaintextKey, keyPrefix };
}

export function hashDeveloperApiKey(plaintextKey: string, pepper: string): string {
  return createHmac("sha256", pepper).update(plaintextKey).digest("hex");
}

export function generateWebhookSigningSecret(): string {
  return `whsec_cb_${randomBytes(24).toString("hex")}`;
}

export function signDeveloperOutboundWebhook(
  rawBody: string,
  secret: string,
  timestampSeconds: number,
): string {
  const sig = createHmac("sha256", secret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}

export function verifyDeveloperOutboundWebhook(params: {
  rawBody: string;
  secret: string;
  signatureHeader: string | undefined;
  now: Date;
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
  const providedSig = parts.v1;
  if (!Number.isFinite(ts) || !providedSig) return false;

  const nowSec = Math.floor(params.now.getTime() / 1000);
  const tolerance = params.toleranceSeconds ?? 300;
  if (Math.abs(nowSec - ts) > tolerance) return false;

  const expectedHex = createHmac("sha256", params.secret)
    .update(`${ts}.${params.rawBody}`)
    .digest("hex");

  const providedBuf = Buffer.from(providedSig, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

export function assertApiKeyScope(
  keyScopes: readonly DeveloperScope[],
  requiredScope: DeveloperScope,
): void {
  if (!keyScopes.includes(requiredScope)) {
    throw new ForbiddenError(
      `API key is missing required scope '${requiredScope}'`,
      "INSUFFICIENT_API_SCOPE",
    );
  }
}

/**
 * Default-deny Redistribution Projection (Spec Page 12):
 * Emits ONLY fields whose FieldProvenance explicitly has redistributable === true.
 * Any field with redistributable === false or missing provenance is stripped to null / empty array.
 */
export function projectRedistributableTitle(
  title: TitleSummary | TitleDetail,
  provenances: readonly FieldProvenance[],
): RedistributableTitleDto {
  const redistributableFields = new Set<string>();
  const attributions = new Set<string>();

  for (const prov of provenances) {
    if (prov.redistributable) {
      redistributableFields.add(prov.fieldName);
      if (prov.attributionText) {
        attributions.add(prov.attributionText);
      }
    }
  }

  const included: string[] = [];
  const omitted: string[] = [];

  for (const field of REDISTRIBUTABLE_GUARDED_FIELDS) {
    if (redistributableFields.has(field)) {
      included.push(field);
    } else {
      omitted.push(field);
    }
  }

  return {
    id: title.id,
    type: title.type,
    slug: title.slug,
    releaseYear: title.releaseYear,
    canonicalTitle: redistributableFields.has("canonicalTitle") ? title.canonicalTitle : null,
    originalTitle: redistributableFields.has("originalTitle") ? title.originalTitle : null,
    overview: redistributableFields.has("overview") ? title.overview : null,
    runtimeMinutes: redistributableFields.has("runtimeMinutes") ? title.runtimeMinutes : null,
    posterUrl: redistributableFields.has("posterUrl") ? title.posterUrl : null,
    backdropUrl: redistributableFields.has("backdropUrl") ? title.backdropUrl : null,
    genres: redistributableFields.has("genres") ? title.genres.map((g) => g.name) : [],
    originCountries: redistributableFields.has("originCountries") ? title.originCountries : [],
    rights: {
      redistributableOnly: true,
      includedRedistributableFields: included,
      omittedRestrictedFields: omitted,
      attributions: [...attributions],
    },
  };
}
