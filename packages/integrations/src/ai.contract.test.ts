import { describe, expect, it } from "vitest";
import type { Index } from "@upstash/vector";
import { OpenAIProvider } from "./ai/openai.provider.js";
import {
  InMemoryVectorStoreProvider,
  UpstashVectorStoreProvider,
} from "./ai/upstash-vector.provider.js";
import type { FetchLike } from "./tmdb.provider.js";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Phase 7 Integrations: Upstash Vector & OpenAI Provider Contracts", () => {
  it("delegates upsert, namespace-scoped query with metadata filter, and delete to @upstash/vector Index", async () => {
    const calls: Array<{ op: string; ns: string; payload: unknown }> = [];

    const mockIndex = {
      namespace: (ns: string) => ({
        upsert: async (items: unknown) => {
          calls.push({ op: "upsert", ns, payload: items });
          return "Success";
        },
        query: async (params: unknown) => {
          calls.push({ op: "query", ns, payload: params });
          return [
            {
              id: "11111111-1111-4111-8111-111111111111",
              score: 0.94,
              metadata: { targetType: "TITLE", titleId: "11111111-1111-4111-8111-111111111111" },
            },
          ];
        },
        delete: async (ids: unknown) => {
          calls.push({ op: "delete", ns, payload: ids });
          return { deleted: 1 };
        },
      }),
    } as unknown as Index;

    const provider = new UpstashVectorStoreProvider({
      url: "https://mock-upstash-vector.upstash.io",
      token: "mock-token",
      defaultNamespace: "catalog-titles",
      indexClient: mockIndex,
    });

    await provider.upsert([
      {
        id: "11111111-1111-4111-8111-111111111111",
        vector: [0.5, 0.5],
        metadata: {
          targetType: "TITLE",
          titleId: "11111111-1111-4111-8111-111111111111",
          type: "MOVIE",
          releaseYear: 2014,
          genres: ["Sci-Fi"],
        },
      },
    ]);

    const hits = await provider.query({
      vector: [0.5, 0.5],
      topK: 5,
      filter: "type = 'MOVIE'",
    });

    await provider.delete(["11111111-1111-4111-8111-111111111111"]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.score).toBe(0.94);
    expect(calls.map((c) => `${c.op}:${c.ns}`)).toEqual([
      "upsert:catalog-titles",
      "query:catalog-titles",
      "delete:catalog-titles",
    ]);
  });

  it("supports local InMemoryVectorStoreProvider cosine ranking as offline Upstash fallback", async () => {
    const store = new InMemoryVectorStoreProvider();
    await store.upsert([
      {
        id: "a",
        vector: [1, 0],
        metadata: { targetType: "TITLE", titleId: "a", type: "MOVIE", releaseYear: 2014, genres: [] },
      },
      {
        id: "b",
        vector: [0, 1],
        metadata: { targetType: "TITLE", titleId: "b", type: "MOVIE", releaseYear: 2021, genres: [] },
      },
    ]);

    const hits = await store.query({ vector: [0.9, 0.1], topK: 2 });
    expect(hits[0]?.id).toBe("a");
    expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score);
  });

  it("parses structured OpenAI responses with Zod + token/cost metering and falls back cleanly on outage", async () => {
    const okFetch: FetchLike = async (url) => {
      if (String(url).includes("/embeddings")) {
        return jsonRes({ data: [{ embedding: [0.1, 0.2, 0.3] }], usage: { total_tokens: 18 } });
      }
      return jsonRes({
        choices: [
          {
            message: {
              content: JSON.stringify({
                assistantMessage: "Top grounded sci-fi match.",
                uncertaintyLevel: "LOW",
                clarifyingQuestions: [],
                rankedCandidates: [
                  {
                    titleId: "title-1",
                    score: 0.92,
                    explanation: "Matches emotional space travel mood.",
                    tradeoffs: null,
                  },
                ],
              }),
            },
          },
        ],
        usage: { prompt_tokens: 200, completion_tokens: 90 },
      });
    };

    const provider = new OpenAIProvider({
      apiKey: "test-openai-key",
      fetchFn: okFetch,
      resilience: { maxRetries: 0, sleep: async () => undefined },
    });

    const emb = await provider.generateEmbedding("Interstellar sci-fi");
    expect(emb.vector).toEqual([0.1, 0.2, 0.3]);
    expect(emb.tokensUsed).toBe(18);

    const ranked = await provider.rankAndExplain({
      intent: "DISCOVERY",
      sanitizedUserPrompt: "space epic",
      spoilerSafe: true,
      userTasteSummary: "Likes sci-fi",
      privateDiarySummary: null,
      candidates: [
        {
          titleId: "title-1",
          canonicalTitle: "Interstellar",
          releaseYear: 2014,
          type: "MOVIE",
          genres: ["Sci-Fi"],
          synopsis: "Space exploration",
          matchesUserSubscription: true,
          vectorScore: 0.9,
        },
      ],
    });
    expect(ranked.rankedCandidates[0]?.titleId).toBe("title-1");
    expect(ranked.promptTokens).toBe(200);
    expect(ranked.estimatedCostMicros).toBeGreaterThan(0);

    // Outage fallback test
    const outageProvider = new OpenAIProvider({
      apiKey: "test-openai-key",
      fetchFn: async () => jsonRes({ error: "Overloaded" }, 503),
      resilience: { maxRetries: 0, sleep: async () => undefined },
    });
    const fallbackRes = await outageProvider.rankAndExplain({
      intent: "DISCOVERY",
      sanitizedUserPrompt: "space epic",
      spoilerSafe: true,
      userTasteSummary: "Likes sci-fi",
      privateDiarySummary: null,
      candidates: [
        {
          titleId: "title-1",
          canonicalTitle: "Interstellar",
          releaseYear: 2014,
          type: "MOVIE",
          genres: ["Sci-Fi"],
          synopsis: "Space exploration",
          matchesUserSubscription: true,
          vectorScore: 0.9,
        },
      ],
    });
    expect(fallbackRes.rankedCandidates[0]?.titleId).toBe("title-1");
    expect(fallbackRes.estimatedCostMicros).toBe(0);
  });
});
