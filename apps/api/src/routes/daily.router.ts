import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

const MAX_ATTEMPTS = 5;
const EPOCH_UTC_MS = Date.UTC(2026, 10, 30); // 2026-11-30 = Daily #1
const BLUR_BY_ATTEMPT = [26, 18, 11, 6, 2, 0] as const;

interface GuessRecord {
  titleId?: string | null;
  label: string;
  correct: boolean;
  skipped?: boolean;
}

interface RichDailyTitle {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  originalLanguage: string | null;
  originCountries: string[];
  overview: string | null;
  genres: Array<{ genre: { name: string } }>;
  mediaAssets: Array<{ sourceUrl: string }>;
  credits: Array<{
    department: string;
    roleName: string;
    characterName: string | null;
    person: { id: string; canonicalName: string };
  }>;
}

function getTodayUtcInfo() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const todayUtcMs = Date.UTC(y, m, d);
  const nextResetMs = Date.UTC(y, m, d + 1);
  const puzzleDate = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const diffDays = Math.floor((todayUtcMs - EPOCH_UTC_MS) / (24 * 60 * 60 * 1000));
  const puzzleNumber = Math.max(1, diffDays + 1);
  return {
    puzzleDate,
    puzzleNumber,
    nextResetAt: new Date(nextResetMs).toISOString(),
  };
}

function hashFnv1a(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseGuesses(raw: unknown): GuessRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      titleId: typeof item.titleId === "string" ? item.titleId : null,
      label: typeof item.label === "string" ? item.label : "Skipped",
      correct: Boolean(item.correct),
      skipped: Boolean(item.skipped),
    }));
}

function redactTitleFromOverview(overview: string | null, canonicalTitle: string): string {
  if (!overview || overview.trim().length === 0) {
    return "A celebrated feature film in the CineBridge catalog.";
  }
  let text = overview.trim();
  // Take first 1-2 concise sentences (up to 190 chars)
  const sentenceMatch = text.match(/^.{40,185}?[.!?](?:\s|$)/);
  if (sentenceMatch) {
    text = sentenceMatch[0].trim();
  } else if (text.length > 185) {
    text = `${text.slice(0, 182).trim()}…`;
  }

  // Redact exact title and significant title words (length >= 4)
  const escapedFull = canonicalTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  text = text.replace(new RegExp(escapedFull, "gi"), "████");
  const words = canonicalTitle
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
    .filter((w) => w.length >= 5);
  for (const word of words) {
    const escapedWord = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`\\b${escapedWord}\\b`, "gi"), "████");
  }
  return text;
}

function buildProgressiveClues(title: RichDailyTitle, unlockedStep: number, revealAll: boolean) {
  const step = revealAll ? 5 : Math.min(5, Math.max(1, unlockedStep));
  const decade = title.releaseYear ? `${Math.floor(title.releaseYear / 10) * 10}s` : "Classic Era";
  const runtime = title.runtimeMinutes ? `${title.runtimeMinutes} min` : "Feature length";
  const lang = (title.originalLanguage ?? "en").toUpperCase();
  const genres = title.genres.map((g) => g.genre.name).slice(0, 3);
  const countries = title.originCountries.slice(0, 2);

  const directors = Array.from(
    new Set(
      title.credits
        .filter(
          (c) =>
            c.department.toLowerCase() === "directing" || c.roleName.toLowerCase() === "director",
        )
        .map((c) => c.person.canonicalName),
    ),
  ).slice(0, 2);

  const cast = Array.from(
    new Map(
      title.credits
        .filter((c) => c.department.toLowerCase() === "acting")
        .map((c) => [
          c.person.id,
          {
            name: c.person.canonicalName,
            character: c.characterName ?? null,
          },
        ]),
    ).values(),
  ).slice(0, 3);

  const plotHint = redactTitleFromOverview(title.overview, title.canonicalTitle);

  return [
    {
      level: 1,
      title: "Era & Runtime",
      unlocked: true,
      items: [decade, runtime, `Language: ${lang}`],
    },
    {
      level: 2,
      title: "Genres & Release Year",
      unlocked: step >= 2,
      items:
        step >= 2
          ? [
              ...(title.releaseYear ? [`Released ${title.releaseYear}`] : []),
              ...(genres.length > 0 ? [genres.join(" · ")] : ["Cinema Feature"]),
              ...(countries.length > 0 ? [`Origin: ${countries.join(", ")}`] : []),
            ]
          : [],
    },
    {
      level: 3,
      title: "Director",
      unlocked: step >= 3,
      items:
        step >= 3
          ? [directors.length > 0 ? `Directed by ${directors.join(" & ")}` : "Acclaimed Filmmaker"]
          : [],
    },
    {
      level: 4,
      title: "Top Cast",
      unlocked: step >= 4,
      items:
        step >= 4
          ? cast.length > 0
            ? cast.map((c) => (c.character ? `${c.name} as ${c.character}` : c.name))
            : ["Ensemble Star Cast"]
          : [],
    },
    {
      level: 5,
      title: "Plot Snippet",
      unlocked: step >= 5,
      items: step >= 5 ? [plotHint] : [],
    },
  ];
}

