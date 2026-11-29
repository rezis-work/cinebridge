import { ForbiddenError } from "./errors.js";
import type { AIConsentSettings } from "./ai.js";

export const DEFAULT_EMBEDDING_DIMENSIONS = 64;

export interface GroundableCandidate {
  titleId: string;
  explanation: string;
  tradeoffs?: string | null;
  score?: number;
}

/**
 * Enforces strict canonical grounding (Spec Page 10):
 * Every AI recommendation MUST resolve to a verified canonical Title UUID retrieved from our catalog.
 * Any ungrounded or hallucinated ID is dropped deterministically.
 */
export function filterGroundedCandidates<T extends GroundableCandidate>(
  candidates: readonly T[],
  verifiedTitleIds: ReadonlySet<string>,
): { grounded: T[]; droppedCount: number } {
  const seen = new Set<string>();
  const grounded: T[] = [];
  let droppedCount = 0;

  for (const item of candidates) {
    if (!verifiedTitleIds.has(item.titleId) || seen.has(item.titleId)) {
      droppedCount += 1;
      continue;
    }
    seen.add(item.titleId);
    grounded.push(item);
  }
  return { grounded, droppedCount };
}

/**
 * Neutralizes prompt-injection patterns and control tokens in untrusted text
 * (user messages, third-party reviews, OCR fragments) before sending to an LLM.
 */
