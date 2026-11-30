import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

const GRAPH_CACHE_TTL_MS = 10 * 60 * 1000;
const EPOCH_UTC_MS = Date.UTC(2026, 10, 30);

interface CachedCinemaGraph {
  builtAt: number;
  personToTitles: Map<string, Set<string>>;
  titleToPeople: Map<string, Set<string>>;
  edgeRoles: Map<string, string>;
  topPeopleIds: string[];
  topTitleIds: string[];
  totalEdges: number;
}

interface PathNodeRef {
  kind: "PERSON" | "TITLE";
  id: string;
}

let cachedGraph: CachedCinemaGraph | null = null;

function hashFnv1a(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getTodayUtcPuzzle() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const todayMs = Date.UTC(y, m, d);
  const puzzleDate = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const puzzleNumber = Math.max(1, Math.floor((todayMs - EPOCH_UTC_MS) / 86_400_000) + 1);
  return { puzzleDate, puzzleNumber };
}

async function getCinemaGraph(prisma: PrismaClient): Promise<CachedCinemaGraph> {
  if (cachedGraph && Date.now() - cachedGraph.builtAt < GRAPH_CACHE_TTL_MS) {
    return cachedGraph;
  }

  const credits = await prisma.credit.findMany({
    where: {
      title: { isTombstoned: false },
    },
    select: {
      personId: true,
      titleId: true,
      department: true,
      roleName: true,
      characterName: true,
    },
  });

  const personToTitles = new Map<string, Set<string>>();
  const titleToPeople = new Map<string, Set<string>>();
  const edgeRoles = new Map<string, string>();

  for (const c of credits) {
    let pSet = personToTitles.get(c.personId);
    if (!pSet) {
      pSet = new Set();
      personToTitles.set(c.personId, pSet);
    }
    pSet.add(c.titleId);

    let tSet = titleToPeople.get(c.titleId);
    if (!tSet) {
      tSet = new Set();
      titleToPeople.set(c.titleId, tSet);
    }
    tSet.add(c.personId);

    const key = `${c.personId}:${c.titleId}`;
    const isDir =
      c.department.toLowerCase() === "directing" || c.roleName.toLowerCase() === "director";
    if (!edgeRoles.has(key) || isDir) {
      edgeRoles.set(
        key,
        isDir
          ? "Director"
          : c.characterName
            ? `as ${c.characterName.slice(0, 36)}`
            : c.roleName || "Cast",
      );
    }
  }

  const topPeopleIds = Array.from(personToTitles.entries())
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
    .slice(0, 140)
    .map(([id]) => id);

  const topTitleIds = Array.from(titleToPeople.entries())
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
    .slice(0, 140)
    .map(([id]) => id);

  cachedGraph = {
    builtAt: Date.now(),
    personToTitles,
    titleToPeople,
    edgeRoles,
    topPeopleIds,
    topTitleIds,
    totalEdges: edgeRoles.size,
  };

  return cachedGraph;
}

function findShortestPath(
  graph: CachedCinemaGraph,
  startKind: "PERSON" | "TITLE",
  startId: string,
  endKind: "PERSON" | "TITLE",
  endId: string,
  maxDepth = 12,
): PathNodeRef[] | null {
  if (startKind === endKind && startId === endId) {
    return [{ kind: startKind, id: startId }];
  }

  const startKey = `${startKind}:${startId}`;
  const endKey = `${endKind}:${endId}`;

  const visited = new Set<string>([startKey]);
  const parent = new Map<string, string>();
  const queue: Array<{ kind: "PERSON" | "TITLE"; id: string; depth: number }> = [
    { kind: startKind, id: startId, depth: 0 },
  ];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur.depth >= maxDepth) continue;

    const curKey = `${cur.kind}:${cur.id}`;
    const nextKind: "PERSON" | "TITLE" = cur.kind === "PERSON" ? "TITLE" : "PERSON";
    const neighbors =
      cur.kind === "PERSON"
        ? graph.personToTitles.get(cur.id)
        : graph.titleToPeople.get(cur.id);

    if (!neighbors) continue;

    for (const nextId of neighbors) {
      const nextKey = `${nextKind}:${nextId}`;
      if (visited.has(nextKey)) continue;
      visited.add(nextKey);
      parent.set(nextKey, curKey);

      if (nextKey === endKey) {
        const reversed: PathNodeRef[] = [];
        let trace: string | undefined = endKey;
        while (trace) {
          const [k, id] = trace.split(":") as ["PERSON" | "TITLE", string];
          reversed.push({ kind: k, id });
          trace = parent.get(trace);
        }
        return reversed.reverse();
      }

      queue.push({ kind: nextKind, id: nextId, depth: cur.depth + 1 });
    }
  }

  return null;
}

