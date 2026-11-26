import { inject, injectable } from "inversify";
import type { PrismaClient } from "@prisma/client";
import type { AIRepository } from "@cinebridge/application";
import type {
  AIConsentSettings,
  AIConversation,
  AIIntent,
  AIMessage,
  AIMessageRole,
  EmbeddingRecord,
  RecommendationFeedback,
  StoredRecommendationRecord,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

@injectable()
export class PrismaAIRepository implements AIRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async getConsent(userId: string): Promise<AIConsentSettings> {
    const pref = await this.prisma.preference.findUnique({ where: { userId } });
    return {
      aiEnabled: pref?.aiEnabled ?? true,
      allowPrivateDiaryContext: pref?.allowAiDiaryUsage ?? false,
      spoilerSafeMode: pref?.aiSpoilerSafeMode ?? true,
    };
  }

  async updateConsent(
    userId: string,
    patch: Partial<AIConsentSettings>,
    now: Date,
  ): Promise<AIConsentSettings> {
    const updated = await this.prisma.preference.upsert({
      where: { userId },
      create: {
        userId,
        aiEnabled: patch.aiEnabled ?? true,
        allowAiDiaryUsage: patch.allowPrivateDiaryContext ?? false,
        aiSpoilerSafeMode: patch.spoilerSafeMode ?? true,
        updatedAt: now,
      },
      update: {
        ...(patch.aiEnabled !== undefined ? { aiEnabled: patch.aiEnabled } : {}),
        ...(patch.allowPrivateDiaryContext !== undefined
          ? { allowAiDiaryUsage: patch.allowPrivateDiaryContext }
          : {}),
        ...(patch.spoilerSafeMode !== undefined
          ? { aiSpoilerSafeMode: patch.spoilerSafeMode }
          : {}),
        updatedAt: now,
      },
    });

    return {
      aiEnabled: updated.aiEnabled,
      allowPrivateDiaryContext: updated.allowAiDiaryUsage,
      spoilerSafeMode: updated.aiSpoilerSafeMode,
    };
  }

  async getDailyUsage(
    userId: string,
    dateKey: string,
  ): Promise<{ requestsUsed: number; tokensUsed: number; costMicros: number }> {
    const row = await this.prisma.aIUsageDaily.findUnique({
      where: { userId_dateKey: { userId, dateKey } },
    });
    return {
      requestsUsed: row?.requestsUsed ?? 0,
      tokensUsed: row?.tokensUsed ?? 0,
      costMicros: row?.costMicros ?? 0,
    };
  }

  async incrementDailyUsage(
    userId: string,
    dateKey: string,
    delta: { requests: number; tokens: number; costMicros: number },
    now: Date,
  ): Promise<void> {
    await this.prisma.aIUsageDaily.upsert({
      where: { userId_dateKey: { userId, dateKey } },
      create: {
        userId,
        dateKey,
        requestsUsed: delta.requests,
        tokensUsed: delta.tokens,
        costMicros: delta.costMicros,
        updatedAt: now,
      },
      update: {
        requestsUsed: { increment: delta.requests },
        tokensUsed: { increment: delta.tokens },
        costMicros: { increment: delta.costMicros },
        updatedAt: now,
      },
    });
  }

  async createConversation(
    input: { userId: string; title: string; intent: AIIntent },
    now: Date,
  ): Promise<AIConversation> {
    const row = await this.prisma.aIConversation.create({
      data: {
        userId: input.userId,
        title: input.title,
        intent: input.intent,
        createdAt: now,
        updatedAt: now,
      },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });

    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      intent: row.intent,
      totalTokensUsed: row.totalTokensUsed,
      estimatedCostMicros: row.estimatedCostMicros,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messages: row.messages,
    };
  }

  async findConversationById(
    conversationId: string,
    userId: string,
  ): Promise<AIConversation | null> {
    const row = await this.prisma.aIConversation.findFirst({
      where: { id: conversationId, userId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      intent: row.intent,
      totalTokensUsed: row.totalTokensUsed,
      estimatedCostMicros: row.estimatedCostMicros,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messages: row.messages,
    };
  }

  async listConversations(userId: string, limit: number): Promise<AIConversation[]> {
    const rows = await this.prisma.aIConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      title: row.title,
      intent: row.intent,
      totalTokensUsed: row.totalTokensUsed,
      estimatedCostMicros: row.estimatedCostMicros,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messages: row.messages,
    }));
  }

  async appendMessages(
    conversationId: string,
    messages: Array<{ role: AIMessageRole; content: string; citedTitleIds: string[] }>,
    usageDelta: { tokens: number; costMicros: number },
    now: Date,
  ): Promise<AIMessage[]> {
    const created: AIMessage[] = [];
    for (const msg of messages) {
      const row = await this.prisma.aIMessage.create({
        data: {
          conversationId,
          role: msg.role,
          content: msg.content,
          citedTitleIds: msg.citedTitleIds,
          createdAt: now,
        },
      });
      created.push(row);
    }

    await this.prisma.aIConversation.update({
      where: { id: conversationId },
      data: {
        totalTokensUsed: { increment: usageDelta.tokens },
        estimatedCostMicros: { increment: usageDelta.costMicros },
        updatedAt: now,
      },
    });

    return created;
  }

  async deleteConversation(conversationId: string, userId: string): Promise<boolean> {
    const deleted = await this.prisma.aIConversation.deleteMany({
      where: { id: conversationId, userId },
    });
    return deleted.count > 0;
  }

  async deleteAllUserAIData(
    userId: string,
  ): Promise<{ conversationsDeleted: number; recommendationsDeleted: number }> {
    const [recs, convs] = await this.prisma.$transaction([
      this.prisma.recommendation.deleteMany({ where: { userId } }),
      this.prisma.aIConversation.deleteMany({ where: { userId } }),
    ]);
    return {
      conversationsDeleted: convs.count,
      recommendationsDeleted: recs.count,
    };
  }

  async saveRecommendations(
    records: Array<{
      userId: string;
      conversationId: string | null;
      titleId: string;
      score: number;
      explanation: string;
      tradeoffs: string | null;
    }>,
    now: Date,
  ): Promise<Array<{ id: string; titleId: string; createdAt: Date }>> {
    const saved: Array<{ id: string; titleId: string; createdAt: Date }> = [];
    for (const r of records) {
      const row = await this.prisma.recommendation.create({
        data: {
          userId: r.userId,
          conversationId: r.conversationId,
          titleId: r.titleId,
          score: r.score,
          explanation: r.explanation,
          tradeoffs: r.tradeoffs,
          createdAt: now,
        },
        select: { id: true, titleId: true, createdAt: true },
      });
      saved.push(row);
    }
    return saved;
  }

  async listUserRecommendations(
    userId: string,
    limit: number,
  ): Promise<StoredRecommendationRecord[]> {
    const rows = await this.prisma.recommendation.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      conversationId: r.conversationId,
      titleId: r.titleId,
      score: r.score,
      explanation: r.explanation,
      tradeoffs: r.tradeoffs,
      feedback: r.feedback,
      feedbackReason: r.feedbackReason,
      feedbackAt: r.feedbackAt,
      createdAt: r.createdAt,
    }));
  }

  async updateRecommendationFeedback(input: {
    recommendationId: string;
    userId: string;
    feedback: RecommendationFeedback;
    reason?: string | null;
    now: Date;
  }): Promise<StoredRecommendationRecord | null> {
    const existing = await this.prisma.recommendation.findFirst({
      where: { id: input.recommendationId, userId: input.userId },
    });
    if (!existing) return null;

    const updated = await this.prisma.recommendation.update({
      where: { id: existing.id },
      data: {
        feedback: input.feedback,
        feedbackReason: input.feedback === "NONE" ? null : (input.reason ?? null),
        feedbackAt: input.feedback === "NONE" ? null : input.now,
      },
    });

    return {
      id: updated.id,
      userId: updated.userId,
      conversationId: updated.conversationId,
      titleId: updated.titleId,
      score: updated.score,
      explanation: updated.explanation,
      tradeoffs: updated.tradeoffs,
      feedback: updated.feedback,
      feedbackReason: updated.feedbackReason,
      feedbackAt: updated.feedbackAt,
      createdAt: updated.createdAt,
    };
  }

  async findEmbeddingRecord(
    targetType: "TITLE" | "REVIEW",
    targetId: string,
    namespace: string,
  ): Promise<EmbeddingRecord | null> {
    const row = await this.prisma.embeddingRecord.findUnique({
      where: {
        targetType_targetId_namespace: { targetType, targetId, namespace },
      },
    });
    return row ?? null;
  }

  async upsertEmbeddingRecord(
    input: {
      targetType: "TITLE" | "REVIEW";
      targetId: string;
      provider: string;
      namespace: string;
      modelName: string;
      dimensions: number;
      contentHash: string;
    },
    now: Date,
  ): Promise<EmbeddingRecord> {
    return this.prisma.embeddingRecord.upsert({
      where: {
        targetType_targetId_namespace: {
          targetType: input.targetType,
          targetId: input.targetId,
          namespace: input.namespace,
        },
      },
      create: {
        ...input,
        updatedAt: now,
      },
      update: {
        provider: input.provider,
        modelName: input.modelName,
        dimensions: input.dimensions,
        contentHash: input.contentHash,
        updatedAt: now,
      },
    });
  }
}