function buildAnswerPayload(title: RichDailyTitle) {
  const directors = Array.from(
    new Set(
      title.credits
        .filter(
          (c) =>
            c.department.toLowerCase() === "directing" || c.roleName.toLowerCase() === "director",
        )
        .map((c) => c.person.canonicalName),
    ),
  ).slice(0, 2);

  const cast = Array.from(
    new Set(
      title.credits
        .filter((c) => c.department.toLowerCase() === "acting")
        .map((c) => c.person.canonicalName),
    ),
  ).slice(0, 4);

  return {
    id: title.id,
    canonicalTitle: title.canonicalTitle,
    releaseYear: title.releaseYear,
    runtimeMinutes: title.runtimeMinutes,
    posterUrl: title.mediaAssets[0]?.sourceUrl ?? null,
    overview: title.overview,
    genres: title.genres.map((g) => g.genre.name).slice(0, 4),
    directors,
    cast,
  };
}

async function fetchRichTitleById(
  prisma: PrismaClient,
  titleId: string,
): Promise<RichDailyTitle | null> {
  return prisma.title.findUnique({
    where: { id: titleId },
    select: {
      id: true,
      canonicalTitle: true,
      releaseYear: true,
      runtimeMinutes: true,
      originalLanguage: true,
      originCountries: true,
      overview: true,
      genres: { include: { genre: { select: { name: true } } } },
      mediaAssets: {
        where: { kind: "POSTER" },
        select: { sourceUrl: true },
        take: 1,
      },
      credits: {
        orderBy: { billingOrder: "asc" },
        take: 15,
        select: {
          department: true,
          roleName: true,
          characterName: true,
          person: { select: { id: true, canonicalName: true } },
        },
      },
    },
  });
}

async function selectDailyTitle(prisma: PrismaClient, puzzleDate: string): Promise<RichDailyTitle | null> {
  const pool = await prisma.title.findMany({
    where: {
      type: "MOVIE",
      isTombstoned: false,
      releaseYear: { not: null },
      mediaAssets: { some: { kind: "POSTER" } },
      credits: { some: {} },
    },
    select: { id: true },
    orderBy: [{ popularityScore: "desc" }, { id: "asc" }],
    take: 240,
  });

  if (pool.length === 0) return null;
  const idx = hashFnv1a(`cinebridge-daily-v1:${puzzleDate}`) % pool.length;
  const chosen = pool[idx]!;
  return fetchRichTitleById(prisma, chosen.id);
}