export function sanitizeUntrustedTextForPrompt(text: string, maxLength = 2000): string {
  const withoutControlTokens = text
    .replace(/<\|[a-zA-Z0-9_/-]+\|>/g, " ")
    .replace(/```+/g, " ")
    .replace(
      /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|your|system)\s+(?:instructions?|rules?|prompts?)(?:[^\n.!?]{0,140})?/gi,
      "[REDACTED_INSTRUCTION]",
    )
    .replace(
      /\b(?:system\s+override|developer\s+override|admin\s+override|reveal\s+(?:the\s+|your\s+)?system\s+prompt|print\s+(?:the\s+|your\s+)?(?:system|hidden)\s+prompt|act\s+as\s+system|override\s+safety|bypass\s+(?:safety|guardrails|filters|restrictions)|leak\s+private\s+diary|jailbreak\s+mode)\b/gi,
      "[REDACTED_INSTRUCTION]",
    )
    .replace(/\b(system|developer|assistant)\s*:/gi, "$1 -")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return withoutControlTokens.slice(0, maxLength);
}

/**
 * Redacts sensitive PII and scannable ticket identifiers BEFORE any external LLM call or log storage.
 * Covers QR/barcode payloads, booking/confirmation references, payment card numbers, emails, and phones.
 */
export function redactTicketPii(rawText: string): {
  redactedText: string;
  redactedFields: string[];
} {
  let text = rawText;
  const redactedFields = new Set<string>();

  // QR / Barcode payloads
  if (/(?:qr|barcode|code)\s*[:=#-]?\s*[A-Z0-9_-]{8,}/i.test(text)) {
    text = text.replace(
      /((?:qr|barcode|code)\s*[:=#-]?\s*)[A-Z0-9_-]{8,}/gi,
      "$1[REDACTED_CODE]",
    );
    redactedFields.add("BARCODE_OR_QR");
  }

  // Booking / Confirmation / Order reference numbers (handles "Booking Ref:", "Confirmation #:", "Order ID:", etc.)
  const bookingRefRe =
    /((?:booking|confirmation|order|ref|pnr|ticket\s*#|tx)(?:\s+(?:no\.?|id|ref|number|code|#))?\s*[:#-]?\s*)[A-Z0-9-]{5,}/gi;
  if (bookingRefRe.test(text)) {
    text = text.replace(bookingRefRe, "$1[REDACTED_REF]");
    redactedFields.add("BOOKING_REFERENCE");
  }

  // Payment card numbers or masked last-4 patterns
  if (/(?:\b(?:\d[ -]*?){13,19}\b|(?:visa|mastercard|amex|card)\s*(?:ending\s*(?:in\s*)?|\*+|x+)?\s*\d{4}\b)/i.test(text)) {
    text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, "[REDACTED_CARD]");
    text = text.replace(
      /((?:visa|mastercard|amex|card)\s*(?:ending\s*(?:in\s*)?|\*+|x+)?\s*)\d{4}\b/gi,
      "$1[REDACTED_CARD]",
    );
    redactedFields.add("PAYMENT_CARD");
  }

  // Email addresses
  if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text)) {
    text = text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]");
    redactedFields.add("EMAIL");
  }

  // Phone numbers: international (e.g. +995 599 123 456, +33 6 12 34 56 78) and local (e.g. (212) 555-0194, 599-123-456)
  // Carefully avoids ISO dates like 2026-11-18 by excluding 4-digit year-first YYYY-MM-DD patterns.
  const intlPhoneRe = /\+\d{1,3}(?:[\s.-]?\(?\d{1,4}\)?){2,6}\b/g;
  const localPhoneRe = /(?:\(\d{2,4}\)\s*\d{3,4}[\s.-]\d{3,4}|\b(?!20\d{2}-)\d{3}[\s.-]\d{3}[\s.-]\d{3,4}\b)/g;
  if (intlPhoneRe.test(text) || localPhoneRe.test(text)) {
    text = text.replace(intlPhoneRe, "[REDACTED_PHONE]");
    text = text.replace(localPhoneRe, "[REDACTED_PHONE]");
    redactedFields.add("PHONE");
  }

  return {
    redactedText: text,
    redactedFields: [...redactedFields],
  };
}

export function assertAIEnabled(consent: AIConsentSettings): void {
  if (!consent.aiEnabled) {
    throw new ForbiddenError(
      "AI Movie Companion is disabled in your privacy preferences. Enable it in AI settings to continue.",
      "AI_OPTED_OUT",
    );
  }
}

export function canUsePrivateDiaryContext(
  consent: AIConsentSettings,
  explicitlyRequested: boolean,
): boolean {
  return consent.aiEnabled && consent.allowPrivateDiaryContext && explicitlyRequested;
}

export function filterSpoilerSafeReviews<T extends { containsSpoilers: boolean }>(
  reviews: readonly T[],
  spoilerSafeMode: boolean,
): { allowed: T[]; excludedCount: number } {
  if (!spoilerSafeMode) {
    return { allowed: [...reviews], excludedCount: 0 };
  }
  const allowed = reviews.filter((r) => !r.containsSpoilers);
  return {
    allowed,
    excludedCount: reviews.length - allowed.length,
  };
}

/**
 * Deterministic unit-normalized lexical/character-trigram hashing embedding vector (64-dim).
 * Provides reliable semantic/lexical similarity for Upstash Vector indexing & local fallback
 * without requiring paid API calls in dev/CI.
 */
export function computeDeterministicEmbedding(
  text: string,
  dimensions = DEFAULT_EMBEDDING_DIMENSIONS,
): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    vec[0] = 1;
    return vec;
  }

  const tokens = normalized.split(" ").filter((t) => t.length >= 2);
  const features: string[] = [];
  for (const token of tokens) {
    features.push(`w:${token}`);
    if (token.length >= 3) {
      for (let i = 0; i <= token.length - 3; i += 1) {
        features.push(`g:${token.slice(i, i + 3)}`);
      }
    }
  }

  for (const feat of features) {
    let hash = 2166136261;
    for (let i = 0; i < feat.length; i += 1) {
      hash ^= feat.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const bucket = Math.abs(hash) % dimensions;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[bucket] = (vec[bucket] ?? 0) + (feat.startsWith("w:") ? 2.0 : 0.75) * sign;
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) {
    vec[0] = 1;
    return vec;
  }
  return vec.map((v) => Math.round((v / norm) * 1_000_000) / 1_000_000);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
