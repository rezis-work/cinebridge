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

  async getTasteProfile(principal: AuthenticatedPrincipal): Promise<UserTasteDna> {
    const watchEntries = await this.libraryRepo.listAllWatchEntriesForUser(principal.userId);
    const genreScores = new Map<string, { slug: string; name: string; weight: number; count: number }>();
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

    for (const entry of watchEntries) {
      if (entry.status === "WATCHED" || entry.status === "REWATCH") watchedCount += 1;
      if (entry.status === "WATCH_LATER") watchlistCount += 1;
      if (entry.isFavorite) favoritesCount += 1;
      if (typeof entry.rating === "number") ratedScores.push(entry.rating);

      const isLoved = entry.isFavorite || (entry.rating !== null && entry.rating !== undefined && entry.rating >= 4.0);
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

      if (entry.isFavorite || entry.status === "WATCHED" || entry.status === "REWATCH") {
        const w =
          (entry.isFavorite ? 3 : 0) +
          (entry.rating && entry.rating >= 4.5 ? 3 : entry.rating && entry.rating >= 4 ? 2 : 1);
        for (const g of entry.title?.genres ?? []) {
          const prev = genreScores.get(g.slug);
          if (prev) {
            prev.weight += w;
            prev.count += 1;
          } else {
            genreScores.set(g.slug, { slug: g.slug, name: g.name, weight: w, count: 1 });
          }
        }
      }
    }

    const topGenres = [...genreScores.values()]
      .sort((a, b) => b.weight - a.weight || b.count - a.count)
      .slice(0, 6)
      .map(({ slug, name, count }) => ({ slug, name, count }));

    const lovedAnchors = lovedCandidates
      .sort((a, b) => b.rankWeight - a.rankWeight)
      .slice(0, 6)
      .map(({ id, title, year, rating, posterUrl }) => ({ id, title, year, rating, posterUrl }));

    const averageRating =
      ratedScores.length > 0
        ? Math.round((ratedScores.reduce((s, r) => s + r, 0) / ratedScores.length) * 100) / 100
        : null;

    return {
      watchedCount,
      watchlistCount,
      favoritesCount,
      averageRating,
      topGenres,
      lovedAnchors,
      dislikedTitles: dislikedTitles.slice(0, 6),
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
    limit: number;
  }): Promise<Array<{ detail: TitleDetail; vectorScore: number }>> {
    const { yearFrom, yearTo } = parseEraRange(params.era);
    const exclude = params.excludeTitleIds ?? new Set<string>();
    const fetchWindow = Math.min(48, Math.max(params.limit * 2, 20));

    // 1. Semantic retrieval from Upstash Vector (gracefully degrades if vector store is empty/unavailable)
    const vectorScores = new Map<string, number>();
    try {
      const queryEmb = await this.aiProvider.generateEmbedding(params.queryText);
      const vectorHits = await this.vectorStore.query({
        vector: queryEmb.vector,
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

    // Load user preferences & strictly isolated personal Taste DNA
    const [account, tasteDna, watchEntries] = await Promise.all([
      this.userRepo.findAccountById(principal.userId),
      this.getTasteProfile(principal),
      this.libraryRepo.listAllWatchEntriesForUser(principal.userId),
    ]);
    const countryCode = (input.countryCode ?? account?.preference.countryCode ?? "GE").toUpperCase();
    const userSubs = new Set(
      (account?.preference.selectedStreamingServices ?? []).map((s) => s.toLowerCase()),
    );

    const asksForRewatch = /\brewatch\b|\bwatched\b|\bagain\b|\bfavorites?\b/i.test(sanitizedPrompt);
    const excludeWatchedApplied =
      intent !== "IDENTIFY_MOVIE" && (input.excludeWatched ?? true) && !asksForRewatch;

    const watchedTitleIds = new Set<string>();
    if (excludeWatchedApplied) {
      for (const entry of watchEntries) {
        if (entry.status === "WATCHED" || entry.status === "REWATCH" || entry.status === "DROPPED") {
          watchedTitleIds.add(entry.titleId);
        }
      }
    }

    const topGenreNames = tasteDna.topGenres.map((g) => g.name);
    const topGenreSlugs = tasteDna.topGenres.map((g) => g.slug);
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

    const retrieved = await this.retrieveGroundedCandidates({
      queryText: searchQuery,
      era: input.era,
      maxRuntimeMinutes: input.maxRuntimeMinutes,
      preferredGenreSlugs: intent === "IDENTIFY_MOVIE" ? undefined : topGenreSlugs,
      excludeTitleIds: watchedTitleIds,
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