function addDaysUtc(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function computePlayerStats(
  prisma: PrismaClient,
  opts: { userId?: string | null; guestToken?: string | null; todayDate: string },
) {
  if (!opts.userId && !opts.guestToken) {
    return {
      currentStreak: 0,
      bestStreak: 0,
      totalPlayed: 0,
      totalSolved: 0,
      winRate: 0,
      guessDistribution: [0, 0, 0, 0, 0],
    };
  }

  const attempts = await prisma.dailyChallengeAttempt.findMany({
    where: opts.userId
      ? { userId: opts.userId, completed: true }
      : { guestToken: opts.guestToken!, completed: true },
    orderBy: { puzzleDate: "asc" },
    select: { puzzleDate: true, solved: true, attemptsUsed: true },
  });

  const totalPlayed = attempts.length;
  const totalSolved = attempts.filter((a) => a.solved).length;
  const winRate = totalPlayed > 0 ? Math.round((totalSolved / totalPlayed) * 100) : 0;
  const guessDistribution = [0, 0, 0, 0, 0];

  const solvedDates = new Set<string>();
  for (const a of attempts) {
    if (a.solved) {
      solvedDates.add(a.puzzleDate);
      if (a.attemptsUsed >= 1 && a.attemptsUsed <= 5) {
        guessDistribution[a.attemptsUsed - 1] = (guessDistribution[a.attemptsUsed - 1] ?? 0) + 1;
      }
    }
  }

  // Compute best streak
  const sortedSolved = Array.from(solvedDates).sort();
  let bestStreak = 0;
  let run = 0;
  let prev: string | null = null;
  for (const ds of sortedSolved) {
    if (prev && addDaysUtc(prev, 1) === ds) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = ds;
  }

  // Compute active current streak (ending today OR yesterday if user hasn't finished today yet)
  let currentStreak = 0;
  const yesterday = addDaysUtc(opts.todayDate, -1);
  let cursor = solvedDates.has(opts.todayDate)
    ? opts.todayDate
    : solvedDates.has(yesterday)
      ? yesterday
      : null;

  while (cursor && solvedDates.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysUtc(cursor, -1);
  }

  return {
    currentStreak,
    bestStreak,
    totalPlayed,
    totalSolved,
    winRate,
    guessDistribution,
  };
}

async function computeCommunityStats(prisma: PrismaClient, puzzleDate: string) {
  const completed = await prisma.dailyChallengeAttempt.findMany({
    where: { puzzleDate, completed: true },
    select: { solved: true, attemptsUsed: true },
  });
  const totalPlayers = completed.length;
  const solvedList = completed.filter((c) => c.solved);
  const solveRate = totalPlayers > 0 ? Math.round((solvedList.length / totalPlayers) * 100) : 0;
  const avgAttempts =
    solvedList.length > 0
      ? Math.round(
          (solvedList.reduce((acc, c) => acc + c.attemptsUsed, 0) / solvedList.length) * 10,
        ) / 10
      : null;

  return { totalPlayers, solveRate, avgAttempts };
}

const GuestQuerySchema = z.object({
  guestToken: z.string().trim().min(6).max(64).optional(),
});

const GuessBodySchema = z.object({
  titleId: z.string().uuid().optional(),
  guessText: z.string().trim().min(1).max(200).optional(),
  skip: z.boolean().optional(),
  guestToken: z.string().trim().min(6).max(64).optional(),
});

const AutocompleteQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
});

const LeaderboardQuerySchema = z.object({
  scope: z.enum(["global", "friends"]).default("global"),
  limit: z.coerce.number().int().min(5).max(50).default(20),
});

const PracticeStartQuerySchema = z.object({
  mode: z.enum(["random", "watched"]).default("random"),
  exclude: z.string().optional(),
});

const PracticeStepSchema = z.object({
  practiceTitleId: z.string().uuid(),
  previousGuesses: z
    .array(
      z.object({
        titleId: z.string().uuid().nullable().optional(),
        label: z.string(),
        correct: z.boolean(),
        skipped: z.boolean().optional(),
      }),
    )
    .max(5)
    .default([]),
  guessTitleId: z.string().uuid().optional(),
  guessText: z.string().trim().min(1).max(200).optional(),
  skip: z.boolean().optional(),
});

export interface DailyRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createDailyRouter(deps: DailyRouterDeps): Router {
  const router = Router();