function findSolvablePersonPair(
  graph: CachedCinemaGraph,
  seedStr: string,
  preferredMinHops = 2,
  preferredMaxHops = 3,
): { startId: string; endId: string; optimalHops: number } | null {
  const pool = graph.topPeopleIds.slice(0, 90);
  if (pool.length < 2) return null;

  const baseHash = hashFnv1a(seedStr);
  let fallback: { startId: string; endId: string; optimalHops: number } | null = null;

  for (let attempt = 0; attempt < 60; attempt++) {
    const i = (baseHash + attempt * 17) % pool.length;
    const j = (baseHash + 23 + attempt * 31) % pool.length;
    if (i === j) continue;
    const a = pool[i]!;
    const b = pool[j]!;
    const path = findShortestPath(graph, "PERSON", a, "PERSON", b, 8);
    if (!path) continue;
    const hops = Math.floor((path.length - 1) / 2);
    if (hops >= preferredMinHops && hops <= preferredMaxHops) {
      return { startId: a, endId: b, optimalHops: hops };
    }
    if (!fallback && hops >= 1) {
      fallback = { startId: a, endId: b, optimalHops: hops };
    }
  }

  return fallback;
}

async function hydrateNodes(
  prisma: PrismaClient,
  graph: CachedCinemaGraph,
  refs: PathNodeRef[],
  viewerUserId: string | null,
) {
  const personIds = Array.from(new Set(refs.filter((r) => r.kind === "PERSON").map((r) => r.id)));
  const titleIds = Array.from(new Set(refs.filter((r) => r.kind === "TITLE").map((r) => r.id)));

  const [people, titles, watchedRows] = await Promise.all([
    personIds.length > 0
      ? prisma.person.findMany({
          where: { id: { in: personIds } },
          select: {
            id: true,
            canonicalName: true,
            profileImageUrl: true,
            knownForDepartment: true,
          },
        })
      : [],
    titleIds.length > 0
      ? prisma.title.findMany({
          where: { id: { in: titleIds } },
          select: {
            id: true,
            canonicalTitle: true,
            releaseYear: true,
            mediaAssets: {
              where: { kind: "POSTER" },
              select: { sourceUrl: true },
              take: 1,
            },
            genres: { include: { genre: { select: { name: true } } } },
          },
        })
      : [],
    viewerUserId && titleIds.length > 0
      ? prisma.watchEntry.findMany({
          where: {
            userId: viewerUserId,
            titleId: { in: titleIds },
            status: { in: ["WATCHED", "REWATCH", "WATCHING"] },
          },
          select: { titleId: true },
        })
      : [],
  ]);

  const personById = new Map(people.map((p) => [p.id, p]));
  const titleById = new Map(titles.map((t) => [t.id, t]));
  const watchedSet = new Set(watchedRows.map((w) => w.titleId));

  const nodes = refs.map((ref) => {
    if (ref.kind === "PERSON") {
      const p = personById.get(ref.id);
      return {
        kind: "PERSON" as const,
        id: ref.id,
        label: p?.canonicalName ?? "Artist",
        subtitle: p?.knownForDepartment ?? "Cinema",
        imageUrl: p?.profileImageUrl ?? null,
        creditsCount: graph.personToTitles.get(ref.id)?.size ?? 0,
        viewerWatched: false,
      };
    }
    const t = titleById.get(ref.id);
    return {
      kind: "TITLE" as const,
      id: ref.id,
      label: t?.canonicalTitle ?? "Film",
      subtitle: t?.releaseYear ? String(t.releaseYear) : "",
      imageUrl: t?.mediaAssets[0]?.sourceUrl ?? null,
      creditsCount: graph.titleToPeople.get(ref.id)?.size ?? 0,
      viewerWatched: watchedSet.has(ref.id),
    };
  });

  const edgeLabels: string[] = [];
  for (let i = 0; i < refs.length - 1; i++) {
    const a = refs[i]!;
    const b = refs[i + 1]!;
    const personId = a.kind === "PERSON" ? a.id : b.id;
    const titleId = a.kind === "TITLE" ? a.id : b.id;
    edgeLabels.push(graph.edgeRoles.get(`${personId}:${titleId}`) ?? "Credited");
  }

  return {
    nodes,
    edgeLabels,
    watchedOnPathCount: watchedSet.size,
    totalTitlesOnPath: titleIds.length,
  };
}

const SearchQuerySchema = z.object({
  kind: z.enum(["PERSON", "TITLE"]).default("PERSON"),
  q: z.string().trim().min(1).max(100),
});

