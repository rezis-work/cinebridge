import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { VectorStoreProvider } from "@cinebridge/application";
import type { PrismaClient } from "@cinebridge/db";
import { NotFoundError, ValidationError } from "@cinebridge/domain";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

export interface MatchmakerRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
  vectorStore?: VectorStoreProvider;
}

type ReasonKind = "BOTH_WATCHLIST" | "HOST_WATCHLIST" | "PARTNER_WATCHLIST" | "TASTE_BLEND" | "CROWD_PLEASER";

interface DeckCardMeta {
  badge: string;
  kind: ReasonKind;
}

export interface HydratedDeckCardDto {
  id: string;
  type: "MOVIE" | "SERIES";
  canonicalTitle: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  overview: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  reasonBadge: string;
  reasonKind: ReasonKind;
  viewerDecision: "PASS" | "WATCH" | "SUPER_LIKE" | null;
}

export interface MatchmakerParticipantDto {
  id: string;
  displayName: string;
  username: string | null;
  avatarKey: string | null;
  isHost: boolean;
  swipedCount: number;
  isViewer: boolean;
}

export interface MatchmakerMatchDto {
  titleId: string;
  title: HydratedDeckCardDto;
  isSuperMatch: boolean;
  likedBy: Array<{
    participantId: string;
    displayName: string;
    username: string | null;
    avatarKey: string | null;
    decision: "WATCH" | "SUPER_LIKE";
  }>;
  matchedAt: string;
}

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += ROOM_ALPHABET[bytes[i]! % ROOM_ALPHABET.length];
  }
  return out;
}

function generateGuestToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

function meanUnitVector(vectors: number[][]): number[] | null {
  const first = vectors[0];
  if (!first || first.length === 0) return null;
  const dim = first.length;
  const sum = new Array<number>(dim).fill(0);
  for (const v of vectors) {
    if (v.length !== dim) continue;
    for (let i = 0; i < dim; i++) sum[i] = (sum[i] ?? 0) + (v[i] ?? 0);
  }
  let normSq = 0;
  for (let i = 0; i < dim; i++) normSq += (sum[i] ?? 0) ** 2;
  const norm = Math.sqrt(normSq);
  if (norm <= 1e-8) return null;
  return sum.map((x) => x / norm);
}

const CreateSessionSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  partnerUsername: z.string().trim().max(40).optional(),
  mediaType: z.enum(["ALL", "MOVIE", "SERIES"]).default("MOVIE"),
  genres: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  maxRuntimeMin: z.coerce.number().int().min(45).max(300).nullable().optional(),
  deckSize: z.coerce.number().int().min(8).max(24).default(18),
  guestDisplayName: z.string().trim().min(1).max(60).optional(),
});

const JoinSessionSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  guestToken: z.string().trim().max(80).optional(),
});

const SwipeVoteSchema = z.object({
  titleId: z.string().uuid(),
  decision: z.enum(["PASS", "WATCH", "SUPER_LIKE"]),
  guestToken: z.string().trim().max(80).optional(),
});

const UndoSwipeSchema = z.object({
  guestToken: z.string().trim().max(80).optional(),
});