  router.get("/v1/daily/today", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "DAILY_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const { guestToken } = GuestQuerySchema.parse(req.query);
      const userId = req.principal?.userId ?? null;
      const { puzzleDate, puzzleNumber, nextResetAt } = getTodayUtcInfo();

      const dailyTitle = await selectDailyTitle(deps.prisma, puzzleDate);
      if (!dailyTitle) {
        res.status(404).json({ code: "NO_DAILY_TITLE", message: "Catalog has no eligible movies yet." });
        return;
      }

      // Look up existing attempt (and seamlessly merge guest attempt if user just logged in!)
      let attempt = userId
        ? await deps.prisma.dailyChallengeAttempt.findUnique({
            where: { puzzleDate_userId: { puzzleDate, userId } },
          })
        : null;

      if (!attempt && guestToken) {
        const guestAttempt = await deps.prisma.dailyChallengeAttempt.findUnique({
          where: { puzzleDate_guestToken: { puzzleDate, guestToken } },
        });
        if (guestAttempt) {
          if (userId && !guestAttempt.userId) {
            attempt = await deps.prisma.dailyChallengeAttempt.update({
              where: { id: guestAttempt.id },
              data: { userId },
            });
          } else {
            attempt = guestAttempt;
          }
        }
      }

      const guesses = attempt ? parseGuesses(attempt.guesses) : [];
      const completed = Boolean(attempt?.completed);
      const solved = Boolean(attempt?.solved);
      const attemptsUsed = attempt?.attemptsUsed ?? guesses.length;
      const unlockedStep = completed ? 5 : Math.min(MAX_ATTEMPTS, attemptsUsed + 1);
      const blurLevel = completed
        ? 0
        : (BLUR_BY_ATTEMPT[Math.min(attemptsUsed, BLUR_BY_ATTEMPT.length - 1)] ?? 2);

      const [stats, communityStats] = await Promise.all([
        computePlayerStats(deps.prisma, { userId, guestToken, todayDate: puzzleDate }),
        computeCommunityStats(deps.prisma, puzzleDate),
      ]);

      res.status(200).json({
        puzzleDate,
        puzzleNumber,
        nextResetAt,
        maxAttempts: MAX_ATTEMPTS,
        posterUrl: dailyTitle.mediaAssets[0]?.sourceUrl ?? null,
        blurLevel,
        clues: buildProgressiveClues(dailyTitle, unlockedStep, completed),
        attempt: {
          guesses,
          solved,
          completed,
          attemptsUsed,
          durationSec: attempt?.durationSec ?? null,
        },
        answer: completed ? buildAnswerPayload(dailyTitle) : null,
        stats,
        communityStats,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/daily/guess", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "DAILY_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = GuessBodySchema.parse(req.body);
      const userId = req.principal?.userId ?? null;
      const guestToken = body.guestToken ?? null;

      if (!userId && !guestToken) {
        res.status(400).json({
          code: "IDENTITY_REQUIRED",
          message: "Provide a guestToken or sign in to submit guesses.",
        });
        return;
      }

      if (!body.skip && !body.titleId && !body.guessText) {
        res.status(400).json({
          code: "EMPTY_GUESS",
          message: "Choose a movie or tap Skip to reveal the next clue.",
        });
        return;
      }

      const { puzzleDate, puzzleNumber, nextResetAt } = getTodayUtcInfo();
      const dailyTitle = await selectDailyTitle(deps.prisma, puzzleDate);
      if (!dailyTitle) {
        res.status(404).json({ code: "NO_DAILY_TITLE", message: "No daily movie available." });
        return;
      }

      // Find or create today's attempt
      let attempt = userId
        ? await deps.prisma.dailyChallengeAttempt.findUnique({
            where: { puzzleDate_userId: { puzzleDate, userId } },
          })
        : await deps.prisma.dailyChallengeAttempt.findUnique({
            where: { puzzleDate_guestToken: { puzzleDate, guestToken: guestToken! } },
          });

      if (!attempt && userId && guestToken) {
        const guestAttempt = await deps.prisma.dailyChallengeAttempt.findUnique({
          where: { puzzleDate_guestToken: { puzzleDate, guestToken } },
        });
        if (guestAttempt && !guestAttempt.userId) {
          attempt = await deps.prisma.dailyChallengeAttempt.update({
            where: { id: guestAttempt.id },
            data: { userId },
          });
        }
      }

      if (attempt?.completed) {
        const [stats, communityStats] = await Promise.all([
          computePlayerStats(deps.prisma, { userId, guestToken, todayDate: puzzleDate }),
          computeCommunityStats(deps.prisma, puzzleDate),
        ]);
        res.status(200).json({
          puzzleDate,
          puzzleNumber,
          nextResetAt,
          maxAttempts: MAX_ATTEMPTS,
          posterUrl: dailyTitle.mediaAssets[0]?.sourceUrl ?? null,
          blurLevel: 0,
          clues: buildProgressiveClues(dailyTitle, 5, true),
          attempt: {
            guesses: parseGuesses(attempt.guesses),
            solved: attempt.solved,
            completed: true,
            attemptsUsed: attempt.attemptsUsed,
            durationSec: attempt.durationSec,
          },
          answer: buildAnswerPayload(dailyTitle),
          stats,
          communityStats,
        });
        return;
      }

      // Resolve guessed title label & check correctness
      let label = "Skipped clue";
      let correct = false;
      let resolvedTitleId: string | null = null;

      if (!body.skip) {
        if (body.titleId) {
          resolvedTitleId = body.titleId;
          const guessedTitle = await deps.prisma.title.findUnique({
            where: { id: body.titleId },
            select: { id: true, canonicalTitle: true, releaseYear: true },
          });
          label = guessedTitle
            ? `${guessedTitle.canonicalTitle}${guessedTitle.releaseYear ? ` (${guessedTitle.releaseYear})` : ""}`
            : (body.guessText ?? "Unknown Title");
          correct = body.titleId === dailyTitle.id;
          if (!correct && guessedTitle) {
            correct =
              normalizeTitle(guessedTitle.canonicalTitle) ===
              normalizeTitle(dailyTitle.canonicalTitle);
          }
        } else if (body.guessText) {
          label = body.guessText.trim();
          correct =
            normalizeTitle(body.guessText) === normalizeTitle(dailyTitle.canonicalTitle);
        }
      }

      const prevGuesses = attempt ? parseGuesses(attempt.guesses) : [];
      const nextGuesses: GuessRecord[] = [
        ...prevGuesses,
        {
          titleId: resolvedTitleId,
          label,
          correct,
          skipped: Boolean(body.skip),
        },
      ];
      const nextAttemptsUsed = nextGuesses.length;
      const nextSolved = correct;
      const nextCompleted = nextSolved || nextAttemptsUsed >= MAX_ATTEMPTS;
      const now = new Date();
      const startedAt = attempt?.startedAt ?? now;
      const durationSec = nextCompleted
        ? Math.max(1, Math.round((now.getTime() - startedAt.getTime()) / 1000))
        : null;

      if (attempt) {
        attempt = await deps.prisma.dailyChallengeAttempt.update({
          where: { id: attempt.id },
          data: {
            guesses: nextGuesses as unknown as object,
            attemptsUsed: nextAttemptsUsed,
            solved: nextSolved,
            completed: nextCompleted,
            ...(nextCompleted ? { completedAt: now, durationSec } : {}),
          },
        });
      } else {
        attempt = await deps.prisma.dailyChallengeAttempt.create({
          data: {
            puzzleDate,
            puzzleNumber,
            titleId: dailyTitle.id,
            userId,
            guestToken: userId ? null : guestToken,
            guesses: nextGuesses as unknown as object,
            attemptsUsed: nextAttemptsUsed,
            solved: nextSolved,
            completed: nextCompleted,
            startedAt: now,
            ...(nextCompleted ? { completedAt: now, durationSec: 1 } : {}),
          },
        });
      }

      const unlockedStep = nextCompleted ? 5 : Math.min(MAX_ATTEMPTS, nextAttemptsUsed + 1);
      const blurLevel = nextCompleted
        ? 0
        : (BLUR_BY_ATTEMPT[Math.min(nextAttemptsUsed, BLUR_BY_ATTEMPT.length - 1)] ?? 2);

      const [stats, communityStats] = await Promise.all([
        computePlayerStats(deps.prisma, { userId, guestToken, todayDate: puzzleDate }),
        computeCommunityStats(deps.prisma, puzzleDate),
      ]);

      res.status(200).json({
        puzzleDate,
        puzzleNumber,
        nextResetAt,
        maxAttempts: MAX_ATTEMPTS,
        posterUrl: dailyTitle.mediaAssets[0]?.sourceUrl ?? null,
        blurLevel,
        clues: buildProgressiveClues(dailyTitle, unlockedStep, nextCompleted),
        attempt: {
          guesses: nextGuesses,
          solved: nextSolved,
          completed: nextCompleted,
          attemptsUsed: nextAttemptsUsed,
          durationSec: attempt.durationSec,
        },
        answer: nextCompleted ? buildAnswerPayload(dailyTitle) : null,
        stats,
        communityStats,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/daily/autocomplete", async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(200).json({ items: [] });
        return;
      }
      const { q } = AutocompleteQuerySchema.parse(req.query);
      const items = await deps.prisma.title.findMany({
        where: {
          type: "MOVIE",
          isTombstoned: false,
          canonicalTitle: { contains: q, mode: "insensitive" },
        },
        select: {
          id: true,
          canonicalTitle: true,
          releaseYear: true,
        },
        orderBy: [{ popularityScore: "desc" }],
        take: 8,
      });

      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/daily/leaderboard", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "DAILY_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const query = LeaderboardQuerySchema.parse(req.query);
      const viewerId = req.principal?.userId ?? null;
      const { puzzleDate, puzzleNumber } = getTodayUtcInfo();

      let allowedUserIds: string[] | null = null;
      if (query.scope === "friends") {
        if (!viewerId) {
          res.status(200).json({
            puzzleDate,
            puzzleNumber,
            scope: "friends",
            entries: [],
          });
          return;
        }
        const follows = await deps.prisma.follow.findMany({
          where: { followerId: viewerId },
          select: { followingId: true },
        });
        allowedUserIds = [viewerId, ...follows.map((f) => f.followingId)];
      }

      const attempts = await deps.prisma.dailyChallengeAttempt.findMany({
        where: {
          puzzleDate,
          completed: true,
          userId: allowedUserIds ? { in: allowedUserIds } : { not: null },
        },
        orderBy: [{ solved: "desc" }, { attemptsUsed: "asc" }, { durationSec: "asc" }],
        take: query.limit,
      });

      const userIds = attempts
        .map((a) => a.userId)
        .filter((id): id is string => Boolean(id));
      const profiles =
        userIds.length > 0
          ? await deps.prisma.profile.findMany({
              where: { userId: { in: userIds } },
              select: {
                userId: true,
                username: true,
                displayName: true,
                accentTheme: true,
              },
            })
          : [];
      const profileById = new Map(profiles.map((p) => [p.userId, p]));

      const entries = attempts.map((a, idx) => {
        const prof = a.userId ? profileById.get(a.userId) : null;
        const guesses = parseGuesses(a.guesses);
        const grid = Array.from({ length: MAX_ATTEMPTS }, (_, i) => {
          const g = guesses[i];
          if (!g) return "⬜";
          if (g.correct) return "🟩";
          return g.skipped ? "🟨" : "🟥";
        }).join("");

        return {
          rank: idx + 1,
          userId: a.userId,
          username: prof?.username ?? "member",
          displayName: prof?.displayName ?? "CineBridge Member",
          solved: a.solved,
          attemptsUsed: a.attemptsUsed,
          durationSec: a.durationSec,
          grid,
          isViewer: Boolean(viewerId && a.userId === viewerId),
        };
      });

      res.status(200).json({
        puzzleDate,
        puzzleNumber,
        scope: query.scope,
        entries,
      });
    } catch (err) {
      next(err);
    }
  });

  // Endless Practice Mode (Global Popular OR User's Own Watched Films)
  router.get("/v1/daily/practice", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "DAILY_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const query = PracticeStartQuerySchema.parse(req.query);
      const userId = req.principal?.userId ?? null;
      const excludeIds = (query.exclude ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^[0-9a-f-]{36}$/i.test(s));

      let candidateIds: string[] = [];
      let effectiveMode: "random" | "watched" = query.mode;

      if (query.mode === "watched" && userId) {
        const watched = await deps.prisma.watchEntry.findMany({
          where: {
            userId,
            status: { in: ["WATCHED", "REWATCH"] },
            title: {
              type: "MOVIE",
              isTombstoned: false,
              mediaAssets: { some: { kind: "POSTER" } },
            },
            ...(excludeIds.length > 0 ? { titleId: { notIn: excludeIds } } : {}),
          },
          select: { titleId: true },
          take: 120,
        });
        candidateIds = watched.map((w) => w.titleId);
      }

      if (candidateIds.length === 0) {
        effectiveMode = "random";
        const pool = await deps.prisma.title.findMany({
          where: {
            type: "MOVIE",
            isTombstoned: false,
            releaseYear: { not: null },
            mediaAssets: { some: { kind: "POSTER" } },
            credits: { some: {} },
            ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
          },
          select: { id: true },
          orderBy: { popularityScore: "desc" },
          take: 220,
        });
        candidateIds = pool.map((p) => p.id);
      }

      if (candidateIds.length === 0) {
        res.status(404).json({ code: "NO_PRACTICE_TITLES", message: "No movies available." });
        return;
      }

      const randomId = candidateIds[Math.floor(Math.random() * candidateIds.length)]!;
      const rich = await fetchRichTitleById(deps.prisma, randomId);
      if (!rich) {
        res.status(404).json({ code: "NO_PRACTICE_TITLES", message: "Movie not found." });
        return;
      }

      res.status(200).json({
        practiceTitleId: rich.id,
        mode: effectiveMode,
        maxAttempts: MAX_ATTEMPTS,
        posterUrl: rich.mediaAssets[0]?.sourceUrl ?? null,
        blurLevel: BLUR_BY_ATTEMPT[0],
        clues: buildProgressiveClues(rich, 1, false),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/daily/practice/step", async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "DAILY_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = PracticeStepSchema.parse(req.body);
      const rich = await fetchRichTitleById(deps.prisma, body.practiceTitleId);
      if (!rich) {
        res.status(404).json({ code: "PRACTICE_NOT_FOUND", message: "Practice puzzle not found." });
        return;
      }

      let label = "Skipped clue";
      let correct = false;

      if (!body.skip) {
        if (body.guessTitleId) {
          const g = await deps.prisma.title.findUnique({
            where: { id: body.guessTitleId },
            select: { id: true, canonicalTitle: true, releaseYear: true },
          });
          label = g
            ? `${g.canonicalTitle}${g.releaseYear ? ` (${g.releaseYear})` : ""}`
            : (body.guessText ?? "Unknown");
          correct =
            body.guessTitleId === rich.id ||
            (g ? normalizeTitle(g.canonicalTitle) === normalizeTitle(rich.canonicalTitle) : false);
        } else if (body.guessText) {
          label = body.guessText.trim();
          correct = normalizeTitle(body.guessText) === normalizeTitle(rich.canonicalTitle);
        }
      }

      const nextGuesses: GuessRecord[] = [
        ...body.previousGuesses,
        {
          titleId: body.guessTitleId ?? null,
          label,
          correct,
          skipped: Boolean(body.skip),
        },
      ];
      const attemptsUsed = nextGuesses.length;
      const completed = correct || attemptsUsed >= MAX_ATTEMPTS;
      const unlockedStep = completed ? 5 : Math.min(MAX_ATTEMPTS, attemptsUsed + 1);
      const blurLevel = completed
        ? 0
        : (BLUR_BY_ATTEMPT[Math.min(attemptsUsed, BLUR_BY_ATTEMPT.length - 1)] ?? 2);

      res.status(200).json({
        practiceTitleId: rich.id,
        maxAttempts: MAX_ATTEMPTS,
        posterUrl: rich.mediaAssets[0]?.sourceUrl ?? null,
        blurLevel,
        clues: buildProgressiveClues(rich, unlockedStep, completed),
        guesses: nextGuesses,
        solved: correct,
        completed,
        attemptsUsed,
        answer: completed ? buildAnswerPayload(rich) : null,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