const PathQuerySchema = z.object({
  kind: z.enum(["PERSON", "TITLE"]).default("PERSON"),
  fromId: z.string().uuid(),
  toId: z.string().uuid(),
});

const NeighborsParamsSchema = z.object({
  kind: z.enum(["PERSON", "TITLE"]),
  id: z.string().uuid(),
});

const NeighborsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
});

const CompleteChallengeSchema = z.object({
  startPersonId: z.string().uuid(),
  endPersonId: z.string().uuid(),
  pathTitleIds: z.array(z.string().uuid()).min(1).max(8),
  hopsUsed: z.number().int().min(1).max(8),
  optimalHops: z.number().int().min(1).max(8),
  isDaily: z.boolean().default(true),
  guestToken: z.string().trim().max(64).optional(),
});

export interface ConnectionsRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createConnectionsRouter(deps: ConnectionsRouterDeps): Router {
  const router = Router();

  router.get("/v1/connections/search", async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(200).json({ items: [] });
        return;
      }

      const { kind, q } = SearchQuerySchema.parse(req.query);
      const graph = await getCinemaGraph(deps.prisma);

      if (kind === "PERSON") {
        const people = await deps.prisma.person.findMany({
          where: {
            canonicalName: { contains: q, mode: "insensitive" },
            credits: { some: {} },
          },
          select: {
            id: true,
            canonicalName: true,
            profileImageUrl: true,
            knownForDepartment: true,
          },
          take: 24,
        });

        const sorted = people
          .map((p) => ({
            kind: "PERSON" as const,
            id: p.id,
            label: p.canonicalName,
            subtitle: p.knownForDepartment ?? "Artist",
            imageUrl: p.profileImageUrl,
            creditsCount: graph.personToTitles.get(p.id)?.size ?? 0,
          }))
          .filter((p) => p.creditsCount > 0)
          .sort((a, b) => b.creditsCount - a.creditsCount)
          .slice(0, 8);

        res.status(200).json({ items: sorted });
        return;
      }

      const titles = await deps.prisma.title.findMany({
        where: {
          isTombstoned: false,
          canonicalTitle: { contains: q, mode: "insensitive" },
          credits: { some: {} },
        },
        select: {
          id: true,
          canonicalTitle: true,
          releaseYear: true,
          popularityScore: true,
          mediaAssets: {
            where: { kind: "POSTER" },
            select: { sourceUrl: true },
            take: 1,
          },
        },
        orderBy: { popularityScore: "desc" },
        take: 12,
      });

