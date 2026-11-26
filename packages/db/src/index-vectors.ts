/**
 * Bulk Upstash Vector Catalog Indexer
 *
 * Generates OpenAI embeddings (`text-embedding-3-small`) for every canonical title
 * in Postgres and upserts them into Upstash Vector (`UPSTASH_VECTOR_NAMESPACE`)
 * in fast batches, skipping titles whose content hash is unchanged.
 *
 * Usage:
 *   UPSTASH_VECTOR_REST_URL=... UPSTASH_VECTOR_REST_TOKEN=... OPENAI_API_KEY=... \
 *     pnpm --filter @cinebridge/db tsx src/index-vectors.ts
 */
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY?.trim();
const UPSTASH_URL = process.env.UPSTASH_VECTOR_REST_URL?.replace(/\/$/, "").trim();
const UPSTASH_TOKEN = process.env.UPSTASH_VECTOR_REST_TOKEN?.trim();
const NAMESPACE = process.env.UPSTASH_VECTOR_NAMESPACE?.trim() || "catalog-titles";
const DIMENSIONS = Number(process.env.UPSTASH_VECTOR_DIMENSIONS || "1536");
const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small";

async function main() {
  if (!OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is required");
  if (!UPSTASH_URL || !UPSTASH_TOKEN) {
    throw new Error("UPSTASH_VECTOR_REST_URL and UPSTASH_VECTOR_REST_TOKEN are required");
  }

  const prisma = new PrismaClient();
  try {
    const titles = await prisma.title.findMany({
      where: { isTombstoned: false },
      include: {
        genres: { include: { genre: true } },
        credits: { include: { person: true }, take: 8, orderBy: { billingOrder: "asc" } },
      },
      orderBy: { popularityScore: "desc" },
    });

    console.log(`Found ${titles.length} canonical titles to index into Upstash Vector (${NAMESPACE}, ${DIMENSIONS}d)...`);

    const existingRecords = await prisma.embeddingRecord.findMany({
      where: { targetType: "TITLE", namespace: NAMESPACE },
    });
    const hashByTitleId = new Map(existingRecords.map((r) => [r.targetId, r.contentHash]));

    const pending: Array<{
      id: string;
      doc: string;
      contentHash: string;
      metadata: Record<string, unknown>;
    }> = [];

    for (const t of titles) {
      const genres = t.genres.map((g) => g.genre.name);
      const cast = t.credits
        .map((c) => `${c.person.canonicalName} (${c.roleName})`)
        .slice(0, 6)
        .join(", ");
      const doc = [
        `${t.canonicalTitle}${t.releaseYear ? ` (${t.releaseYear})` : ""} [${t.type}]`,
        genres.length > 0 ? `Genres: ${genres.join(", ")}` : "",
        t.originCountries.length > 0 ? `Countries: ${t.originCountries.join(", ")}` : "",
        t.runtimeMinutes ? `Runtime: ${t.runtimeMinutes}m` : "",
        cast ? `Cast & Crew: ${cast}` : "",
        t.overview ? `Overview: ${t.overview.slice(0, 600)}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const contentHash = createHash("sha256").update(`${EMBEDDING_MODEL}:${DIMENSIONS}:${doc}`).digest("hex");
      if (hashByTitleId.get(t.id) === contentHash) continue;

      pending.push({
        id: t.id,
        doc,
        contentHash,
        metadata: {
          targetType: "TITLE",
          titleId: t.id,
          type: t.type,
          releaseYear: t.releaseYear,
          genres,
        },
      });
    }

    console.log(`${pending.length} titles need indexing (${titles.length - pending.length} already up-to-date).`);

    const BATCH_SIZE = 40;
    let indexed = 0;

    for (let i = 0; i < pending.length; i += BATCH_SIZE) {
      const batch = pending.slice(i, i + BATCH_SIZE);

      // 1. Batch embed via OpenAI
      const embRes = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: EMBEDDING_MODEL,
          input: batch.map((b) => b.doc.slice(0, 4000)),
          dimensions: DIMENSIONS,
        }),
      });
      if (!embRes.ok) {
        throw new Error(`OpenAI Embeddings HTTP ${embRes.status}: ${await embRes.text()}`);
      }
      const embJson = (await embRes.json()) as {
        data: Array<{ index: number; embedding: number[] }>;
      };

      const upsertPayload = batch.map((item, idx) => ({
        id: item.id,
        vector: embJson.data.find((d) => d.index === idx)!.embedding,
        metadata: item.metadata,
      }));

      // 2. Upsert batch into Upstash Vector REST API
      const upstashRes = await fetch(`${UPSTASH_URL}/upsert/${encodeURIComponent(NAMESPACE)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
        },
        body: JSON.stringify(upsertPayload),
      });
      if (!upstashRes.ok) {
        throw new Error(`Upstash Vector HTTP ${upstashRes.status}: ${await upstashRes.text()}`);
      }

      // 3. Record hashes in Postgres
      await Promise.all(
        batch.map((item) =>
          prisma.embeddingRecord.upsert({
            where: {
              targetType_targetId_namespace: {
                targetType: "TITLE",
                targetId: item.id,
                namespace: NAMESPACE,
              },
            },
            create: {
              targetType: "TITLE",
              targetId: item.id,
              provider: "upstash-vector",
              namespace: NAMESPACE,
              modelName: EMBEDDING_MODEL,
              dimensions: DIMENSIONS,
              contentHash: item.contentHash,
            },
            update: {
              provider: "upstash-vector",
              modelName: EMBEDDING_MODEL,
              dimensions: DIMENSIONS,
              contentHash: item.contentHash,
            },
          }),
        ),
      );

      indexed += batch.length;
      console.log(`Indexed ${indexed} / ${pending.length} titles...`);
    }

    console.log(`Done! Indexed ${indexed} titles into Upstash Vector (${NAMESPACE}).`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
