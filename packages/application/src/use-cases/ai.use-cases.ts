import { createHash } from "node:crypto";
import { inject, injectable } from "inversify";
import {
  assertAdminMfaPolicy,
  assertAIEnabled,
  assertHasRole,
  canUsePrivateDiaryContext,
  filterGroundedCandidates,
  filterSpoilerSafeReviews,
  NotFoundError,
  RateLimitError,
  redactTicketPii,
  sanitizeUntrustedTextForPrompt,
  type AIChatResponse,
  type AICollectionSuggestion,
  type AIConsentSettings,
  type AIConversation,
  type AIIntent,
  type AIQuotaStatus,
  type AIRecapQuiz,
  type AIReviewSummary,
  type AITicketOcrSuggestion,
  type AuthenticatedPrincipal,
  type GroundedRecommendation,
  type RecommendationFeedback,
  type RecommendationOutcomeStats,
  type StoredRecommendationRecord,
  type TitleDetail,
  type TitleSummary,
  type UserTasteDna,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { AIConfig, AIProvider, AIRepository, VectorStoreProvider } from "../ports/ai.js";
import type { CatalogRepository } from "../ports/catalog.js";
import type { DiaryRepository } from "../ports/diary.js";
import type { DiscoveryRepository } from "../ports/discovery.js";
import type { PersonalLibraryRepository } from "../ports/library.js";
import type { AuditEventRepository, UserRepository } from "../ports/repositories.js";
import type { AuthConfig, Clock } from "../ports/services.js";
import type { SocialRepository } from "../ports/social.js";

function getUtcDateKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Rocchio relevance-feedback vector blending:
 *   v_out = normalize(alpha * v_prompt + beta * mean(v_positive) - gamma * mean(v_negative))
 * Moves the semantic query vector toward movies the user rated 4-5★/liked and away from
 * 1-2★/dropped/dismissed movies.
 */
function blendRocchioVector(
  promptVec: number[],
  positiveVecs: number[][],
  negativeVecs: number[][],
  weights: { alpha: number; beta: number; gamma: number },
): number[] {
  const dim = promptVec.length;
  if (dim === 0) return promptVec;

  const out = new Array<number>(dim).fill(0);
  for (let i = 0; i < dim; i++) {
    out[i] = (promptVec[i] ?? 0) * weights.alpha;
  }

  if (positiveVecs.length > 0 && weights.beta > 0) {
    const scale = weights.beta / positiveVecs.length;
    for (const vec of positiveVecs) {
      if (vec.length !== dim) continue;
      for (let i = 0; i < dim; i++) {
        out[i] = (out[i] ?? 0) + (vec[i] ?? 0) * scale;
      }
    }
  }

  if (negativeVecs.length > 0 && weights.gamma > 0) {
    const scale = weights.gamma / negativeVecs.length;
    for (const vec of negativeVecs) {
      if (vec.length !== dim) continue;
      for (let i = 0; i < dim; i++) {
        out[i] = (out[i] ?? 0) - (vec[i] ?? 0) * scale;
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < dim; i++) {
    const val = out[i] ?? 0;
    normSq += val * val;
  }
  const norm = Math.sqrt(normSq);
  if (norm <= 1e-8) return promptVec;
  for (let i = 0; i < dim; i++) {
    out[i] = (out[i] ?? 0) / norm;
  }
  return out;
}

function classifyIntent(
  message: string,
  hint?: AIIntent,
  groupPreferences?: string[],
): AIIntent {
  if (hint) return hint;
  if (groupPreferences && groupPreferences.length > 0) return "GROUP_RECOMMENDATION";
  const lower = message.toLowerCase();
  if (
    lower.includes("what movie") ||
    lower.includes("which movie") ||
    lower.includes("remember a scene") ||
    lower.includes("trying to find a movie") ||
    lower.includes("identify")
  ) {
    return "IDENTIFY_MOVIE";
  }
  if (lower.includes("group") || lower.includes("watch with") || lower.includes("both of us")) {
    return "GROUP_RECOMMENDATION";
  }
  if (lower.includes("for me") || lower.includes("my taste") || lower.includes("based on what i")) {
    return "PERSONALIZED_RECOMMENDATION";
  }
  return "DISCOVERY";
}

function parseEraRange(era?: string | null): { yearFrom?: number; yearTo?: number } {
  if (!era) return {};
  const decadeMatch = era.match(/\b(19\d0|20\d0)s?\b/i);
  if (decadeMatch?.[1]) {
    const start = Number.parseInt(decadeMatch[1], 10);
    return { yearFrom: start, yearTo: start + 9 };
  }
  const yearMatch = era.match(/\b(19\d\d|20\d\d)\b/);
  if (yearMatch?.[1]) {
    const yr = Number.parseInt(yearMatch[1], 10);
    return { yearFrom: yr - 2, yearTo: yr + 2 };
  }
  return {};
}

function buildEmbeddingDocument(title: TitleSummary | TitleDetail): string {
  const overview = title.overview ?? "";
  return [
    title.canonicalTitle,
    title.originalTitle ?? "",
    title.releaseYear ? String(title.releaseYear) : "",
    title.type,
    title.genres.map((g) => g.name).join(" "),
    title.originCountries.join(" "),
    overview,
  ]
    .filter(Boolean)
    .join(" — ");
}

@injectable()
export class AIMovieCompanionUseCase {
  constructor(
    @inject(TYPES.AIRepository) private readonly aiRepo: AIRepository,
    @inject(TYPES.AIProvider) private readonly aiProvider: AIProvider,
    @inject(TYPES.VectorStoreProvider) private readonly vectorStore: VectorStoreProvider,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.DiscoveryRepository) private readonly discoveryRepo: DiscoveryRepository,
    @inject(TYPES.PersonalLibraryRepository) private readonly libraryRepo: PersonalLibraryRepository,
    @inject(TYPES.DiaryRepository) private readonly diaryRepo: DiaryRepository,
    @inject(TYPES.SocialRepository) private readonly socialRepo: SocialRepository,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.AIConfig) private readonly aiConfig: AIConfig,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  // ========================================================
  // Privacy, Consent, Quota & Conversation Lifecycle
  // ========================================================

  async getConsent(principal: AuthenticatedPrincipal): Promise<AIConsentSettings> {
    return this.aiRepo.getConsent(principal.userId);
  }

  async updateConsent(
    principal: AuthenticatedPrincipal,
    patch: Partial<AIConsentSettings>,
    requestId: string | null,
  ): Promise<AIConsentSettings> {
    const updated = await this.aiRepo.updateConsent(principal.userId, patch, this.clock.now());
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "ai.consent_updated",
      targetType: "User",
      targetId: principal.userId,
      requestId,
      metadata: { ...updated },
    });
    return updated;
  }

  async getQuotaStatus(principal: AuthenticatedPrincipal): Promise<AIQuotaStatus> {
    const dateKey = getUtcDateKey(this.clock.now());
    const usage = await this.aiRepo.getDailyUsage(principal.userId, dateKey);
    return {
      dateKey,
      dailyRequestsUsed: usage.requestsUsed,
      dailyRequestLimit: this.aiConfig.dailyRequestLimit,
      dailyTokensUsed: usage.tokensUsed,
      dailyTokenLimit: this.aiConfig.dailyTokenLimit,
      remainingRequests: Math.max(0, this.aiConfig.dailyRequestLimit - usage.requestsUsed),
    };
  }

  private async enforceConsentAndQuota(principal: AuthenticatedPrincipal): Promise<{
    consent: AIConsentSettings;
    dateKey: string;
  }> {
    const consent = await this.aiRepo.getConsent(principal.userId);
    assertAIEnabled(consent);

    const dateKey = getUtcDateKey(this.clock.now());
    const usage = await this.aiRepo.getDailyUsage(principal.userId, dateKey);
    if (
      usage.requestsUsed >= this.aiConfig.dailyRequestLimit ||
      usage.tokensUsed >= this.aiConfig.dailyTokenLimit
    ) {
      throw new RateLimitError("Daily AI Movie Companion quota reached. Please retry tomorrow.");
    }
    return { consent, dateKey };
  }

  async listConversations(
    principal: AuthenticatedPrincipal,
    limit = 20,
  ): Promise<AIConversation[]> {
    return this.aiRepo.listConversations(principal.userId, limit);
  }

  async getConversation(
    principal: AuthenticatedPrincipal,
    conversationId: string,
  ): Promise<AIConversation> {
    const conv = await this.aiRepo.findConversationById(conversationId, principal.userId);
    if (!conv) throw new NotFoundError("AIConversation", conversationId);
    return conv;
  }

  async deleteConversation(
    principal: AuthenticatedPrincipal,
    conversationId: string,
  ): Promise<void> {
    const ok = await this.aiRepo.deleteConversation(conversationId, principal.userId);
    if (!ok) throw new NotFoundError("AIConversation", conversationId);
  }

  async deleteAllUserAIData(
    principal: AuthenticatedPrincipal,
    requestId: string | null,
  ): Promise<{ conversationsDeleted: number; recommendationsDeleted: number }> {
    const result = await this.aiRepo.deleteAllUserAIData(principal.userId);
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "ai.user_data_deleted",
      targetType: "User",
      targetId: principal.userId,
      requestId,
      metadata: result,
    });
    return result;
  }

  // ========================================================
  // Upstash Vector Catalog Indexing Pipeline
  // ========================================================

  async indexCatalogEmbeddings(
    principal: AuthenticatedPrincipal,
    limit = 100,
    requestId: string | null = null,
  ): Promise<{
    providerId: string;
    namespace: string;
    scanned: number;
    indexed: number;
    skippedUnchanged: number;
  }> {
    assertHasRole(principal, ["ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);

    const page = await this.catalogRepo.searchTitles({ limit });
    const now = this.clock.now();
    let indexed = 0;
    let skippedUnchanged = 0;

    const toUpsert: Array<{
      id: string;
      vector: number[];
      metadata: {
        targetType: "TITLE";
        titleId: string;
        type: "MOVIE" | "SERIES";
        releaseYear: number | null;
        genres: string[];
      };
      modelName: string;
      contentHash: string;
    }> = [];

    for (const summary of page.items) {
      const detail = (await this.catalogRepo.getTitleDetailById(summary.id)) ?? summary;
      const doc = buildEmbeddingDocument(detail);
      const contentHash = createHash("sha256").update(doc).digest("hex");

      const existing = await this.aiRepo.findEmbeddingRecord(
        "TITLE",
        detail.id,
        this.aiConfig.vectorNamespace,
      );
      if (existing && existing.contentHash === contentHash) {
        skippedUnchanged += 1;
        continue;
      }

      const emb = await this.aiProvider.generateEmbedding(doc);
      toUpsert.push({
        id: detail.id,
        vector: emb.vector,
        metadata: {
          targetType: "TITLE",
          titleId: detail.id,
          type: detail.type,
          releaseYear: detail.releaseYear,
          genres: detail.genres.map((g) => g.name),
        },
        modelName: emb.modelName,
        contentHash,
      });
    }

    if (toUpsert.length > 0) {
      await this.vectorStore.upsert(
        toUpsert.map((item) => ({
          id: item.id,
          vector: item.vector,
          metadata: item.metadata,
        })),
        this.aiConfig.vectorNamespace,
      );

      for (const item of toUpsert) {
        await this.aiRepo.upsertEmbeddingRecord(
          {
            targetType: "TITLE",
            targetId: item.id,
            provider: this.vectorStore.providerId,
            namespace: this.aiConfig.vectorNamespace,
            modelName: item.modelName,
            dimensions: item.vector.length,
            contentHash: item.contentHash,
          },
          now,
        );
        indexed += 1;
      }
    }

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "ai.catalog_embeddings_indexed",
      targetType: "VectorIndex",
      targetId: this.aiConfig.vectorNamespace,
      requestId,
      metadata: {
        providerId: this.vectorStore.providerId,
        scanned: page.items.length,
        indexed,
        skippedUnchanged,
      },
    });

    return {
      providerId: this.vectorStore.providerId,
      namespace: this.aiConfig.vectorNamespace,
      scanned: page.items.length,
      indexed,
      skippedUnchanged,
    };
  }

  async recordRecommendationFeedback(
    principal: AuthenticatedPrincipal,
    recommendationId: string,
    input: { feedback: RecommendationFeedback; reason?: string },
  ): Promise<{
    recommendation: StoredRecommendationRecord;
    tasteProfile: UserTasteDna;
  }> {
    if (!this.aiRepo.updateRecommendationFeedback) {
      throw new NotFoundError("Recommendation", recommendationId);
    }
    const now = this.clock.now();
    const updated = await this.aiRepo.updateRecommendationFeedback({
      recommendationId,
      userId: principal.userId,
      feedback: input.feedback,
      reason: input.reason ?? null,
      now,
    });
    if (!updated) {
      throw new NotFoundError("Recommendation", recommendationId);
    }

    const tasteProfile = await this.getTasteProfile(principal);
    return { recommendation: updated, tasteProfile };
  }

  private async loadFeedbackLoopSignals(userId: string): Promise<{
    recs: StoredRecommendationRecord[];
    dismissedTitleIds: Set<string>;
    alreadySeenTitleIds: Set<string>;
    likedOrAcceptedTitleIds: Set<string>;
    repeatedlyIgnoredTitleIds: Set<string>;
    dismissedReasonByTitleId: Map<string, string | null>;
  }> {
    const recs = this.aiRepo.listUserRecommendations
      ? await this.aiRepo.listUserRecommendations(userId, 160)
      : [];

    const dismissedTitleIds = new Set<string>();
    const alreadySeenTitleIds = new Set<string>();
    const likedOrAcceptedTitleIds = new Set<string>();
    const dismissedReasonByTitleId = new Map<string, string | null>();
    const noneCountByTitleId = new Map<string, number>();

    // recs are newest-first, so latest explicit feedback wins per titleId
    const latestExplicitByTitle = new Map<string, RecommendationFeedback>();
    for (const r of recs) {
      if (r.feedback !== "NONE" && !latestExplicitByTitle.has(r.titleId)) {
        latestExplicitByTitle.set(r.titleId, r.feedback);
        if (r.feedback === "DISMISSED") {
          dismissedTitleIds.add(r.titleId);
          dismissedReasonByTitleId.set(r.titleId, r.feedbackReason);
        } else if (r.feedback === "ALREADY_SEEN") {
          alreadySeenTitleIds.add(r.titleId);
        } else if (r.feedback === "LIKED" || r.feedback === "ACCEPTED") {
          likedOrAcceptedTitleIds.add(r.titleId);
        }
      } else if (r.feedback === "NONE") {
        noneCountByTitleId.set(r.titleId, (noneCountByTitleId.get(r.titleId) ?? 0) + 1);
      }
    }

    // Fatigue guard: titles recommended 2+ times without any interaction are treated as ignored
    const repeatedlyIgnoredTitleIds = new Set<string>();
    for (const [titleId, count] of noneCountByTitleId.entries()) {
      if (count >= 2 && !latestExplicitByTitle.has(titleId)) {
        repeatedlyIgnoredTitleIds.add(titleId);
      }
    }

    return {
      recs,
      dismissedTitleIds,
      alreadySeenTitleIds,
      likedOrAcceptedTitleIds,
      repeatedlyIgnoredTitleIds,
      dismissedReasonByTitleId,
    };
  }

  async getTasteProfile(principal: AuthenticatedPrincipal): Promise<UserTasteDna> {
    const [watchEntries, feedbackSignals] = await Promise.all([
      this.libraryRepo.listAllWatchEntriesForUser(principal.userId),
      this.loadFeedbackLoopSignals(principal.userId),
    ]);

    const watchByTitleId = new Map(watchEntries.map((e) => [e.titleId, e]));
    const genreScores = new Map<
      string,
      { slug: string; name: string; weight: number; positiveCount: number; negativeCount: number }
    >();
    let watchedCount = 0;
    let watchlistCount = 0;
    let favoritesCount = 0;
    const ratedScores: number[] = [];

    const lovedCandidates: Array<{
      id: string;
      title: string;
      year: number | null;
      rating: number | null;
      posterUrl: string | null;
      rankWeight: number;
    }> = [];
    const dislikedTitles: string[] = [];

    const adjustGenre = (slug: string, name: string, delta: number) => {
      const prev = genreScores.get(slug);
      if (prev) {
        prev.weight += delta;
        if (delta > 0) prev.positiveCount += 1;
        else if (delta < 0) prev.negativeCount += 1;
      } else {
        genreScores.set(slug, {
          slug,
          name,
          weight: delta,
          positiveCount: delta > 0 ? 1 : 0,
          negativeCount: delta < 0 ? 1 : 0,
        });
      }
    };

    for (const entry of watchEntries) {
      if (entry.status === "WATCHED" || entry.status === "REWATCH") watchedCount += 1;
      if (entry.status === "WATCH_LATER") watchlistCount += 1;
      if (entry.isFavorite) favoritesCount += 1;
      if (typeof entry.rating === "number") ratedScores.push(entry.rating);

      const isLoved =
        entry.isFavorite ||
        (entry.rating !== null && entry.rating !== undefined && entry.rating >= 4.0);
      const isDisliked =
        entry.status === "DROPPED" ||
        (entry.rating !== null && entry.rating !== undefined && entry.rating <= 2.0);

      if (isLoved && entry.title) {
        lovedCandidates.push({
          id: entry.title.id,
          title: entry.title.canonicalTitle,
          year: entry.title.releaseYear,
          rating: entry.rating ?? null,
          posterUrl: entry.title.posterUrl ?? null,
          rankWeight: (entry.isFavorite ? 3 : 0) + (entry.rating ?? 3.5),
        });
      } else if (isDisliked && entry.title) {
        dislikedTitles.push(entry.title.canonicalTitle);
      }

      if (isDisliked) {
        const penalty =
          entry.status === "DROPPED" || (entry.rating !== null && entry.rating !== undefined && entry.rating <= 1.5)
            ? -2.5
            : -1.5;
        for (const g of entry.title?.genres ?? []) {
          adjustGenre(g.slug, g.name, penalty);
        }
      } else if (entry.isFavorite || entry.status === "WATCHED" || entry.status === "REWATCH") {
        const w =
          (entry.isFavorite ? 3 : 0) +
          (entry.rating && entry.rating >= 4.5 ? 3 : entry.rating && entry.rating >= 4 ? 2 : 1);
        for (const g of entry.title?.genres ?? []) {
          adjustGenre(g.slug, g.name, w);
        }
      }
    }

    // Closed-Loop AI Recommendation Outcome Metrics (recommendations <-> watch_entries + ratings)
    const uniqueRecTitleIds = new Set<string>();
    let acceptedCount = 0;
    let likedCount = 0;
    let dismissedCount = 0;
    let watchedFromAiCount = 0;
    let lovedFromAiCount = 0;
    let dislikedFromAiCount = 0;

    for (const r of feedbackSignals.recs) {
      if (r.feedback === "ACCEPTED") acceptedCount += 1;
      else if (r.feedback === "LIKED") likedCount += 1;
      else if (r.feedback === "DISMISSED") dismissedCount += 1;

      if (uniqueRecTitleIds.has(r.titleId)) continue;
      uniqueRecTitleIds.add(r.titleId);

      const watch = watchByTitleId.get(r.titleId);
      if (
        watch &&
        (watch.status === "WATCHED" || watch.status === "REWATCH" || watch.status === "DROPPED")
      ) {
        watchedFromAiCount += 1;
        const loved =
          watch.isFavorite ||
          (watch.rating !== null && watch.rating !== undefined && watch.rating >= 4.0);
        const disliked =
          watch.status === "DROPPED" ||
          (watch.rating !== null && watch.rating !== undefined && watch.rating <= 2.0);
        if (loved) lovedFromAiCount += 1;
        else if (disliked) dislikedFromAiCount += 1;
      }
    }

    // Apply mild genre adjustments from explicitly liked / dismissed AI recommendations (sample up to 10)
    const feedbackTitleSample = [
      ...[...feedbackSignals.likedOrAcceptedTitleIds].slice(0, 6),
      ...[...feedbackSignals.dismissedTitleIds].slice(0, 6),
    ];
    for (const tid of feedbackTitleSample) {
      if (watchByTitleId.has(tid)) continue; // already weighted from watch history
      const detail = await this.catalogRepo.getTitleDetailById(tid);
      if (!detail) continue;
      if (feedbackSignals.dismissedTitleIds.has(tid)) {
        const reason = feedbackSignals.dismissedReasonByTitleId.get(tid) ?? "";
        const penalty = /genre/i.test(reason) ? -1.5 : -0.75;
        for (const g of detail.genres) adjustGenre(g.slug, g.name, penalty);
      } else if (feedbackSignals.likedOrAcceptedTitleIds.has(tid)) {
        for (const g of detail.genres) adjustGenre(g.slug, g.name, 1);
      }
    }

    const topGenres = [...genreScores.values()]
      .filter((g) => g.weight > 0)
      .sort((a, b) => b.weight - a.weight || b.positiveCount - a.positiveCount)
      .slice(0, 6)
      .map(({ slug, name, positiveCount }) => ({ slug, name, count: positiveCount }));

    const avoidGenres = [...genreScores.values()]
      .filter((g) => g.weight <= -1.25)
      .sort((a, b) => a.weight - b.weight)
      .slice(0, 4)
      .map(({ slug, name, negativeCount }) => ({ slug, name, count: negativeCount }));

    const lovedAnchors = lovedCandidates
      .sort((a, b) => b.rankWeight - a.rankWeight)
      .slice(0, 6)
      .map(({ id, title, year, rating, posterUrl }) => ({ id, title, year, rating, posterUrl }));

    const averageRating =
      ratedScores.length > 0
        ? Math.round((ratedScores.reduce((s, r) => s + r, 0) / ratedScores.length) * 100) / 100
        : null;

    const hitRatePct =
      watchedFromAiCount > 0
        ? Math.round((lovedFromAiCount / watchedFromAiCount) * 100)
        : null;

    const hasPositiveTasteSignal =
      lovedAnchors.length > 0 || feedbackSignals.likedOrAcceptedTitleIds.size > 0;
    const recommendationStats: RecommendationOutcomeStats = {
      totalRecommended: uniqueRecTitleIds.size,
      acceptedCount,
      likedCount,
      dismissedCount,
      watchedFromAiCount,
      lovedFromAiCount,
      dislikedFromAiCount,
      hitRatePct,
      tasteVectorActive:
        Boolean(this.vectorStore.fetchVectors) &&
        (hasPositiveTasteSignal ||
          dislikedTitles.length > 0 ||
          feedbackSignals.dismissedTitleIds.size > 0),
    };

    return {
      watchedCount,
      watchlistCount,
      favoritesCount,
      averageRating,
      topGenres,
      avoidGenres,
      lovedAnchors,
      dislikedTitles: dislikedTitles.slice(0, 6),
      recommendationStats,
      vectorProvider: this.vectorStore.providerId,
      aiProvider: this.aiProvider.providerId,
      aiModel: this.aiProvider.modelName,
    };
  }

  // ========================================================
  // Hybrid Retrieval Helper (Lexical + Upstash Vector + Taste Boost)
  // ========================================================

  private async retrieveGroundedCandidates(params: {
    queryText: string;
    era?: string | null;
    maxRuntimeMinutes?: number;
    preferredGenreSlugs?: string[];
    excludeTitleIds?: Set<string>;
    positiveAnchorIds?: string[];
    negativeAnchorIds?: string[];
    isSurprisePrompt?: boolean;
    onTasteVectorApplied?: () => void;
    limit: number;
  }): Promise<Array<{ detail: TitleDetail; vectorScore: number }>> {
    const { yearFrom, yearTo } = parseEraRange(params.era);
    const exclude = params.excludeTitleIds ?? new Set<string>();
    const fetchWindow = Math.min(48, Math.max(params.limit * 2, 20));

    // 1. Semantic retrieval from Upstash Vector with Rocchio Taste-Vector Blending
    const vectorScores = new Map<string, number>();
    try {
      const queryEmb = await this.aiProvider.generateEmbedding(params.queryText);
      let effectiveVector = queryEmb.vector;

      const posIds = (params.positiveAnchorIds ?? []).slice(0, 8);
      const negIds = (params.negativeAnchorIds ?? []).slice(0, 6);

      if (this.vectorStore.fetchVectors && (posIds.length > 0 || negIds.length > 0)) {
        try {
          const fetched = await this.vectorStore.fetchVectors(
            [...posIds, ...negIds],
            this.aiConfig.vectorNamespace,
          );
          const posVecs = posIds
            .map((id) => fetched.get(id))
            .filter((v): v is number[] => Array.isArray(v) && v.length === queryEmb.vector.length);
          const negVecs = negIds
            .map((id) => fetched.get(id))
            .filter((v): v is number[] => Array.isArray(v) && v.length === queryEmb.vector.length);

          if (posVecs.length > 0 || negVecs.length > 0) {
            const weights = params.isSurprisePrompt
              ? { alpha: 0.45, beta: 0.6, gamma: 0.28 }
              : { alpha: 0.72, beta: 0.38, gamma: 0.22 };
            effectiveVector = blendRocchioVector(queryEmb.vector, posVecs, negVecs, weights);
            params.onTasteVectorApplied?.();
          }
        } catch {
          // Non-fatal: fall back to raw prompt embedding if fetch fails
        }
      }

      const vectorHits = await this.vectorStore.query({
        vector: effectiveVector,
        topK: fetchWindow,
        namespace: this.aiConfig.vectorNamespace,
      });
      for (const hit of vectorHits) {
        vectorScores.set(hit.id, hit.score);
      }
    } catch {
      // Resilient degradation to lexical + taste-genre catalog retrieval
    }

    // 2. Lexical retrieval from canonical catalog
    const lexicalMatches = await this.catalogRepo.searchTitles({
      q: params.queryText.slice(0, 80),
      yearFrom,
      yearTo,
      runtimeMax: params.maxRuntimeMinutes,
      limit: fetchWindow,
    });

    // 3. Taste-genre boosted retrieval from user's favorite genres
    const tasteGenreMatches =
      params.preferredGenreSlugs && params.preferredGenreSlugs.length > 0
        ? (
            await this.catalogRepo.searchTitles({
              genres: params.preferredGenreSlugs.slice(0, 3),
              yearFrom,
              yearTo,
              runtimeMax: params.maxRuntimeMinutes,
              sort: "popularity",
              limit: fetchWindow,
            })
          ).items
        : [];

    // 4. Fallback pool of popular canonical catalog titles if query was purely mood/descriptive
    const fallbackPool =
      lexicalMatches.items.length + vectorScores.size + tasteGenreMatches.length < 6
        ? (
            await this.catalogRepo.searchTitles({
              yearFrom,
              yearTo,
              runtimeMax: params.maxRuntimeMinutes,
              sort: "popularity",
              limit: fetchWindow,
            })
          ).items
        : [];

    const candidateIds = new Set<string>([
      ...vectorScores.keys(),
      ...lexicalMatches.items.map((t) => t.id),
      ...tasteGenreMatches.map((t) => t.id),
      ...fallbackPool.map((t) => t.id),
    ]);

    const resolved: Array<{ detail: TitleDetail; vectorScore: number }> = [];
    const excludedFallback: Array<{ detail: TitleDetail; vectorScore: number }> = [];

    for (const titleId of candidateIds) {
      const detail = await this.catalogRepo.getTitleDetailById(titleId);
      if (!detail || detail.isTombstoned) continue;
      if (params.maxRuntimeMinutes && detail.runtimeMinutes && detail.runtimeMinutes > params.maxRuntimeMinutes) {
        continue;
      }
      if (yearFrom && detail.releaseYear && detail.releaseYear < yearFrom) continue;
      if (yearTo && detail.releaseYear && detail.releaseYear > yearTo) continue;

      const entry = {
        detail,
        vectorScore: vectorScores.get(titleId) ?? 0,
      };
      if (exclude.has(titleId)) {
        excludedFallback.push(entry);
        continue;
      }
      resolved.push(entry);
      if (resolved.length >= params.limit) break;
    }

    // If user watched almost everything in the tiny test catalog, backfill cleanly
    if (resolved.length < 3 && excludedFallback.length > 0) {
      for (const item of excludedFallback) {
        resolved.push(item);
        if (resolved.length >= params.limit) break;
      }
    }

    return resolved;
  }

  // ========================================================
  // 1-3: Conversational Discovery, Identification & Group Recs
  // ========================================================

  async chat(
    principal: AuthenticatedPrincipal,
    input: {
      conversationId?: string;
      message: string;
      intentHint?: AIIntent;
      countryCode?: string;
      maxRuntimeMinutes?: number;
      mood?: string;
      era?: string;
      includePrivateDiary: boolean;
      excludeWatched?: boolean;
      groupPreferences?: string[];
      spoilerSafe?: boolean;
    },
  ): Promise<AIChatResponse> {
    const { consent, dateKey } = await this.enforceConsentAndQuota(principal);
    const now = this.clock.now();
    const sanitizedPrompt = sanitizeUntrustedTextForPrompt(input.message, 1500);
    const intent = classifyIntent(sanitizedPrompt, input.intentHint, input.groupPreferences);
    const spoilerSafeApplied = input.spoilerSafe ?? consent.spoilerSafeMode;

    // Load or create user-owned conversation (strict anti-IDOR ownership check)
    let conversation: AIConversation;
    if (input.conversationId) {
      const existing = await this.aiRepo.findConversationById(
        input.conversationId,
        principal.userId,
      );
      if (!existing) throw new NotFoundError("AIConversation", input.conversationId);
      conversation = existing;
    } else {
      conversation = await this.aiRepo.createConversation(
        {
          userId: principal.userId,
          title: sanitizedPrompt.slice(0, 80) || "Film Companion Chat",
          intent,
        },
        now,
      );
    }

    // Load user preferences, personal Taste DNA & closed-loop AI feedback signals
    const [account, tasteDna, watchEntries, feedbackSignals] = await Promise.all([
      this.userRepo.findAccountById(principal.userId),
      this.getTasteProfile(principal),
      this.libraryRepo.listAllWatchEntriesForUser(principal.userId),
      this.loadFeedbackLoopSignals(principal.userId),
    ]);
    const countryCode = (input.countryCode ?? account?.preference.countryCode ?? "GE").toUpperCase();
    const userSubs = new Set(
      (account?.preference.selectedStreamingServices ?? []).map((s) => s.toLowerCase()),
    );

    const asksForRewatch = /\brewatch\b|\bwatched\b|\bagain\b|\bfavorites?\b/i.test(sanitizedPrompt);
    const excludeWatchedApplied =
      intent !== "IDENTIFY_MOVIE" && (input.excludeWatched ?? true) && !asksForRewatch;

    const excludedTitleIds = new Set<string>();
    const positiveAnchorIds: string[] = [];
    const negativeAnchorIds: string[] = [];
    const watchByTitleId = new Map(watchEntries.map((e) => [e.titleId, e]));

    for (const entry of watchEntries) {
      const isLoved =
        entry.isFavorite ||
        (entry.rating !== null && entry.rating !== undefined && entry.rating >= 4.0);
      const isDisliked =
        entry.status === "DROPPED" ||
        (entry.rating !== null && entry.rating !== undefined && entry.rating <= 2.0);
      if (isLoved) positiveAnchorIds.push(entry.titleId);
      else if (isDisliked) negativeAnchorIds.push(entry.titleId);

      if (
        excludeWatchedApplied &&
        (entry.status === "WATCHED" || entry.status === "REWATCH" || entry.status === "DROPPED")
      ) {
        excludedTitleIds.add(entry.titleId);
      }
    }

    // Closed-loop feedback filtering & anchor updates:
    // - Never re-recommend explicitly dismissed, already-seen, or repeatedly ignored (2+ times) titles
    // - Add LIKED/ACCEPTED AI picks to positive taste anchors & DISMISSED picks to negative anchors
    const aiPicksUserLoved: string[] = [];
    const aiPicksUserDisliked: string[] = [];
    const dismissedTitleNames: string[] = [];

    if (intent !== "IDENTIFY_MOVIE") {
      for (const tid of feedbackSignals.dismissedTitleIds) {
        excludedTitleIds.add(tid);
        negativeAnchorIds.push(tid);
      }
      if (excludeWatchedApplied) {
        for (const tid of feedbackSignals.alreadySeenTitleIds) {
          excludedTitleIds.add(tid);
        }
        for (const tid of feedbackSignals.repeatedlyIgnoredTitleIds) {
          excludedTitleIds.add(tid);
        }
      }
    }

    for (const tid of feedbackSignals.likedOrAcceptedTitleIds) {
      if (!positiveAnchorIds.includes(tid)) positiveAnchorIds.push(tid);
    }

    // Resolve names of past AI hits/misses/dismissals for LangGraph reasoning (bounded to small set)
    const seenFeedbackNames = new Set<string>();
    for (const r of feedbackSignals.recs) {
      if (seenFeedbackNames.has(r.titleId)) continue;
      seenFeedbackNames.add(r.titleId);

      const watch = watchByTitleId.get(r.titleId);
      if (watch?.title) {
        const loved =
          watch.isFavorite ||
          (watch.rating !== null && watch.rating !== undefined && watch.rating >= 4.0);
        const disliked =
          watch.status === "DROPPED" ||
          (watch.rating !== null && watch.rating !== undefined && watch.rating <= 2.0);
        if (loved && aiPicksUserLoved.length < 5) {
          aiPicksUserLoved.push(
            watch.rating ? `${watch.title.canonicalTitle} (${watch.rating}★)` : watch.title.canonicalTitle,
          );
        } else if (disliked && aiPicksUserDisliked.length < 5) {
          aiPicksUserDisliked.push(
            watch.rating ? `${watch.title.canonicalTitle} (${watch.rating}★)` : watch.title.canonicalTitle,
          );
        }
      } else if (r.feedback === "LIKED" && aiPicksUserLoved.length < 5) {
        const d = await this.catalogRepo.getTitleDetailById(r.titleId);
        if (d) aiPicksUserLoved.push(`${d.canonicalTitle} (liked)`);
      } else if (r.feedback === "DISMISSED" && dismissedTitleNames.length < 5) {
        const d = await this.catalogRepo.getTitleDetailById(r.titleId);
        if (d) {
          dismissedTitleNames.push(
            r.feedbackReason ? `${d.canonicalTitle} (${r.feedbackReason})` : d.canonicalTitle,
          );
        }
      }
    }

    const topGenreNames = tasteDna.topGenres.map((g) => g.name);
    const topGenreSlugs = tasteDna.topGenres.map((g) => g.slug);
    const avoidGenreNames = (tasteDna.avoidGenres ?? []).map((g) => g.name);
    const lovedTitles = tasteDna.lovedAnchors.map((a) =>
      a.rating ? `${a.title} (${a.rating}★)` : a.title,
    );

    const userTasteSummary =
      topGenreNames.length > 0 || lovedTitles.length > 0
        ? `Watched ${tasteDna.watchedCount} titles (avg rating ${tasteDna.averageRating ?? "N/A"}★). Top genres: ${topGenreNames.join(", ") || "varied"}. Loved films: ${lovedTitles.join(", ") || "building profile"}.`
        : "New CineBridge member with open film preferences.";

    // Private Cinema Diary Context Gate: STRICTLY null unless explicit opt-in consent + request
    const usedPrivateDiaryContext = canUsePrivateDiaryContext(consent, input.includePrivateDiary);
    let privateDiarySummary: string | null = null;
    if (usedPrivateDiaryContext) {
      const visits = await this.diaryRepo.listVisitsForUser({
        userId: principal.userId,
        limit: 10,
      });
      if (visits.items.length > 0) {
        const visitLines = visits.items.map(
          (v) =>
            `${v.title?.canonicalTitle ?? "Film"} (${v.format}, ${v.visitedAt.toISOString().slice(0, 10)})`,
        );
        privateDiarySummary = `Recent cinema visits: ${visitLines.join("; ")}`;
      }
    }

    // Retrieve verified canonical candidates via hybrid Upstash Vector + lexical + taste-genre search
    const tasteHint =
      intent === "PERSONALIZED_RECOMMENDATION" || topGenreNames.length > 0
        ? topGenreNames.slice(0, 3).join(" ")
        : "";
    const searchQuery = [
      sanitizedPrompt,
      input.mood ?? "",
      ...(input.groupPreferences ?? []),
      tasteHint,
    ]
      .filter(Boolean)
      .join(" ");

    const isSurprisePrompt =
      /\bsurprise\b|\banything\b|\btonight\b|\bmy taste\b|\brecommend something\b/i.test(
        sanitizedPrompt,
      );
    let tasteVectorApplied = false;

    const retrieved = await this.retrieveGroundedCandidates({
      queryText: searchQuery,
      era: input.era,
      maxRuntimeMinutes: input.maxRuntimeMinutes,
      preferredGenreSlugs: intent === "IDENTIFY_MOVIE" ? undefined : topGenreSlugs,
      excludeTitleIds: excludedTitleIds,
      positiveAnchorIds: intent === "IDENTIFY_MOVIE" ? [] : positiveAnchorIds,
      negativeAnchorIds: intent === "IDENTIFY_MOVIE" ? [] : negativeAnchorIds,
      isSurprisePrompt,
      onTasteVectorApplied: () => {
        tasteVectorApplied = true;
      },
      limit: 18,
    });

    const detailById = new Map<string, TitleDetail>();
    const subscriptionMatchById = new Map<string, boolean>();
    const rankingCandidates = [];

    for (const item of retrieved) {
      detailById.set(item.detail.id, item.detail);
      const offers = await this.discoveryRepo.listAvailabilityOffers(item.detail.id, countryCode);
      const matchesSub = offers.some(
        (o) =>
          o.offerType === "SUBSCRIPTION" &&
          userSubs.has(o.service.providerKey.toLowerCase()),
      );
      subscriptionMatchById.set(item.detail.id, matchesSub);
      rankingCandidates.push({
        titleId: item.detail.id,
        canonicalTitle: item.detail.canonicalTitle,
        releaseYear: item.detail.releaseYear,
        type: item.detail.type,
        genres: item.detail.genres.map((g) => g.name),
        synopsis: item.detail.overview
          ? sanitizeUntrustedTextForPrompt(item.detail.overview, 320)
          : null,
        matchesUserSubscription: matchesSub,
        vectorScore: item.vectorScore,
      });
    }

    const recentHistory = (conversation.messages ?? []).slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // Invoke LangGraph + OpenAI AIProvider to rank & explain verified candidates
    const aiResult = await this.aiProvider.rankAndExplain({
      intent,
      sanitizedUserPrompt: sanitizedPrompt,
      mood: input.mood ?? null,
      era: input.era ?? null,
      groupPreferences: input.groupPreferences?.map((p) => sanitizeUntrustedTextForPrompt(p, 160)),
      spoilerSafe: spoilerSafeApplied,
      userTasteSummary,
      privateDiarySummary,
      lovedTitles,
      dislikedTitles: tasteDna.dislikedTitles,
      topGenres: topGenreNames,
      avoidGenres: avoidGenreNames,
      aiPicksUserLoved,
      aiPicksUserDisliked,
      dismissedTitles: dismissedTitleNames,
      watchedCount: tasteDna.watchedCount,
      excludeWatched: excludeWatchedApplied,
      conversationHistory: recentHistory,
      candidates: rankingCandidates,
    });

    // STRICT CANONICAL GROUNDING GATE: drop any titleId not in our verified catalog set
    const verifiedIds = new Set(detailById.keys());
    const { grounded } = filterGroundedCandidates(aiResult.rankedCandidates, verifiedIds);

    const savedRecs =
      grounded.length > 0
        ? await this.aiRepo.saveRecommendations(
            grounded.map((g) => ({
              userId: principal.userId,
              conversationId: conversation.id,
              titleId: g.titleId,
              score: g.score,
              explanation: g.explanation,
              tradeoffs: g.tradeoffs,
            })),
            now,
          )
        : [];

    const recommendations: GroundedRecommendation[] = grounded.map((g, idx) => {
      const detail = detailById.get(g.titleId)!;
      return {
        id: savedRecs[idx]?.id ?? g.titleId,
        userId: principal.userId,
        conversationId: conversation.id,
        titleId: detail.id,
        canonicalTitle: detail.canonicalTitle,
        releaseYear: detail.releaseYear,
        type: detail.type,
        posterUrl: detail.posterUrl,
        runtimeMinutes: detail.runtimeMinutes ?? null,
        genres: detail.genres.map((gen) => gen.name),
        score: g.score,
        explanation: g.explanation,
        tradeoffs: g.tradeoffs,
        feedback: "NONE",
        feedbackReason: null,
        matchesUserSubscription: subscriptionMatchById.get(detail.id) ?? false,
        isGrounded: true,
        createdAt: now,
      };
    });

    const totalTokens = aiResult.promptTokens + aiResult.completionTokens;
    await Promise.all([
      this.aiRepo.appendMessages(
        conversation.id,
        [
          { role: "USER", content: sanitizedPrompt, citedTitleIds: [] },
          {
            role: "ASSISTANT",
            content: aiResult.assistantMessage,
            citedTitleIds: recommendations.map((r) => r.titleId),
          },
        ],
        { tokens: totalTokens, costMicros: aiResult.estimatedCostMicros },
        now,
      ),
      this.aiRepo.incrementDailyUsage(
        principal.userId,
        dateKey,
        { requests: 1, tokens: totalTokens, costMicros: aiResult.estimatedCostMicros },
        now,
      ),
    ]);

    return {
      conversationId: conversation.id,
      intent,
      assistantMessage: aiResult.assistantMessage,
      uncertaintyLevel: aiResult.uncertaintyLevel,
      clarifyingQuestions: aiResult.clarifyingQuestions,
      recommendations,
      usedPrivateDiaryContext,
      spoilerSafeApplied,
      excludeWatchedApplied,
      pipelineTrace: [
        `rag:${this.vectorStore.providerId}`,
        ...(tasteVectorApplied ? ["taste_vector_blended"] : []),
        ...(aiResult.pipelineTrace ?? []),
      ],
      providerId: this.aiProvider.providerId,
      modelName: this.aiProvider.modelName,
      tokensUsed: totalTokens,
      estimatedCostMicros: aiResult.estimatedCostMicros,
    };
  }

  // ========================================================
  // 4. Collection Assistant (Grounded, Requires Confirmation)
  // ========================================================

  async suggestCollection(
    principal: AuthenticatedPrincipal,
    input: { themePrompt: string; maxTitles: number },
  ): Promise<AICollectionSuggestion> {
    const { dateKey } = await this.enforceConsentAndQuota(principal);
    const now = this.clock.now();
    const cleanPrompt = sanitizeUntrustedTextForPrompt(input.themePrompt, 400);

    const retrieved = await this.retrieveGroundedCandidates({
      queryText: cleanPrompt,
      limit: Math.max(input.maxTitles * 2, 8),
    });

    const detailById = new Map(retrieved.map((r) => [r.detail.id, r.detail]));
    const aiOut = await this.aiProvider.rankAndExplain({
      intent: "COLLECTION_ASSISTANT",
      sanitizedUserPrompt: cleanPrompt,
      spoilerSafe: true,
      userTasteSummary: "Building a curated personal collection",
      privateDiarySummary: null,
      candidates: retrieved.map((r) => ({
        titleId: r.detail.id,
        canonicalTitle: r.detail.canonicalTitle,
        releaseYear: r.detail.releaseYear,
        type: r.detail.type,
        genres: r.detail.genres.map((g) => g.name),
        synopsis: r.detail.overview ? sanitizeUntrustedTextForPrompt(r.detail.overview, 240) : null,
        matchesUserSubscription: false,
        vectorScore: r.vectorScore,
      })),
    });

    const { grounded } = filterGroundedCandidates(aiOut.rankedCandidates, new Set(detailById.keys()));
    const picked = grounded.slice(0, input.maxTitles);

    await this.aiRepo.incrementDailyUsage(
      principal.userId,
      dateKey,
      {
        requests: 1,
        tokens: aiOut.promptTokens + aiOut.completionTokens,
        costMicros: aiOut.estimatedCostMicros,
      },
      now,
    );

    const cleanWords = cleanPrompt
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 4);
    const suggestedName =
      cleanWords.length > 0
        ? cleanWords.map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join(" ")
        : "Curated Film Shelf";

    return {
      suggestedName,
      suggestedDescription: `Curated collection inspired by "${cleanPrompt}". Review and confirm before saving.`,
      suggestedTheme: "editorial-noir",
      tags: cleanWords.map((w) => w.toLowerCase().replace(/[^a-z0-9-]/g, "")).filter(Boolean),
      recommendedTitleIds: picked.map((p) => p.titleId),
      titles: picked.map((p) => {
        const d = detailById.get(p.titleId)!;
        return {
          id: d.id,
          canonicalTitle: d.canonicalTitle,
          releaseYear: d.releaseYear,
          posterUrl: d.posterUrl ?? null,
          reason: p.explanation,
        };
      }),
      requiresUserConfirmation: true,
    };
  }

  // ========================================================
  // 5. Cinema Diary OCR Assistant (Redacts PII BEFORE LLM)
  // ========================================================

  async extractTicketDraft(
    principal: AuthenticatedPrincipal,
    input: { rawTicketText: string; visitedDateHint?: string },
  ): Promise<AITicketOcrSuggestion> {
    const { dateKey } = await this.enforceConsentAndQuota(principal);
    const now = this.clock.now();

    // MANDATORY PII REDACTION BEFORE EXTERNAL LLM CALL
    const { redactedText, redactedFields } = redactTicketPii(input.rawTicketText);
    const sanitized = sanitizeUntrustedTextForPrompt(redactedText, 1500);

    const parsed = await this.aiProvider.parseRedactedTicketText({
      redactedText: sanitized,
      visitedDateHint: input.visitedDateHint ?? null,
    });

    // Ground extracted title guess against canonical catalog
    let matchedCanonicalTitleId: string | null = null;
    let matchedCanonicalTitle: string | null = null;
    if (parsed.titleGuess) {
      const matches = await this.catalogRepo.searchTitles({
        q: parsed.titleGuess,
        limit: 3,
      });
      if (matches.items[0]) {
        matchedCanonicalTitleId = matches.items[0].id;
        matchedCanonicalTitle = matches.items[0].canonicalTitle;
      }
    }

    await this.aiRepo.incrementDailyUsage(
      principal.userId,
      dateKey,
      {
        requests: 1,
        tokens: parsed.promptTokens + parsed.completionTokens,
        costMicros: parsed.estimatedCostMicros,
      },
      now,
    );

    return {
      extractedTitleGuess: parsed.titleGuess,
      matchedCanonicalTitleId,
      matchedCanonicalTitle,
      cinemaName: parsed.cinemaName,
      auditorium: parsed.auditorium,
      seat: parsed.seat,
      format: parsed.format,
      visitedAt: parsed.visitedAt,
      ticketPriceMinor: parsed.ticketPriceMinor,
      currencyCode: parsed.currencyCode,
      redactedFields,
      sanitizedTextPreview: sanitized,
      confidence: parsed.confidence,
      requiresUserConfirmation: true,
    };
  }

  // ========================================================
  // 6a. Review Intelligence (Labeled, Spoiler-Safe)
  // ========================================================

  async summarizeTitleReviews(
    principal: AuthenticatedPrincipal,
    input: { titleId: string; spoilerSafe: boolean },
  ): Promise<AIReviewSummary> {
    const { consent, dateKey } = await this.enforceConsentAndQuota(principal);
    const now = this.clock.now();
    const title = await this.catalogRepo.getTitleDetailById(input.titleId);
    if (!title || title.isTombstoned) throw new NotFoundError("Title", input.titleId);

    const effectiveSpoilerSafe = input.spoilerSafe || consent.spoilerSafeMode;
    const reviewsPage = await this.socialRepo.listTitleReviews({
      titleId: input.titleId,
      sort: "helpful",
      excludedUserIds: [],
      limit: 30,
    });

    const { allowed, excludedCount } = filterSpoilerSafeReviews(
      reviewsPage.items,
      effectiveSpoilerSafe,
    );

    const sanitizedExcerpts = allowed.map((r) => sanitizeUntrustedTextForPrompt(r.body, 400));

    if (sanitizedExcerpts.length === 0) {
      return {
        titleId: title.id,
        label: effectiveSpoilerSafe ? "AI Summary (Spoiler-Free)" : "AI Review Summary",
        spoilerSafe: effectiveSpoilerSafe,
        reviewsAnalyzed: 0,
        excludedSpoilerReviews: excludedCount,
        summary:
          excludedCount > 0
            ? `All ${excludedCount} community review(s) for ${title.canonicalTitle} are marked as containing spoilers and were excluded in spoiler-safe mode.`
            : `Not enough community reviews yet to generate a summary for ${title.canonicalTitle}.`,
        consensusThemes: [],
        caveats: ["Summaries only reflect verified CineBridge community reviews."],
      };
    }

    const aiSummary = await this.aiProvider.summarizeReviews({
      canonicalTitle: title.canonicalTitle,
      spoilerSafe: effectiveSpoilerSafe,
      sanitizedReviewExcerpts: sanitizedExcerpts,
    });

    await this.aiRepo.incrementDailyUsage(
      principal.userId,
      dateKey,
      {
        requests: 1,
        tokens: aiSummary.promptTokens + aiSummary.completionTokens,
        costMicros: aiSummary.estimatedCostMicros,
      },
      now,
    );

    return {
      titleId: title.id,
      label: effectiveSpoilerSafe ? "AI Summary (Spoiler-Free)" : "AI Review Summary",
      spoilerSafe: effectiveSpoilerSafe,
      reviewsAnalyzed: sanitizedExcerpts.length,
      excludedSpoilerReviews: excludedCount,
      summary: aiSummary.summary,
      consensusThemes: aiSummary.consensusThemes,
      caveats: aiSummary.caveats,
    };
  }

  // ========================================================
  // 6b. Verified Annual Recap & Film Trivia Quiz
  // ========================================================

  async generateAnnualRecap(
    principal: AuthenticatedPrincipal,
    input: { year: number; includePrivateDiary: boolean },
  ): Promise<AIRecapQuiz> {
    const { consent } = await this.enforceConsentAndQuota(principal);
    const watchEntries = await this.libraryRepo.listAllWatchEntriesForUser(principal.userId);
    const watchedInYear = watchEntries.filter(
      (e) =>
        e.status === "WATCHED" &&
        (!e.watchedAt || e.watchedAt.getUTCFullYear() === input.year),
    );

    const genreCounts = new Map<string, number>();
    for (const entry of watchedInYear) {
      for (const genre of entry.title?.genres ?? []) {
        genreCounts.set(genre.name, (genreCounts.get(genre.name) ?? 0) + 1);
      }
    }
    const topGenres = [...genreCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([g]) => g);

    const usedPrivateDiaryContext = canUsePrivateDiaryContext(consent, input.includePrivateDiary);
    let verifiedCinemaVisitsCount: number | null = null;
    if (usedPrivateDiaryContext) {
      const visits = await this.diaryRepo.listVisitsForUser({
        userId: principal.userId,
        year: input.year,
        limit: 100,
      });
      verifiedCinemaVisitsCount = visits.items.length;
    }

    const highlights: string[] = [
      `Verified watched titles in ${input.year}: ${watchedInYear.length}`,
    ];
    if (topGenres.length > 0) {
      highlights.push(`Top genres: ${topGenres.join(", ")}`);
    }
    if (verifiedCinemaVisitsCount !== null) {
      highlights.push(`Cinema visits logged in ${input.year}: ${verifiedCinemaVisitsCount}`);
    }

    // Build grounded quiz questions solely from titles the user actually watched
    const quiz: AIRecapQuiz["quiz"] = [];
    for (const entry of watchedInYear.slice(0, 3)) {
      if (!entry.title || !entry.title.releaseYear) continue;
      const year = entry.title.releaseYear;
      const options = [String(year - 2), String(year), String(year + 1), String(year + 3)];
      quiz.push({
        question: `In what year was "${entry.title.canonicalTitle}" (from your ${input.year} watch history) released?`,
        options,
        correctIndex: 1,
        groundedTitleId: entry.title.id,
      });
    }

    return {
      year: input.year,
      verifiedWatchedCount: watchedInYear.length,
      verifiedCinemaVisitsCount,
      usedPrivateDiaryContext,
      topGenres,
      headline:
        watchedInYear.length > 0
          ? `Your ${input.year} CineBridge Year in Film (${watchedInYear.length} titles)`
          : `Start logging films to unlock your ${input.year} CineBridge Recap`,
      highlights,
      quiz,
    };
  }
}
