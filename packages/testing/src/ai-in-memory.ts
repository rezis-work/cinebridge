import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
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

@injectable()
export class InMemoryAIRepository implements AIRepository {
  public readonly consents = new Map<string, AIConsentSettings>();
  public readonly dailyUsage = new Map<
    string,
    { requestsUsed: number; tokensUsed: number; costMicros: number }
  >();
  public readonly conversations = new Map<string, AIConversation>();
  public readonly recommendations: StoredRecommendationRecord[] = [];
  public readonly embeddings = new Map<string, EmbeddingRecord>();

  async getConsent(userId: string): Promise<AIConsentSettings> {
    return (
      this.consents.get(userId) ?? {
        aiEnabled: true,
        allowPrivateDiaryContext: false,
        spoilerSafeMode: true,
      }
    );
  }

  async updateConsent(
    userId: string,
    patch: Partial<AIConsentSettings>,
  ): Promise<AIConsentSettings> {
    const current = await this.getConsent(userId);
    const next: AIConsentSettings = {
      aiEnabled: patch.aiEnabled ?? current.aiEnabled,
      allowPrivateDiaryContext:
        patch.allowPrivateDiaryContext ?? current.allowPrivateDiaryContext,
      spoilerSafeMode: patch.spoilerSafeMode ?? current.spoilerSafeMode,
    };
    this.consents.set(userId, next);
    return next;
  }

  async getDailyUsage(
    userId: string,
    dateKey: string,
  ): Promise<{ requestsUsed: number; tokensUsed: number; costMicros: number }> {
    return (
      this.dailyUsage.get(`${userId}:${dateKey}`) ?? {
        requestsUsed: 0,
        tokensUsed: 0,
        costMicros: 0,
      }
    );
  }

  async incrementDailyUsage(
    userId: string,
    dateKey: string,
    delta: { requests: number; tokens: number; costMicros: number },
  ): Promise<void> {
    const key = `${userId}:${dateKey}`;
    const cur = await this.getDailyUsage(userId, dateKey);
    this.dailyUsage.set(key, {
      requestsUsed: cur.requestsUsed + delta.requests,
      tokensUsed: cur.tokensUsed + delta.tokens,
      costMicros: cur.costMicros + delta.costMicros,
    });
  }

  async createConversation(
    input: { userId: string; title: string; intent: AIIntent },
    now: Date,
  ): Promise<AIConversation> {
    const conv: AIConversation = {
      id: randomUUID(),
      userId: input.userId,
      title: input.title,
      intent: input.intent,
      totalTokensUsed: 0,
      estimatedCostMicros: 0,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    this.conversations.set(conv.id, conv);
    return conv;
  }

  async findConversationById(
    conversationId: string,
    userId: string,
  ): Promise<AIConversation | null> {
    const conv = this.conversations.get(conversationId);
    if (!conv || conv.userId !== userId) return null;
    return conv;
  }

  async listConversations(userId: string, limit: number): Promise<AIConversation[]> {
    return [...this.conversations.values()]
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, limit);
  }

  async appendMessages(
    conversationId: string,
    messages: Array<{ role: AIMessageRole; content: string; citedTitleIds: string[] }>,
    usageDelta: { tokens: number; costMicros: number },
    now: Date,
  ): Promise<AIMessage[]> {
    const conv = this.conversations.get(conversationId);
    if (!conv) return [];
    const created: AIMessage[] = messages.map((m) => ({
      id: randomUUID(),
      conversationId,
      role: m.role,
      content: m.content,
      citedTitleIds: m.citedTitleIds,
      createdAt: now,
    }));
    conv.messages.push(...created);
    conv.totalTokensUsed += usageDelta.tokens;
    conv.estimatedCostMicros += usageDelta.costMicros;
    conv.updatedAt = now;
    return created;
  }

  async deleteConversation(conversationId: string, userId: string): Promise<boolean> {
    const conv = this.conversations.get(conversationId);
    if (!conv || conv.userId !== userId) return false;
    this.conversations.delete(conversationId);
    return true;
  }

  async deleteAllUserAIData(
    userId: string,
  ): Promise<{ conversationsDeleted: number; recommendationsDeleted: number }> {
    let conversationsDeleted = 0;
    for (const [id, conv] of this.conversations.entries()) {
      if (conv.userId === userId) {
        this.conversations.delete(id);
        conversationsDeleted += 1;
      }
    }
    const before = this.recommendations.length;
    for (let i = this.recommendations.length - 1; i >= 0; i -= 1) {
      if (this.recommendations[i]?.userId === userId) {
        this.recommendations.splice(i, 1);
      }
    }
    return {
      conversationsDeleted,
      recommendationsDeleted: before - this.recommendations.length,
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
    const out: Array<{ id: string; titleId: string; createdAt: Date }> = [];
    for (const rec of records) {
      const id = randomUUID();
      this.recommendations.push({
        id,
        ...rec,
        feedback: "NONE",
        feedbackReason: null,
        feedbackAt: null,
        createdAt: now,
      });
      out.push({ id, titleId: rec.titleId, createdAt: now });
    }
    return out;
  }

  async listUserRecommendations(
    userId: string,
    limit: number,
  ): Promise<StoredRecommendationRecord[]> {
    return this.recommendations
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  async updateRecommendationFeedback(input: {
    recommendationId: string;
    userId: string;
    feedback: RecommendationFeedback;
    reason?: string | null;
    now: Date;
  }): Promise<StoredRecommendationRecord | null> {
    const row = this.recommendations.find(
      (r) => r.id === input.recommendationId && r.userId === input.userId,
    );
    if (!row) return null;
    row.feedback = input.feedback;
    row.feedbackReason = input.feedback === "NONE" ? null : (input.reason ?? null);
    row.feedbackAt = input.feedback === "NONE" ? null : input.now;
    return { ...row };
  }

  async findEmbeddingRecord(
    targetType: "TITLE" | "REVIEW",
    targetId: string,
    namespace: string,
  ): Promise<EmbeddingRecord | null> {
    return this.embeddings.get(`${targetType}:${targetId}:${namespace}`) ?? null;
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
    const key = `${input.targetType}:${input.targetId}:${input.namespace}`;
    const existing = this.embeddings.get(key);
    const rec: EmbeddingRecord = {
      id: existing?.id ?? randomUUID(),
      ...input,
      updatedAt: now,
    };
    this.embeddings.set(key, rec);
    return rec;
  }
}
