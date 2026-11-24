import type { TitleType } from "./catalog.js";

export interface CrosswalkRef {
  provider: string;
  externalId: string;
}

export interface DedupCandidateInput {
  type: TitleType;
  canonicalTitle: string;
  originalTitle?: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  crosswalkIds: CrosswalkRef[];
}

export interface ExistingTitleCandidate {
  id: string;
  type: TitleType;
  canonicalTitle: string;
  originalTitle: string | null;
  aliases: string[];
  releaseYear: number | null;
  runtimeMinutes: number | null;
  externalIds: CrosswalkRef[];
}

export type DedupDecision =
  | { kind: "MATCH"; titleId: string; reason: "EXACT_CROSSWALK" | "EXACT_TITLE_YEAR_RUNTIME"; confidence: number }
  | { kind: "REVIEW_REQUIRED"; candidateTitleId: string; reason: string; confidence: number }
  | { kind: "CREATE_NEW"; reason: string };

export function normalizeCatalogTitle(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function slugifyCatalogTitle(title: string, releaseYear: number | null, suffix?: string): string {
  const base = normalizeCatalogTitle(title).replace(/\s+/g, "-").slice(0, 80) || "title";
  const parts = [base];
  if (releaseYear) parts.push(String(releaseYear));
  if (suffix) parts.push(suffix);
  return parts.join("-");
}

function candidateTitleNames(candidate: ExistingTitleCandidate): Set<string> {
  const names = new Set<string>();
  names.add(normalizeCatalogTitle(candidate.canonicalTitle));
  if (candidate.originalTitle) names.add(normalizeCatalogTitle(candidate.originalTitle));
  for (const alias of candidate.aliases) {
    const n = normalizeCatalogTitle(alias);
    if (n) names.add(n);
  }
  return names;
}

/**
 * Conservative canonical identity resolution (Specification Section 09):
 * 1. Prefer trusted crosswalk IDs (e.g., IMDb, TMDB, TVmaze, TVDB).
 * 2. Otherwise require matching type + normalized title + exact year + compatible runtime.
 * 3. NEVER auto-merge remakes (same title, different release year >= 2 years apart).
 * 4. Route borderline cases (e.g. +-1 year skew or large runtime delta) to manual merge review.
 */
export function evaluateTitleDeduplication(
  incoming: DedupCandidateInput,
  existing: readonly ExistingTitleCandidate[],
): DedupDecision {
  // 1. Trusted crosswalk match
  for (const ref of incoming.crosswalkIds) {
    const matched = existing.find((cand) =>
      cand.externalIds.some(
        (ext) => ext.provider === ref.provider && ext.externalId === ref.externalId,
      ),
    );
    if (matched) {
      return {
        kind: "MATCH",
        titleId: matched.id,
        reason: "EXACT_CROSSWALK",
        confidence: 1.0,
      };
    }
  }

  const incomingNames = new Set<string>([normalizeCatalogTitle(incoming.canonicalTitle)]);
  if (incoming.originalTitle) {
    incomingNames.add(normalizeCatalogTitle(incoming.originalTitle));
  }

  for (const cand of existing) {
    if (cand.type !== incoming.type) continue;

    const candNames = candidateTitleNames(cand);
    const hasTitleMatch = [...incomingNames].some((name) => name.length > 0 && candNames.has(name));
    if (!hasTitleMatch) continue;

    // Both have release years
    if (incoming.releaseYear !== null && cand.releaseYear !== null) {
      const yearDiff = Math.abs(incoming.releaseYear - cand.releaseYear);

      // Different year >= 2 apart: remake or distinct work — NEVER auto-merge!
      if (yearDiff >= 2) {
        continue;
      }

      // +-1 year difference (festival vs wide release skew) -> manual review, never auto-merge
      if (yearDiff === 1) {
        return {
          kind: "REVIEW_REQUIRED",
          candidateTitleId: cand.id,
          reason: `Same normalized title with 1-year release difference (${cand.releaseYear} vs ${incoming.releaseYear})`,
          confidence: 0.72,
        };
      }

      // Same year! Check runtime if both present
      if (incoming.runtimeMinutes !== null && cand.runtimeMinutes !== null) {
        const runtimeDiff = Math.abs(incoming.runtimeMinutes - cand.runtimeMinutes);
        if (runtimeDiff <= 5) {
          return {
            kind: "MATCH",
            titleId: cand.id,
            reason: "EXACT_TITLE_YEAR_RUNTIME",
            confidence: 0.96,
          };
        }
        return {
          kind: "REVIEW_REQUIRED",
          candidateTitleId: cand.id,
          reason: `Same title and year (${cand.releaseYear}) but runtime differs by ${runtimeDiff} minutes`,
          confidence: 0.68,
        };
      }

      // Same title + exact same year, one missing runtime -> conservative manual review for movies,
      // or safe match only if runtime not applicable (e.g. series)
      if (incoming.type === "SERIES") {
        return {
          kind: "MATCH",
          titleId: cand.id,
          reason: "EXACT_TITLE_YEAR_RUNTIME",
          confidence: 0.92,
        };
      }

      return {
        kind: "REVIEW_REQUIRED",
        candidateTitleId: cand.id,
        reason: `Same title and year (${cand.releaseYear}) with missing runtime metadata`,
        confidence: 0.78,
      };
    }

    // Missing year on one side -> never auto-merge blindly
    return {
      kind: "REVIEW_REQUIRED",
      candidateTitleId: cand.id,
      reason: "Same normalized title with missing release year on one record",
      confidence: 0.65,
    };
  }

  return { kind: "CREATE_NEW", reason: "No matching canonical candidate found" };
}
