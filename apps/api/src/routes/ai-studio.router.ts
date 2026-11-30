import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { SearchCatalogUseCase } from "@cinebridge/application";
import type { ApiEnv } from "@cinebridge/config";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

const STUDY_CACHE_TTL_MS = 30 * 60 * 1000;
const studyCache = new Map<string, { expiresAt: number; data: unknown }>();

function readStudyCache<T>(key: string): T | null {
  const hit = studyCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    studyCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function writeStudyCache(key: string, data: unknown) {
  if (studyCache.size > 200) {
    const firstKey = studyCache.keys().next().value;
    if (firstKey) studyCache.delete(firstKey);
  }
  studyCache.set(key, { expiresAt: Date.now() + STUDY_CACHE_TTL_MS, data });
}

async function callStructuredLlm<T>(
  env: ApiEnv | undefined,
  opts: {
    systemPrompt: string;
    userPrompt: string;
    schema: z.ZodType<T>;
    temperature?: number;
    maxTokens?: number;
  },
): Promise<{ ok: true; data: T; model: string } | { ok: false; reason: string }> {
  const apiKey = env?.OPENAI_API_KEY?.trim();
  const baseUrl = (env?.OPENAI_API_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const model = env?.OPENAI_MODEL ?? "gpt-4o-mini";

  if (!apiKey) {
    return { ok: false, reason: "NO_API_KEY" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0.5,
        max_tokens: opts.maxTokens ?? 900,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: opts.systemPrompt },
          { role: "user", content: opts.userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, reason: `HTTP_${res.status}` };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content?.trim();
    if (!rawContent) {
      return { ok: false, reason: "EMPTY_CONTENT" };
    }

    const cleaned = rawContent
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsedJson = JSON.parse(cleaned) as unknown;
    const validated = opts.schema.safeParse(parsedJson);
    if (!validated.success) {
      return { ok: false, reason: "SCHEMA_MISMATCH" };
    }

    return { ok: true, data: validated.data, model };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "FETCH_FAILED" };
  } finally {
    clearTimeout(timeout);
  }
}

// ========================================================
// Schemas
// ========================================================

const TitleStudyRequestSchema = z.object({
  mode: z.enum(["before_watch", "ending_explained", "made_for_you", "ask"]),
  question: z.string().trim().min(2).max(500).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(800),
      }),
    )
    .max(8)
    .default([]),
});

const BeforeWatchOutputSchema = z.object({
  headline: z.string().min(1),
  summary: z.string().min(1),
  thingsToNotice: z.array(z.string()).min(1).max(5),
  themes: z.array(z.string()).min(1).max(6),
  vibeTags: z.array(z.string()).min(1).max(5),
  bestWayToWatch: z.string().min(1),
});

const EndingExplainedOutputSchema = z.object({
  headline: z.string().min(1),
  summary: z.string().min(1),
  finalSceneBreakdown: z.string().min(1),
  keySymbols: z
    .array(
      z.object({
        symbol: z.string().min(1),
        meaning: z.string().min(1),
      }),
    )
    .max(5)
    .default([]),
  fanTheories: z.array(z.string()).max(4).default([]),
  lingeringQuestion: z.string().min(1),
});

const MadeForYouOutputSchema = z.object({
  headline: z.string().min(1),
  matchPercent: z.number().min(10).max(99),
  verdict: z.string().min(1),
  whyYouWillLoveIt: z.array(z.string()).max(4).default([]),
  potentialCaveats: z.array(z.string()).max(3).default([]),
  closestFromYourHistory: z.array(z.string()).max(4).default([]),
});

const AskSceneOutputSchema = z.object({
  answer: z.string().min(1),
  containsSpoilers: z.boolean().default(false),
  suggestedFollowUps: z.array(z.string()).max(3).default([]),
});

const DetectiveRequestSchema = z.object({
  clues: z.string().trim().min(4).max(1200),
  decade: z.string().trim().max(24).optional(),
  mediaType: z.enum(["ANY", "MOVIE", "SERIES"]).default("ANY"),
  previousSuspects: z.array(z.string().max(120)).max(12).default([]),
  followUpAnswer: z.string().trim().max(400).optional(),
});