      res.status(200).json({
        items: titles
          .map((t) => ({
            kind: "TITLE" as const,
            id: t.id,
            label: t.canonicalTitle,
            subtitle: t.releaseYear ? String(t.releaseYear) : "",
            imageUrl: t.mediaAssets[0]?.sourceUrl ?? null,
            creditsCount: graph.titleToPeople.get(t.id)?.size ?? 0,
          }))
          .filter((t) => t.creditsCount > 0)
          .slice(0, 8),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/connections/path", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "CONNECTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const { kind, fromId, toId } = PathQuerySchema.parse(req.query);
      const graph = await getCinemaGraph(deps.prisma);
      const viewerId = req.principal?.userId ?? null;

      const refs = findShortestPath(graph, kind, fromId, kind, toId, 12);
      if (!refs) {
        const endpoints = await hydrateNodes(
          deps.prisma,
          graph,
          [
            { kind, id: fromId },
            { kind, id: toId },
          ],
          viewerId,
        );
        res.status(200).json({
          connected: false,
          degrees: null,
          nodes: endpoints.nodes,
          edgeLabels: [],
          watchedOnPathCount: 0,
          totalTitlesOnPath: 0,
        });
        return;
      }

      const hydrated = await hydrateNodes(deps.prisma, graph, refs, viewerId);
      const degrees = Math.floor((refs.length - 1) / 2);

      res.status(200).json({
        connected: true,
        degrees,
        ...hydrated,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/connections/highlights", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "CONNECTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const graph = await getCinemaGraph(deps.prisma);
      const viewerId = req.principal?.userId ?? null;
      const { puzzleDate, puzzleNumber } = getTodayUtcPuzzle();

      // 1. Daily "Link It!" Challenge Pair (guaranteed 2–3 hops!)
      const dailyPair = findSolvablePersonPair(graph, `cinebridge-conn-v1:${puzzleDate}`, 2, 3);
      let dailyChallenge: {
        puzzleDate: string;
        puzzleNumber: number;
        optimalHops: number;
        startPerson: ReturnType<typeof Array.prototype.at>;
        targetPerson: ReturnType<typeof Array.prototype.at>;
        viewerSolve: { hopsUsed: number; optimalHops: number } | null;
      } | null = null;

      if (dailyPair) {
        const [hydrated, existingSolve] = await Promise.all([
          hydrateNodes(
            deps.prisma,
            graph,
            [
              { kind: "PERSON", id: dailyPair.startId },
              { kind: "PERSON", id: dailyPair.endId },
            ],
            viewerId,
          ),
          viewerId
            ? deps.prisma.connectionChallengeSolve.findUnique({
                where: { puzzleDate_userId: { puzzleDate, userId: viewerId } },
                select: { hopsUsed: true, optimalHops: true },
              })
            : Promise.resolve(null),
        ]);
        dailyChallenge = {
          puzzleDate,
          puzzleNumber,
          optimalHops: dailyPair.optimalHops,
          startPerson: hydrated.nodes[0],
          targetPerson: hydrated.nodes[1],
          viewerSolve: existingSolve,
        };
      }

      // 2. 4 Instant Curated Star-to-Star Sample Pairs + 2 Movie-to-Movie Sample Pairs
      const samplePairRefs: Array<{
        kind: "PERSON" | "TITLE";
        fromId: string;
        toId: string;
        degrees: number;
      }> = [];
      const usedKeys = new Set<string>();

      for (let k = 0; k < 4; k++) {
        const pair = findSolvablePersonPair(graph, `sample-star-${puzzleDate}-${k}`, 2, 3);
        if (!pair) continue;
        const key = `${pair.startId}:${pair.endId}`;
        if (usedKeys.has(key)) continue;
        usedKeys.add(key);
        samplePairRefs.push({
          kind: "PERSON",
          fromId: pair.startId,
          toId: pair.endId,
          degrees: pair.optimalHops,
        });
      }

      const titlePool = graph.topTitleIds.slice(0, 70);
      for (let k = 0; k < 20 && samplePairRefs.length < 6; k++) {
        const a = titlePool[(k * 7) % titlePool.length];
        const b = titlePool[(k * 13 + 11) % titlePool.length];
        if (!a || !b || a === b) continue;
        const path = findShortestPath(graph, "TITLE", a, "TITLE", b, 6);
        if (!path) continue;
        const deg = Math.floor((path.length - 1) / 2);
        if (deg >= 1 && deg <= 3 && !usedKeys.has(`${a}:${b}`)) {
          usedKeys.add(`${a}:${b}`);
          samplePairRefs.push({ kind: "TITLE", fromId: a, toId: b, degrees: deg });
        }
      }

      const allSampleRefs: PathNodeRef[] = samplePairRefs.flatMap((p) => [
        { kind: p.kind, id: p.fromId },
        { kind: p.kind, id: p.toId },
      ]);
      const hydratedSamples = await hydrateNodes(deps.prisma, graph, allSampleRefs, null);
      const sampleNodeMap = new Map(hydratedSamples.nodes.map((n) => [`${n.kind}:${n.id}`, n]));

      const samplePairs = samplePairRefs.map((p) => ({
        kind: p.kind,
        degrees: p.degrees,
        from: sampleNodeMap.get(`${p.kind}:${p.fromId}`),
        to: sampleNodeMap.get(`${p.kind}:${p.toId}`),
      }));

      // 3. Frequent Collaborators (top recurring pairs sharing >= 2 films)
      const top50 = graph.topPeopleIds.slice(0, 50);
      const duoScores: Array<{ a: string; b: string; sharedIds: string[] }> = [];
      for (let i = 0; i < top50.length; i++) {
        const a = top50[i]!;
        const setA = graph.personToTitles.get(a);
        if (!setA || setA.size < 2) continue;
        for (let j = i + 1; j < top50.length; j++) {
          const b = top50[j]!;
          const setB = graph.personToTitles.get(b);
          if (!setB || setB.size < 2) continue;
          const shared: string[] = [];
          for (const tid of setA) {
            if (setB.has(tid)) shared.push(tid);
          }
          if (shared.length >= 2) {
            duoScores.push({ a, b, sharedIds: shared });
          }
        }
      }

      const topDuos = duoScores
        .sort((x, y) => y.sharedIds.length - x.sharedIds.length)
        .slice(0, 6);

      const duoRefs: PathNodeRef[] = [];
      for (const d of topDuos) {
        duoRefs.push({ kind: "PERSON", id: d.a }, { kind: "PERSON", id: d.b });
        for (const tid of d.sharedIds.slice(0, 3)) {
          duoRefs.push({ kind: "TITLE", id: tid });
        }
      }
      const hydratedDuos = await hydrateNodes(deps.prisma, graph, duoRefs, null);
      const duoNodeMap = new Map(hydratedDuos.nodes.map((n) => [`${n.kind}:${n.id}`, n]));

      const frequentCollaborators = topDuos.map((d) => ({
        personA: duoNodeMap.get(`PERSON:${d.a}`),
        personB: duoNodeMap.get(`PERSON:${d.b}`),
        sharedCount: d.sharedIds.length,
        sampleTitles: d.sharedIds
          .slice(0, 3)
          .map((tid) => duoNodeMap.get(`TITLE:${tid}`))
          .filter(Boolean),
      }));

      res.status(200).json({
        dailyChallenge,
        samplePairs,
        frequentCollaborators,
        stats: {
          totalPeople: graph.personToTitles.size,
          totalTitles: graph.titleToPeople.size,
          totalEdges: graph.totalEdges,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/connections/node/:kind/:id/neighbors", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "CONNECTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const { kind, id } = NeighborsParamsSchema.parse(req.params);
      const { q } = NeighborsQuerySchema.parse(req.query);
      const graph = await getCinemaGraph(deps.prisma);

      const neighborKind: "PERSON" | "TITLE" = kind === "PERSON" ? "TITLE" : "PERSON";
      const neighborIds = Array.from(
        (kind === "PERSON" ? graph.personToTitles.get(id) : graph.titleToPeople.get(id)) ?? [],
      );

      if (neighborIds.length === 0) {
        res.status(200).json({ items: [] });
        return;
      }

      const refs: PathNodeRef[] = neighborIds.slice(0, 60).map((nid) => ({
        kind: neighborKind,
        id: nid,
      }));
      const hydrated = await hydrateNodes(deps.prisma, graph, refs, req.principal?.userId ?? null);

      const qLower = q?.toLowerCase() ?? "";
      const items = hydrated.nodes
        .map((node) => {
          const personId = kind === "PERSON" ? id : node.id;
          const titleId = kind === "TITLE" ? id : node.id;
          return {
            ...node,
            roleLabel: graph.edgeRoles.get(`${personId}:${titleId}`) ?? "Credited",
          };
        })
        .filter((n) => (!qLower ? true : n.label.toLowerCase().includes(qLower)))
        .sort((a, b) => b.creditsCount - a.creditsCount)
        .slice(0, 30);

      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/connections/practice-pair", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "CONNECTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const graph = await getCinemaGraph(deps.prisma);
      const pair = findSolvablePersonPair(
        graph,
        `practice-${Date.now()}-${Math.random()}`,
        2,
        3,
      );
      if (!pair) {
        res.status(404).json({ code: "NO_PAIR", message: "Could not generate a connected pair." });
        return;
      }
      const hydrated = await hydrateNodes(
        deps.prisma,
        graph,
        [
          { kind: "PERSON", id: pair.startId },
          { kind: "PERSON", id: pair.endId },
        ],
        null,
      );

      res.status(200).json({
        optimalHops: pair.optimalHops,
        startPerson: hydrated.nodes[0],
        targetPerson: hydrated.nodes[1],
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/connections/challenge/complete", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "CONNECTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = CompleteChallengeSchema.parse(req.body);
      const userId = req.principal?.userId ?? null;
      const { puzzleDate } = getTodayUtcPuzzle();

      if (body.isDaily && userId) {
        await deps.prisma.connectionChallengeSolve.upsert({
          where: { puzzleDate_userId: { puzzleDate, userId } },
          update: {
            hopsUsed: Math.min(body.hopsUsed, body.hopsUsed),
            pathTitleIds: body.pathTitleIds,
          },
          create: {
            puzzleDate,
            userId,
            guestToken: null,
            startPersonId: body.startPersonId,
            endPersonId: body.endPersonId,
            hopsUsed: body.hopsUsed,
            optimalHops: body.optimalHops,
            pathTitleIds: body.pathTitleIds,
          },
        });
      } else if (body.isDaily && body.guestToken) {
        await deps.prisma.connectionChallengeSolve.create({
          data: {
            puzzleDate,
            userId: null,
            guestToken: body.guestToken,
            startPersonId: body.startPersonId,
            endPersonId: body.endPersonId,
            hopsUsed: body.hopsUsed,
            optimalHops: body.optimalHops,
            pathTitleIds: body.pathTitleIds,
          },
        });
      }

      res.status(200).json({
        saved: true,
        isOptimal: body.hopsUsed <= body.optimalHops,
        passportBadgeUnlocked: Boolean(userId),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