function extractGuestToken(req: { headers: Record<string, unknown>; query: Record<string, unknown>; body?: unknown }): string | null {
  const fromHeader = req.headers["x-matchmaker-guest-token"];
  if (typeof fromHeader === "string" && fromHeader.trim()) return fromHeader.trim();
  const fromQuery = req.query.guestToken;
  if (typeof fromQuery === "string" && fromQuery.trim()) return fromQuery.trim();
  if (req.body && typeof req.body === "object" && "guestToken" in req.body) {
    const val = (req.body as { guestToken?: unknown }).guestToken;
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return null;
}

async function buildSmartBlendedDeck(params: {
  prisma: PrismaClient;
  vectorStore?: VectorStoreProvider;
  hostUserId: string | null;
  hostUsername: string | null;
  partnerUserId: string | null;
  partnerUsername: string | null;
  mediaType: "ALL" | "MOVIE" | "SERIES";
  genres: string[];
  maxRuntimeMin: number | null;
  deckSize: number;
}): Promise<{ titleIds: string[]; meta: Record<string, DeckCardMeta> }> {
  const {
    prisma,
    vectorStore,
    hostUserId,
    hostUsername,
    partnerUserId,
    partnerUsername,
    mediaType,
    genres,
    maxRuntimeMin,
    deckSize,
  } = params;

  const userIds = [hostUserId, partnerUserId].filter((id): id is string => Boolean(id));
  const normalizedGenres = genres.map((g) => g.toLowerCase());

  // 1. Fetch watchlists, watched sets, and top ratings for host & partner in 1 parallel batch
  const [watchEntries, ratingRows] =
    userIds.length > 0
      ? await Promise.all([
          prisma.watchEntry.findMany({
            where: { userId: { in: userIds } },
            select: { userId: true, titleId: true, status: true, isFavorite: true },
            take: 1500,
          }),
          prisma.rating.findMany({
            where: { userId: { in: userIds }, score: { gte: 4 } },
            select: { userId: true, titleId: true, score: true },
            orderBy: { score: "desc" },
            take: 400,
          }),
        ])
      : [[], []];

  const hostWatchlist: string[] = [];
  const partnerWatchlist: string[] = [];
  const watchedSet = new Set<string>();
  const hostLikedIds: string[] = [];
  const partnerLikedIds: string[] = [];

  for (const e of watchEntries) {
    if (e.status === "WATCHED" || e.status === "REWATCH") {
      watchedSet.add(e.titleId);
    } else if (e.status === "WATCH_LATER") {
      if (e.userId === hostUserId) hostWatchlist.push(e.titleId);
      if (e.userId === partnerUserId) partnerWatchlist.push(e.titleId);
    }
    if (e.isFavorite) {
      if (e.userId === hostUserId) hostLikedIds.push(e.titleId);
      if (e.userId === partnerUserId) partnerLikedIds.push(e.titleId);
    }
  }

  for (const r of ratingRows) {
    if (r.userId === hostUserId) hostLikedIds.push(r.titleId);
    if (r.userId === partnerUserId) partnerLikedIds.push(r.titleId);
  }

  const hostWlSet = new Set(hostWatchlist);
  const partnerWlSet = new Set(partnerWatchlist);

  // Overlapping watchlists first!
  const overlapWl = hostWatchlist.filter((id) => partnerWlSet.has(id) && !watchedSet.has(id));
  const hostOnlyWl = hostWatchlist.filter((id) => !partnerWlSet.has(id) && !watchedSet.has(id));
  const partnerOnlyWl = partnerWatchlist.filter((id) => !hostWlSet.has(id) && !watchedSet.has(id));

  // Filter watchlist candidates by requested mediaType / genres / maxRuntimeMin
  const allWlCandidateIds = [...new Set([...overlapWl, ...hostOnlyWl, ...partnerOnlyWl])];
  const validWlSet = new Set<string>();
  if (allWlCandidateIds.length > 0) {
    const validRows = await prisma.title.findMany({
      where: {
        id: { in: allWlCandidateIds },
        isTombstoned: false,
        ...(mediaType !== "ALL" ? { type: mediaType } : {}),
        ...(maxRuntimeMin ? { OR: [{ runtimeMinutes: null }, { runtimeMinutes: { lte: maxRuntimeMin } }] } : {}),
        ...(normalizedGenres.length > 0
          ? { genres: { some: { genre: { slug: { in: normalizedGenres } } } } }
          : {}),
      },
      select: { id: true },
    });
    for (const r of validRows) validWlSet.add(r.id);
  }

  const chosen: string[] = [];
  const chosenSet = new Set<string>();
  const meta: Record<string, DeckCardMeta> = {};

  const pushCard = (titleId: string, badge: string, kind: ReasonKind) => {
    if (chosen.length >= deckSize || chosenSet.has(titleId)) return;
    chosen.push(titleId);
    chosenSet.add(titleId);
    meta[titleId] = { badge, kind };
  };

  // Tier 1: Overlapping watchlists (gold!)
  for (const id of overlapWl) {
    if (validWlSet.has(id)) {
      pushCard(id, "On Both Watchlists", "BOTH_WATCHLIST");
    }
  }

  // Tier 2: Interleave Host & Partner watchlists fairly (up to half the deck)
  const wlCap = Math.min(deckSize - 4, Math.max(8, Math.floor(deckSize * 0.6)));
  const maxInterleave = Math.max(hostOnlyWl.length, partnerOnlyWl.length);
  for (let i = 0; i < maxInterleave && chosen.length < wlCap; i++) {
    const hId = hostOnlyWl[i];
    if (hId && validWlSet.has(hId)) {
      pushCard(
        hId,
        hostUsername ? `On @${hostUsername}'s Watchlist` : "On Your Watchlist",
        "HOST_WATCHLIST",
      );
    }
    const pId = partnerOnlyWl[i];
    if (pId && validWlSet.has(pId) && chosen.length < wlCap) {
      pushCard(
        pId,
        partnerUsername ? `On @${partnerUsername}'s Watchlist` : "On Partner's Watchlist",
        "PARTNER_WATCHLIST",
      );
    }
  }

  // Tier 3: Upstash Taste Vector Midpoint Blend!
  if (chosen.length < deckSize && vectorStore?.fetchVectors) {
    const hSeeds = [...new Set(hostLikedIds)].slice(0, 8);
    const pSeeds = [...new Set(partnerLikedIds)].slice(0, 8);
    const seedIds = [...new Set([...hSeeds, ...pSeeds])];
    if (seedIds.length > 0) {
      try {
        const vecMap = await vectorStore.fetchVectors(seedIds);
        const hVec = meanUnitVector(
          hSeeds.map((id) => vecMap.get(id)).filter((v): v is number[] => Array.isArray(v)),
        );
        const pVec = meanUnitVector(
          pSeeds.map((id) => vecMap.get(id)).filter((v): v is number[] => Array.isArray(v)),
        );
        const blendVec = meanUnitVector(
          [hVec, pVec].filter((v): v is number[] => Array.isArray(v)),
        );
        if (blendVec) {
          const hits = await vectorStore.query({ vector: blendVec, topK: 40 });
          const hitIds = hits
            .map((h) => h.id)
            .filter((id) => !chosenSet.has(id) && !watchedSet.has(id));
          if (hitIds.length > 0) {
            const validHits = await prisma.title.findMany({
              where: {
                id: { in: hitIds },
                isTombstoned: false,
                ...(mediaType !== "ALL" ? { type: mediaType } : {}),
                ...(maxRuntimeMin
                  ? { OR: [{ runtimeMinutes: null }, { runtimeMinutes: { lte: maxRuntimeMin } }] }
                  : {}),
                ...(normalizedGenres.length > 0
                  ? { genres: { some: { genre: { slug: { in: normalizedGenres } } } } }
                  : {}),
              },
              select: { id: true },
            });
            const validHitSet = new Set(validHits.map((r) => r.id));
            const vectorLabel = partnerUsername
              ? `Taste Blend with @${partnerUsername}`
              : "Taste Vector AI Pick";
            for (const id of hitIds) {
              if (validHitSet.has(id)) {
                pushCard(id, vectorLabel, "TASTE_BLEND");
              }
            }
          }
        }
      } catch {
        // Non-blocking fallback to catalog crowd-pleasers
      }
    }
  }

  // Tier 4: Popular unseen catalog crowd-pleasers matching filters
  if (chosen.length < deckSize) {
    const excludeIds = [...new Set([...chosenSet, ...watchedSet])];
    const fallbackRows = await prisma.title.findMany({
      where: {
        isTombstoned: false,
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
        ...(mediaType !== "ALL" ? { type: mediaType } : {}),
        ...(maxRuntimeMin
          ? { OR: [{ runtimeMinutes: null }, { runtimeMinutes: { lte: maxRuntimeMin } }] }
          : {}),
        ...(normalizedGenres.length > 0
          ? { genres: { some: { genre: { slug: { in: normalizedGenres } } } } }
          : {}),
        mediaAssets: { some: { kind: "POSTER" } },
      },
      select: { id: true },
      orderBy: { popularityScore: "desc" },
      take: (deckSize - chosen.length) * 2,
    });

    // Slight shuffle of top 2x crowd-pleasers so back-to-back Movie Nights feel fresh!
    const shuffled = [...fallbackRows].sort(() => Math.random() - 0.5);
    for (const row of shuffled) {
      pushCard(
        row.id,
        normalizedGenres.length > 0 ? "Mood Match Pick" : "Top Crowd-Pleaser",
        "CROWD_PLEASER",
      );
    }
  }

  // Last-resort relaxation if filters were super tight (allow watched or relax runtime)
  if (chosen.length < Math.min(8, deckSize)) {
    const relaxedRows = await prisma.title.findMany({
      where: {
        isTombstoned: false,
        id: { notIn: [...chosenSet] },
        ...(mediaType !== "ALL" ? { type: mediaType } : {}),
        mediaAssets: { some: { kind: "POSTER" } },
      },
      select: { id: true },
      orderBy: { popularityScore: "desc" },
      take: deckSize - chosen.length,
    });
    for (const row of relaxedRows) {
      pushCard(row.id, "Popular Tonight", "CROWD_PLEASER");
    }
  }

  return { titleIds: chosen, meta };
}

async function hydrateSessionState(params: {
  prisma: PrismaClient;
  code: string;
  viewerUserId: string | null;
  guestToken: string | null;
}) {
  const { prisma, code, viewerUserId, guestToken } = params;
  const session = await prisma.swipeSession.findUnique({
    where: { code: code.toUpperCase() },
    include: {
      participants: { orderBy: { joinedAt: "asc" } },
      votes: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!session) {
    throw new NotFoundError(`Swipe session "${code}" was not found`);
  }

  // Identify viewer participant
  const viewerParticipant =
    session.participants.find((p) => viewerUserId && p.userId === viewerUserId) ??
    session.participants.find((p) => guestToken && p.guestToken === guestToken) ??
    null;

  // Hydrate all deck titles in 1 batched query
  const titleIds = session.deckTitleIds;
  const titles =
    titleIds.length > 0
      ? await prisma.title.findMany({
          where: { id: { in: titleIds } },
          select: {
            id: true,
            type: true,
            canonicalTitle: true,
            releaseYear: true,
            runtimeMinutes: true,
            overview: true,
            genres: { select: { genre: { select: { name: true } } } },
            mediaAssets: {
              where: { kind: { in: ["POSTER", "BACKDROP"] } },
              select: { kind: true, sourceUrl: true },
            },
          },
        })
      : [];

  const titleById = new Map(titles.map((t) => [t.id, t]));
  const rawMeta =
    session.deckMeta && typeof session.deckMeta === "object" && !Array.isArray(session.deckMeta)
      ? (session.deckMeta as unknown as Record<string, DeckCardMeta>)
      : {};

  // Index votes per participant and per title
  const swipedCountByParticipant = new Map<string, number>();
  const viewerVoteByTitle = new Map<string, "PASS" | "WATCH" | "SUPER_LIKE">();
  const positiveVotesByTitle = new Map<
    string,
    Array<{ participantId: string; decision: "WATCH" | "SUPER_LIKE"; createdAt: Date }>
  >();

  for (const v of session.votes) {
    swipedCountByParticipant.set(
      v.participantId,
      (swipedCountByParticipant.get(v.participantId) ?? 0) + 1,
    );
    if (viewerParticipant && v.participantId === viewerParticipant.id) {
      viewerVoteByTitle.set(v.titleId, v.decision);
    }
    if (v.decision === "WATCH" || v.decision === "SUPER_LIKE") {
      let arr = positiveVotesByTitle.get(v.titleId);
      if (!arr) {
        arr = [];
        positiveVotesByTitle.set(v.titleId, arr);
      }
      arr.push({
        participantId: v.participantId,
        decision: v.decision,
        createdAt: v.createdAt,
      });
    }
  }

  const deck: HydratedDeckCardDto[] = [];
  const deckCardById = new Map<string, HydratedDeckCardDto>();

  for (const tid of titleIds) {
    const t = titleById.get(tid);
    if (!t) continue;
    const poster = t.mediaAssets.find((a) => a.kind === "POSTER")?.sourceUrl ?? null;
    const backdrop = t.mediaAssets.find((a) => a.kind === "BACKDROP")?.sourceUrl ?? null;
    const metaInfo = rawMeta[tid] ?? { badge: "Curated Pick", kind: "CROWD_PLEASER" as ReasonKind };

    const card: HydratedDeckCardDto = {
      id: t.id,
      type: t.type,
      canonicalTitle: t.canonicalTitle,
      releaseYear: t.releaseYear,
      runtimeMinutes: t.runtimeMinutes,
      overview: t.overview,
      posterUrl: poster,
      backdropUrl: backdrop,
      genres: t.genres.slice(0, 3).map((g) => g.genre.name),
      reasonBadge: metaInfo.badge,
      reasonKind: metaInfo.kind,
      viewerDecision: viewerVoteByTitle.get(tid) ?? null,
    };
    deck.push(card);
    deckCardById.set(tid, card);
  }

  const participantById = new Map(session.participants.map((p) => [p.id, p]));
  const participants: MatchmakerParticipantDto[] = session.participants.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    username: p.username,
    avatarKey: p.avatarKey,
    isHost: p.isHost,
    swipedCount: swipedCountByParticipant.get(p.id) ?? 0,
    isViewer: Boolean(viewerParticipant && p.id === viewerParticipant.id),
  }));

  // Compute all matches (2+ distinct participants swiped WATCH or SUPER_LIKE!)
  const matches: MatchmakerMatchDto[] = [];
  for (const [tid, likes] of positiveVotesByTitle.entries()) {
    if (likes.length < 2) continue;
    const card = deckCardById.get(tid);
    if (!card) continue;

    const likedBy = likes
      .map((l) => {
        const p = participantById.get(l.participantId);
        if (!p) return null;
        return {
          participantId: p.id,
          displayName: p.displayName,
          username: p.username,
          avatarKey: p.avatarKey,
          decision: l.decision,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (likedBy.length < 2) continue;

    const isSuperMatch = likedBy.some((l) => l.decision === "SUPER_LIKE");
    const latestVoteTime = likes.reduce(
      (max, l) => (l.createdAt.getTime() > max.getTime() ? l.createdAt : max),
      likes[0]!.createdAt,
    );

    matches.push({
      titleId: tid,
      title: card,
      isSuperMatch,
      likedBy,
      matchedAt: latestVoteTime.toISOString(),
    });
  }

  matches.sort((a, b) => {
    if (a.isSuperMatch !== b.isSuperMatch) return a.isSuperMatch ? -1 : 1;
    return b.matchedAt.localeCompare(a.matchedAt);
  });

  return {
    session: {
      id: session.id,
      code: session.code,
      title: session.title,
      mediaType: session.mediaType,
      genres: session.genres,
      maxRuntimeMin: session.maxRuntimeMin,
      partnerUsername: session.partnerUsername,
      status: session.status,
      expiresAt: session.expiresAt.toISOString(),
      createdAt: session.createdAt.toISOString(),
    },
    viewerParticipant: viewerParticipant
      ? {
          id: viewerParticipant.id,
          displayName: viewerParticipant.displayName,
          username: viewerParticipant.username,
          avatarKey: viewerParticipant.avatarKey,
          isHost: viewerParticipant.isHost,
          swipedCount: swipedCountByParticipant.get(viewerParticipant.id) ?? 0,
          isViewer: true,
        }
      : null,
    participants,
    deck,
    matches,
  };
}

export function createMatchmakerRouter(deps: MatchmakerRouterDeps): Router {
  const router = Router();

  // ========================================================
  // List User's Recent Active Swipe Matchmaker Sessions
  // ========================================================
  router.get("/v1/matchmaker/sessions", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma || !req.principal) {
        res.status(200).json({ items: [] });
        return;
      }

      const sessions = await deps.prisma.swipeSession.findMany({
        where: {
          expiresAt: { gt: new Date() },
          OR: [
            { hostUserId: req.principal.userId },
            { participants: { some: { userId: req.principal.userId } } },
          ],
        },
        include: {
          participants: {
            select: { id: true, displayName: true, username: true, avatarKey: true },
          },
          votes: {
            where: { decision: { in: ["WATCH", "SUPER_LIKE"] } },
            select: { titleId: true, participantId: true },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 10,
      });

      const items = sessions.map((s) => {
        const likesByTitle = new Map<string, Set<string>>();
        for (const v of s.votes) {
          let set = likesByTitle.get(v.titleId);
          if (!set) {
            set = new Set();
            likesByTitle.set(v.titleId, set);
          }
          set.add(v.participantId);
        }
        let matchCount = 0;
        for (const set of likesByTitle.values()) {
          if (set.size >= 2) matchCount += 1;
        }
        return {
          id: s.id,
          code: s.code,
          title: s.title,
          mediaType: s.mediaType,
          partnerUsername: s.partnerUsername,
          deckSize: s.deckTitleIds.length,
          participants: s.participants,
          matchCount,
          createdAt: s.createdAt.toISOString(),
        };
      });

      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Create a Movie Night Swipe Session (Smart Blended Deck)
  // ========================================================
  router.post("/v1/matchmaker/sessions", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        throw new ValidationError("Database unavailable");
      }
      const body = CreateSessionSchema.parse(req.body ?? {});
      const viewerUserId = req.principal?.userId ?? null;

      let hostDisplayName = body.guestDisplayName ?? "Movie Host";
      let hostUsername: string | null = null;
      let hostAvatarKey: string | null = null;

      if (viewerUserId) {
        const hostProfile = await deps.prisma.profile.findUnique({
          where: { userId: viewerUserId },
          select: { displayName: true, username: true, avatarAssetKey: true },
        });
        if (hostProfile) {
          hostDisplayName = hostProfile.displayName;
          hostUsername = hostProfile.username;
          hostAvatarKey = hostProfile.avatarAssetKey;
        }
      }

      // Optional partner lookup by @username (to pre-blend watchlists + taste vectors!)
      let partnerUserId: string | null = null;
      let partnerUsernameClean: string | null = null;
      if (body.partnerUsername) {
        const cleanU = body.partnerUsername.replace(/^@+/, "").trim();
        if (cleanU) {
          const partnerProfile = await deps.prisma.profile.findFirst({
            where: {
              username: { equals: cleanU, mode: "insensitive" },
              user: { deletedAt: null },
            },
            select: { userId: true, username: true, isPrivate: true },
          });
          if (partnerProfile && !partnerProfile.isPrivate && partnerProfile.userId !== viewerUserId) {
            partnerUserId = partnerProfile.userId;
            partnerUsernameClean = partnerProfile.username;
          }
        }
      }

      const deck = await buildSmartBlendedDeck({
        prisma: deps.prisma,
        vectorStore: deps.vectorStore,
        hostUserId: viewerUserId,
        hostUsername,
        partnerUserId,
        partnerUsername: partnerUsernameClean,
        mediaType: body.mediaType,
        genres: body.genres,
        maxRuntimeMin: body.maxRuntimeMin ?? null,
        deckSize: body.deckSize,
      });

      // Generate collision-free 6-char room code
      let code = generateRoomCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const exists = await deps.prisma.swipeSession.findUnique({
          where: { code },
          select: { id: true },
        });
        if (!exists) break;
        code = generateRoomCode();
      }

      const guestToken = viewerUserId ? null : generateGuestToken();
      const sessionTitle =
        body.title ||
        (partnerUsernameClean ? `Movie Night with @${partnerUsernameClean}` : "Movie Night");

      const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72h room lifetime

      await deps.prisma.swipeSession.create({
        data: {
          code,
          hostUserId: viewerUserId,
          partnerUsername: partnerUsernameClean,
          title: sessionTitle,
          mediaType: body.mediaType,
          genres: body.genres,
          maxRuntimeMin: body.maxRuntimeMin ?? null,
          deckTitleIds: deck.titleIds,
          deckMeta: deck.meta as unknown as object,
          expiresAt,
          participants: {
            create: {
              userId: viewerUserId,
              guestToken,
              displayName: hostDisplayName,
              username: hostUsername,
              avatarKey: hostAvatarKey,
              isHost: true,
            },
          },
        },
      });

      const hydrated = await hydrateSessionState({
        prisma: deps.prisma,
        code,
        viewerUserId,
        guestToken,
      });

      res.status(201).json({
        ...hydrated,
        guestToken,
      });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Get Hydrated Room State + Live Matches
  // ========================================================
  router.get("/v1/matchmaker/sessions/:code", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) throw new NotFoundError("Database unavailable");
      const code = String(req.params.code ?? "").trim().toUpperCase();
      if (code.length < 4 || code.length > 12) {
        throw new ValidationError("Invalid session code");
      }

      const guestToken = extractGuestToken(req);
      const hydrated = await hydrateSessionState({
        prisma: deps.prisma,
        code,
        viewerUserId: req.principal?.userId ?? null,
        guestToken,
      });

      res.status(200).json(hydrated);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Join Existing Room (Signed-in Friend OR Instant Guest)
  // ========================================================
  router.post("/v1/matchmaker/sessions/:code/join", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) throw new ValidationError("Database unavailable");
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const body = JoinSessionSchema.parse(req.body ?? {});
      const viewerUserId = req.principal?.userId ?? null;
      const incomingToken = body.guestToken ?? extractGuestToken(req);

      const session = await deps.prisma.swipeSession.findUnique({
        where: { code },
        include: { participants: true },
      });
      if (!session) throw new NotFoundError(`Swipe session "${code}" was not found`);

      // Check if already a participant
      const existing =
        session.participants.find((p) => viewerUserId && p.userId === viewerUserId) ??
        session.participants.find((p) => incomingToken && p.guestToken === incomingToken) ??
        null;

      let activeGuestToken = existing?.guestToken ?? incomingToken;

      if (!existing) {
        if (viewerUserId) {
          const profile = await deps.prisma.profile.findUnique({
            where: { userId: viewerUserId },
            select: { displayName: true, username: true, avatarAssetKey: true },
          });
          await deps.prisma.swipeParticipant.create({
            data: {
              sessionId: session.id,
              userId: viewerUserId,
              displayName: profile?.displayName ?? body.displayName ?? "Cinephile",
              username: profile?.username ?? null,
              avatarKey: profile?.avatarAssetKey ?? null,
              isHost: false,
            },
          });

          // Bonus: If this signed-in friend has unseen watchlist overlap with host not yet in the deck, blend up to 3 in!
          if (session.hostUserId && session.hostUserId !== viewerUserId && session.deckTitleIds.length < 24) {
            const [hostWl, joinerWl] = await Promise.all([
              deps.prisma.watchEntry.findMany({
                where: { userId: session.hostUserId, status: "WATCH_LATER" },
                select: { titleId: true },
              }),
              deps.prisma.watchEntry.findMany({
                where: { userId: viewerUserId, status: "WATCH_LATER" },
                select: { titleId: true },
              }),
            ]);
            const hostSet = new Set(hostWl.map((w) => w.titleId));
            const existingDeckSet = new Set(session.deckTitleIds);
            const bonusOverlap = joinerWl
              .map((w) => w.titleId)
              .filter((id) => hostSet.has(id) && !existingDeckSet.has(id))
              .slice(0, 3);

            if (bonusOverlap.length > 0) {
              const prevMeta =
                session.deckMeta &&
                typeof session.deckMeta === "object" &&
                !Array.isArray(session.deckMeta)
                  ? { ...(session.deckMeta as unknown as Record<string, DeckCardMeta>) }
                  : {};
              for (const id of bonusOverlap) {
                prevMeta[id] = { badge: "On Both Watchlists", kind: "BOTH_WATCHLIST" };
              }
              await deps.prisma.swipeSession.update({
                where: { id: session.id },
                data: {
                  deckTitleIds: [...session.deckTitleIds, ...bonusOverlap],
                  deckMeta: prevMeta as unknown as object,
                },
              });
            }
          }
        } else {
          const displayName = body.displayName?.trim();
          if (!displayName) {
            throw new ValidationError("Please enter your name to join this Movie Night room");
          }
          activeGuestToken = generateGuestToken();
          await deps.prisma.swipeParticipant.create({
            data: {
              sessionId: session.id,
              guestToken: activeGuestToken,
              displayName,
              isHost: false,
            },
          });
        }
      } else {
        await deps.prisma.swipeParticipant.update({
          where: { id: existing.id },
          data: { lastSeenAt: new Date() },
        });
      }

      const hydrated = await hydrateSessionState({
        prisma: deps.prisma,
        code,
        viewerUserId,
        guestToken: activeGuestToken,
      });

      res.status(200).json({
        ...hydrated,
        guestToken: activeGuestToken,
      });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Submit a Swipe (PASS / WATCH / SUPER_LIKE) + Instant Match Check!
  // ========================================================
  router.post("/v1/matchmaker/sessions/:code/swipe", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) throw new ValidationError("Database unavailable");
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const body = SwipeVoteSchema.parse(req.body ?? {});
      const viewerUserId = req.principal?.userId ?? null;
      const guestToken = body.guestToken ?? extractGuestToken(req);

      const session = await deps.prisma.swipeSession.findUnique({
        where: { code },
        include: { participants: true },
      });
      if (!session) throw new NotFoundError(`Swipe session "${code}" was not found`);

      const participant =
        session.participants.find((p) => viewerUserId && p.userId === viewerUserId) ??
        session.participants.find((p) => guestToken && p.guestToken === guestToken) ??
        null;

      if (!participant) {
        throw new ValidationError("Join this Movie Night session before swiping");
      }

      await Promise.all([
        deps.prisma.swipeVote.upsert({
          where: {
            participantId_titleId: {
              participantId: participant.id,
              titleId: body.titleId,
            },
          },
          create: {
            sessionId: session.id,
            participantId: participant.id,
            titleId: body.titleId,
            decision: body.decision,
          },
          update: {
            decision: body.decision,
          },
        }),
        deps.prisma.swipeParticipant.update({
          where: { id: participant.id },
          data: { lastSeenAt: new Date() },
        }),
      ]);

      const hydrated = await hydrateSessionState({
        prisma: deps.prisma,
        code,
        viewerUserId,
        guestToken,
      });

      const matchForThisTitle =
        body.decision === "WATCH" || body.decision === "SUPER_LIKE"
          ? (hydrated.matches.find((m) => m.titleId === body.titleId) ?? null)
          : null;

      res.status(200).json({
        vote: {
          titleId: body.titleId,
          decision: body.decision,
        },
        newMatch: matchForThisTitle,
        matches: hydrated.matches,
        participants: hydrated.participants,
      });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Undo Last Swipe (Rewind 1 Card)
  // ========================================================
  router.post("/v1/matchmaker/sessions/:code/undo", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) throw new ValidationError("Database unavailable");
      const code = String(req.params.code ?? "").trim().toUpperCase();
      const body = UndoSwipeSchema.parse(req.body ?? {});
      const viewerUserId = req.principal?.userId ?? null;
      const guestToken = body.guestToken ?? extractGuestToken(req);

      const session = await deps.prisma.swipeSession.findUnique({
        where: { code },
        include: { participants: true },
      });
      if (!session) throw new NotFoundError(`Swipe session "${code}" was not found`);

      const participant =
        session.participants.find((p) => viewerUserId && p.userId === viewerUserId) ??
        session.participants.find((p) => guestToken && p.guestToken === guestToken) ??
        null;

      if (!participant) {
        throw new ValidationError("Participant not found in session");
      }

      const lastVote = await deps.prisma.swipeVote.findFirst({
        where: { sessionId: session.id, participantId: participant.id },
        orderBy: { createdAt: "desc" },
      });

      if (lastVote) {
        await deps.prisma.swipeVote.delete({ where: { id: lastVote.id } });
      }

      const hydrated = await hydrateSessionState({
        prisma: deps.prisma,
        code,
        viewerUserId,
        guestToken,
      });

      res.status(200).json({
        undoneTitleId: lastVote?.titleId ?? null,
        ...hydrated,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