const DetectiveLlmOutputSchema = z.object({
  detectiveNote: z.string().min(1),
  clarifyingQuestion: z.string().min(1),
  suspects: z
    .array(
      z.object({
        title: z.string().min(1),
        releaseYear: z.number().int().min(1900).max(2030).nullable().optional(),
        mediaType: z.enum(["MOVIE", "SERIES"]).default("MOVIE"),
        confidence: z.number().min(10).max(99),
        matchedClues: z.array(z.string()).max(4).default([]),
        reasoning: z.string().min(1),
      }),
    )
    .min(1)
    .max(4),
});

export interface AIStudioRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
  searchCatalogUseCase?: SearchCatalogUseCase;
  env?: ApiEnv;
}

export function createAIStudioRouter(deps: AIStudioRouterDeps): Router {
  const router = Router();

  // ========================================================
  // 1. AI "Ending Explained" & Personalized Film Studies Companion
  // ========================================================

  router.post("/v1/ai/titles/:titleId/study", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "AI_STUDY_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const titleId = z.string().uuid().parse(req.params.titleId);
      const body = TitleStudyRequestSchema.parse(req.body);
      const viewerId = req.principal?.userId ?? null;

      const title = await deps.prisma.title.findUnique({
        where: { id: titleId },
        include: {
          genres: { include: { genre: { select: { name: true } } } },
          credits: {
            include: { person: { select: { canonicalName: true } } },
            orderBy: { billingOrder: "asc" },
            take: 10,
          },
        },
      });

      if (!title) {
        res.status(404).json({ code: "TITLE_NOT_FOUND", message: "Title not found." });
        return;
      }

      const genres = title.genres.map((g) => g.genre.name);
      const directors = Array.from(
        new Set(
          title.credits
            .filter(
              (c) =>
                c.department.toLowerCase() === "directing" ||
                c.roleName.toLowerCase() === "director",
            )
            .map((c) => c.person.canonicalName),
        ),
      );
      const topCast = title.credits
        .filter((c) => c.department.toLowerCase() === "acting")
        .slice(0, 5)
        .map((c) =>
          c.characterName ? `${c.person.canonicalName} (${c.characterName})` : c.person.canonicalName,
        );

      const titleContext = [
        `Title: ${title.canonicalTitle} (${title.releaseYear ?? "Unknown year"}, ${title.type})`,
        `Genres: ${genres.join(", ") || "Cinema"}`,
        `Runtime: ${title.runtimeMinutes ? `${title.runtimeMinutes} min` : "Feature"}`,
        directors.length > 0 ? `Director: ${directors.join(", ")}` : "",
        topCast.length > 0 ? `Cast: ${topCast.join(", ")}` : "",
        title.overview ? `Overview: ${title.overview}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      // Check cache for non-personalized modes
      if (body.mode === "before_watch" || body.mode === "ending_explained") {
        const cacheKey = `${titleId}:${body.mode}`;
        const cached = readStudyCache<Record<string, unknown>>(cacheKey);
        if (cached) {
          res.status(200).json({ ...cached, cached: true });
          return;
        }
      }

      // MODE 1: BEFORE YOU WATCH (Strictly Spoiler-Free)
      if (body.mode === "before_watch") {
        const llm = await callStructuredLlm(deps.env, {
          systemPrompt:
            "You are CineBridge's acclaimed Film Studies Curator. Write a crisp, spoiler-free pre-watch guide. NEVER spoil plot twists or endings. Return strict JSON matching: { headline, summary, thingsToNotice: string[3-4], themes: string[3-5], vibeTags: string[3-4], bestWayToWatch }.",
          userPrompt: `Create a spoiler-free "Before You Watch" companion for:\n${titleContext}`,
          schema: BeforeWatchOutputSchema,
          temperature: 0.55,
        });

        const payload = llm.ok
          ? { mode: "before_watch", aiPowered: true, model: llm.model, ...llm.data }
          : {
              mode: "before_watch",
              aiPowered: false,
              model: "fallback",
              headline: `Pre-Watch Film Guide: ${title.canonicalTitle}`,
              summary:
                title.overview ??
                `${title.canonicalTitle} blends ${genres.join(" and ") || "cinema"} into an atmospheric watch worth savoring uninterrupted.`,
              thingsToNotice: [
                directors[0]
                  ? `Pay close attention to ${directors[0]}'s framing and pacing from the opening sequence.`
                  : "Watch how the opening five minutes quietly establish the visual motifs.",
                "Notice the sound design and score cues during quiet character moments.",
                "Track how the central character's goal shifts by the midpoint.",
              ],
              themes: genres.length > 0 ? genres.slice(0, 4) : ["Identity", "Choice", "Craft"],
              vibeTags: ["Spoiler-Free", ...genres.slice(0, 3)],
              bestWayToWatch:
                (title.runtimeMinutes ?? 110) >= 135
                  ? "Lights dimmed, phone away, big screen or good headphones — settle in for a full theatrical immersion."
                  : "Great for a focused weeknight watch with zero distractions.",
            };

        writeStudyCache(`${titleId}:before_watch`, payload);
        res.status(200).json(payload);
        return;
      }

      // MODE 2: ENDING EXPLAINED (Behind Spoiler Shield!)
      if (body.mode === "ending_explained") {
        const llm = await callStructuredLlm(deps.env, {
          systemPrompt:
            "You are CineBridge's Lead Film Essayist. Write a clear, insightful 'Ending Explained' breakdown covering the climax, final scene meaning, recurring symbolism, and major audience interpretations. If the film is unreleased or very obscure and you do not know its exact ending, honestly note that and analyze its known premise/thematic trajectory instead of fabricating fake spoilers. Return strict JSON: { headline, summary, finalSceneBreakdown, keySymbols: [{symbol, meaning}], fanTheories: string[], lingeringQuestion }.",
          userPrompt: `Write an in-depth "Ending Explained" & thematic breakdown for:\n${titleContext}`,
          schema: EndingExplainedOutputSchema,
          temperature: 0.5,
          maxTokens: 1100,
        });

        const payload = llm.ok
          ? { mode: "ending_explained", aiPowered: true, model: llm.model, ...llm.data }
          : {
              mode: "ending_explained",
              aiPowered: false,
              model: "fallback",
              headline: `Thematic Breakdown: ${title.canonicalTitle}`,
              summary: `An interpretive look at how ${title.canonicalTitle} resolves its central conflict and ${genres.join(" / ") || "narrative"} tension.`,
              finalSceneBreakdown:
                title.overview ??
                `The closing act ties together the character arcs established early on, leaving the audience to reflect on the emotional cost of the climax.`,
              keySymbols: [
                {
                  symbol: "Visual Framing & Lighting",
                  meaning: "Mirrors the protagonist's internal shift from uncertainty to clarity.",
                },
                {
                  symbol: "Recurring Motifs",
                  meaning: "Callbacks to the opening act underscore how much the world has changed.",
                },
              ],
              fanTheories: [
                "Many viewers read the ending as intentionally open-ended to invite personal interpretation.",
              ],
              lingeringQuestion: `Did ${title.canonicalTitle}'s final choice feel earned to you, or would you have ended it differently?`,
            };

        writeStudyCache(`${titleId}:ending_explained`, payload);
        res.status(200).json(payload);
        return;
      }

      // MODE 3: MADE FOR YOU? (Personalized Fit Analysis)
      if (body.mode === "made_for_you") {
        let userFavs: Array<{ title: string; rating: number; genres: string[] }> = [];
        let topUserGenres: string[] = [];
        let viewerExistingRating: number | null = null;

        if (viewerId) {
          const [ratings, watches] = await Promise.all([
            deps.prisma.rating.findMany({
              where: { userId: viewerId },
              orderBy: [{ score: "desc" }, { updatedAt: "desc" }],
              take: 18,
              include: {
                title: {
                  select: {
                    id: true,
                    canonicalTitle: true,
                    genres: { include: { genre: { select: { name: true } } } },
                  },
                },
              },
            }),
            deps.prisma.watchEntry.findMany({
              where: { userId: viewerId, status: { in: ["WATCHED", "REWATCH"] } },
              take: 25,
              include: {
                title: {
                  select: {
                    canonicalTitle: true,
                    genres: { include: { genre: { select: { name: true } } } },
                  },
                },
              },
            }),
          ]);

          const existing = ratings.find((r) => r.titleId === titleId);
          viewerExistingRating = existing?.score ?? null;

          userFavs = ratings.slice(0, 8).map((r) => ({
            title: r.title.canonicalTitle,
            rating: r.score,
            genres: r.title.genres.map((g) => g.genre.name),
          }));

          const genreCounts = new Map<string, number>();
          for (const w of watches) {
            for (const g of w.title.genres) {
              genreCounts.set(g.genre.name, (genreCounts.get(g.genre.name) ?? 0) + 1);
            }
          }
          topUserGenres = Array.from(genreCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([name]) => name);
        }

        const genreOverlap = genres.filter((g) => topUserGenres.includes(g));
        const heuristicMatch = viewerId
          ? Math.min(96, Math.max(58, 66 + genreOverlap.length * 10 + (userFavs.length > 0 ? 5 : 0)))
          : 82;

        const userTasteSummary = viewerId
          ? [
              `Viewer's Top Genres: ${topUserGenres.join(", ") || "Still building profile"}`,
              `Viewer's Highest Rated Titles: ${userFavs.map((f) => `${f.title} (${f.rating}★)`).join(", ") || "None yet"}`,
              viewerExistingRating ? `Viewer already rated THIS title: ${viewerExistingRating}★` : "Viewer has not rated this title yet.",
            ].join("\n")
          : "Guest visitor (not signed in yet — give general cinephile fit guidance).";

        const llm = await callStructuredLlm(deps.env, {
          systemPrompt:
            "You are CineBridge's Personal Taste Analyst. Compare the target film against the viewer's real watch history and ratings (spoiler-free!). Return strict JSON: { headline, matchPercent (10-99), verdict, whyYouWillLoveIt: string[2-3], potentialCaveats: string[1-2], closestFromYourHistory: string[0-3] }.",
          userPrompt: `Target Title:\n${titleContext}\n\nViewer Taste Profile:\n${userTasteSummary}`,
          schema: MadeForYouOutputSchema,
          temperature: 0.5,
        });

        const payload = llm.ok
          ? {
              mode: "made_for_you",
              personalized: Boolean(viewerId),
              aiPowered: true,
              model: llm.model,
              ...llm.data,
            }
          : {
              mode: "made_for_you",
              personalized: Boolean(viewerId),
              aiPowered: false,
              model: "fallback",
              headline: viewerId
                ? genreOverlap.length > 0
                  ? `Strong ${genreOverlap[0]} Match for Your Taste`
                  : `Fresh Territory Outside Your Usual Rotation`
                : `Cinephile Fit Snapshot`,
              matchPercent: heuristicMatch,
              verdict: viewerId
                ? genreOverlap.length > 0
                  ? `${title.canonicalTitle} hits your favorite genres (${genreOverlap.join(", ")}) and fits right alongside your highest-rated logs.`
                  : `${title.canonicalTitle} offers a crisp change of pace from your usual ${topUserGenres[0] ?? "go-to"} picks.`
                : "Sign in and log a few films so CineBridge AI can compare this directly against your personal 5★ favorites!",
              whyYouWillLoveIt: [
                genreOverlap.length > 0
                  ? `Directly overlaps with your top genres: ${genreOverlap.join(", ")}.`
                  : `Brings strong ${genres.join(" & ") || "cinematic"} craft to broaden your watchlist.`,
                directors[0]
                  ? `Distinctive filmmaking voice from ${directors[0]}.`
                  : "Standout ensemble performances and memorable visual direction.",
              ],
              potentialCaveats: [
                (title.runtimeMinutes ?? 110) >= 145
                  ? `Runs ${title.runtimeMinutes} minutes — best saved for an unhurried evening.`
                  : "Pacing rewards watching with full attention rather than in the background.",
              ],
              closestFromYourHistory: userFavs.slice(0, 3).map((f) => f.title),
            };

        res.status(200).json(payload);
        return;
      }

      // MODE 4: ASK A FOLLOW-UP QUESTION ABOUT ANY SCENE OR CHARACTER
      const question = body.question?.trim();
      if (!question) {
        res.status(400).json({ code: "QUESTION_REQUIRED", message: "Please enter a question." });
        return;
      }

      const historyText = body.history
        .map((m) => `${m.role === "user" ? "User" : "Critic"}: ${m.content}`)
        .join("\n");

      const llm = await callStructuredLlm(deps.env, {
        systemPrompt:
          "You are CineBridge's Film Studies Companion answering a viewer's question about a specific movie or series. Be insightful, concise (2-4 crisp sentences), accurate, and never invent fake plot details if uncertain. Return strict JSON: { answer, containsSpoilers: boolean, suggestedFollowUps: string[2-3] }.",
        userPrompt: `Title Context:\n${titleContext}\n\n${historyText ? `Prior Q&A:\n${historyText}\n\n` : ""}Viewer Question: ${question}`,
        schema: AskSceneOutputSchema,
        temperature: 0.55,
      });

      const payload = llm.ok
        ? { mode: "ask", aiPowered: true, model: llm.model, ...llm.data }
        : {
            mode: "ask",
            aiPowered: false,
            model: "fallback",
            answer: `${title.canonicalTitle} (${title.releaseYear ?? ""}) explores ${genres.join(", ") || "character-driven storytelling"}. ${title.overview ?? "Try asking again in a moment for an expanded AI film-studies response."}`,
            containsSpoilers: false,
            suggestedFollowUps: [
              "What visual motifs should I look for on a rewatch?",
              "How does the ending echo the opening scene?",
            ],
          };

      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // 2. AI "What Was That Movie?" Scene Detective
  // ========================================================

  router.post("/v1/ai/detective/investigate", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "DETECTIVE_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = DetectiveRequestSchema.parse(req.body);
      const viewerId = req.principal?.userId ?? null;

      const userCaseBrief = [
        `Memory / Scene Clues: ${body.clues}`,
        body.decade ? `Rough Era / Decade: ${body.decade}` : "",
        body.mediaType !== "ANY" ? `Format: ${body.mediaType}` : "",
        body.previousSuspects.length > 0
          ? `ALREADY RULED OUT (DO NOT suggest these again): ${body.previousSuspects.join(", ")}`
          : "",
        body.followUpAnswer ? `New Clarifying Clue from User: ${body.followUpAnswer}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const llm = await callStructuredLlm(deps.env, {
        systemPrompt:
          "You are CineBridge's elite Cinema Scene Detective. A user remembers a vague scene, ending, quote, or vibe from a movie or TV series and wants you to identify it. Return the Top 3 most likely REAL movies/series ranked by confidence (10-99), excluding any already-ruled-out titles, PLUS 1 sharp clarifying question to narrow it down if none match. Return strict JSON: { detectiveNote, clarifyingQuestion, suspects: [{ title, releaseYear, mediaType: 'MOVIE'|'SERIES', confidence, matchedClues: string[2-3], reasoning }] }.",
        userPrompt: userCaseBrief,
        schema: DetectiveLlmOutputSchema,
        temperature: 0.35,
        maxTokens: 950,
      });

      interface HydratedSuspect {
        titleId: string | null;
        title: string;
        releaseYear: number | null;
        mediaType: "MOVIE" | "SERIES";
        confidence: number;
        matchedClues: string[];
        reasoning: string;
        posterUrl: string | null;
        runtimeMinutes: number | null;
        genres: string[];
        director: string | null;
        viewerStatus: string | null;
      }

      const rawSuspects = llm.ok ? llm.data.suspects : [];
      const hydratedSuspects: HydratedSuspect[] = [];

      // Cross-reference every deduced suspect against CineBridge catalog + live TMDB!
      if (rawSuspects.length > 0 && deps.searchCatalogUseCase) {
        const resolvedList = await Promise.all(
          rawSuspects.slice(0, 3).map(async (sus) => {
            try {
              const searchRes = await deps.searchCatalogUseCase!.execute({
                q: sus.title,
                includeExternal: true,
                limit: 3,
              });
              const exact =
                searchRes.items.find(
                  (it) =>
                    it.canonicalTitle.toLowerCase() === sus.title.toLowerCase() &&
                    (!sus.releaseYear ||
                      !it.releaseYear ||
                      Math.abs(it.releaseYear - sus.releaseYear) <= 1),
                ) ?? searchRes.items[0];
              return { sus, matched: exact ?? null };
            } catch {
              return { sus, matched: null };
            }
          }),
        );

        const matchedIds = resolvedList
          .map((r) => r.matched?.id)
          .filter((id): id is string => Boolean(id));

        const [dbTitles, userEntries] = await Promise.all([
          matchedIds.length > 0
            ? deps.prisma.title.findMany({
                where: { id: { in: matchedIds } },
                include: {
                  genres: { include: { genre: { select: { name: true } } } },
                  mediaAssets: {
                    where: { kind: "POSTER" },
                    select: { sourceUrl: true },
                    take: 1,
                  },
                  credits: {
                    where: {
                      OR: [
                        { department: { equals: "Directing", mode: "insensitive" } },
                        { roleName: { equals: "Director", mode: "insensitive" } },
                      ],
                    },
                    select: { person: { select: { canonicalName: true } } },
                    take: 1,
                  },
                },
              })
            : [],
          viewerId && matchedIds.length > 0
            ? deps.prisma.watchEntry.findMany({
                where: { userId: viewerId, titleId: { in: matchedIds } },
                select: { titleId: true, status: true },
              })
            : [],
        ]);

        const dbById = new Map(dbTitles.map((t) => [t.id, t]));
        const statusById = new Map(userEntries.map((e) => [e.titleId, e.status]));

        for (const { sus, matched } of resolvedList) {
          const db = matched ? dbById.get(matched.id) : null;
          hydratedSuspects.push({
            titleId: db?.id ?? matched?.id ?? null,
            title: db?.canonicalTitle ?? matched?.canonicalTitle ?? sus.title,
            releaseYear: db?.releaseYear ?? matched?.releaseYear ?? sus.releaseYear ?? null,
            mediaType: (db?.type ?? sus.mediaType) as "MOVIE" | "SERIES",
            confidence: Math.round(sus.confidence),
            matchedClues: sus.matchedClues ?? [],
            reasoning: sus.reasoning,
            posterUrl: db?.mediaAssets[0]?.sourceUrl ?? matched?.posterUrl ?? null,
            runtimeMinutes: db?.runtimeMinutes ?? matched?.runtimeMinutes ?? null,
            genres: db ? db.genres.map((g) => g.genre.name).slice(0, 3) : [],
            director: db?.credits[0]?.person.canonicalName ?? null,
            viewerStatus: matched ? (statusById.get(matched.id) ?? null) : null,
          });
        }
      } else {
        // Fallback keyword search across local catalog if LLM unavailable
        const keywords = body.clues
          .split(/[^a-zA-Z0-9]+/)
          .filter((w) => w.length >= 4)
          .slice(0, 5);
        const fallbackMatches = await deps.prisma.title.findMany({
          where: {
            isTombstoned: false,
            ...(body.mediaType !== "ANY" ? { type: body.mediaType } : {}),
            OR: keywords.map((kw) => ({
              overview: { contains: kw, mode: "insensitive" as const },
            })),
          },
          include: {
            genres: { include: { genre: { select: { name: true } } } },
            mediaAssets: { where: { kind: "POSTER" }, select: { sourceUrl: true }, take: 1 },
          },
          orderBy: { popularityScore: "desc" },
          take: 3,
        });

        for (let i = 0; i < fallbackMatches.length; i++) {
          const t = fallbackMatches[i]!;
          hydratedSuspects.push({
            titleId: t.id,
            title: t.canonicalTitle,
            releaseYear: t.releaseYear,
            mediaType: t.type,
            confidence: Math.max(45, 78 - i * 12),
            matchedClues: keywords.slice(0, 2).map((k) => `Keyword match: "${k}"`),
            reasoning: t.overview?.slice(0, 160) ?? "Matched plot keywords in catalog.",
            posterUrl: t.mediaAssets[0]?.sourceUrl ?? null,
            runtimeMinutes: t.runtimeMinutes,
            genres: t.genres.map((g) => g.genre.name).slice(0, 3),
            director: null,
            viewerStatus: null,
          });
        }
      }

      res.status(200).json({
        aiPowered: llm.ok,
        model: llm.ok ? llm.model : "fallback-search",
        detectiveNote: llm.ok
          ? llm.data.detectiveNote
          : "Searched CineBridge's plot archive for matching clues.",
        clarifyingQuestion: llm.ok
          ? llm.data.clarifyingQuestion
          : "Do you remember the lead actor's appearance, setting, or whether it had a twist ending?",
        suspects: hydratedSuspects,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
