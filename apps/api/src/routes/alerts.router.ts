import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

export interface AlertSettings {
  releaseRadar: boolean;
  friendFiveStar: boolean;
  clubOuting: boolean;
  tasteTwin: boolean;
  pushEnabled: boolean;
}

const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  releaseRadar: true,
  friendFiveStar: true,
  clubOuting: true,
  tasteTwin: true,
  pushEnabled: false,
};

function parseAlertSettings(raw: unknown): AlertSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_ALERT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    releaseRadar: typeof obj.releaseRadar === "boolean" ? obj.releaseRadar : true,
    friendFiveStar: typeof obj.friendFiveStar === "boolean" ? obj.friendFiveStar : true,
    clubOuting: typeof obj.clubOuting === "boolean" ? obj.clubOuting : true,
    tasteTwin: typeof obj.tasteTwin === "boolean" ? obj.tasteTwin : true,
    pushEnabled: typeof obj.pushEnabled === "boolean" ? obj.pushEnabled : false,
  };
}

const UpdateAlertSettingsSchema = z.object({
  releaseRadar: z.boolean().optional(),
  friendFiveStar: z.boolean().optional(),
  clubOuting: z.boolean().optional(),
  tasteTwin: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
});

const PushSubscribeSchema = z.object({
  endpoint: z.string().min(10).max(2048),
  keys: z
    .object({
      p256dh: z.string().min(1).max(512).default("local-pwa-sw"),
      auth: z.string().min(1).max(512).default("local-pwa-sw"),
    })
    .default({ p256dh: "local-pwa-sw", auth: "local-pwa-sw" }),
});

export interface AlertsRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createAlertsRouter(deps: AlertsRouterDeps): Router {
  const router = Router();

  router.get("/v1/alerts/center", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ALERTS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const userId = req.principal!.userId;
      const now = new Date();
      const windowStart = new Date(now.getTime() - 21 * 24 * 60 * 60 * 1000);
      const windowEnd = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

      const [pref, subCount, dbNotifications, watchLaterEntries, follows, clubOutings] =
        await Promise.all([
          deps.prisma.preference.findUnique({
            where: { userId },
            select: { alertSettings: true, countryCode: true },
          }),
          deps.prisma.pushSubscriptionRecord.count({ where: { userId } }),
          deps.prisma.notification.findMany({
            where: { recipientUserId: userId },
            orderBy: { createdAt: "desc" },
            take: 15,
          }),
          deps.prisma.watchEntry.findMany({
            where: { userId, status: "WATCH_LATER" },
            include: {
              title: {
                include: {
                  mediaAssets: {
                    where: { kind: "POSTER" },
                    take: 1,
                  },
                },
              },
            },
            orderBy: { updatedAt: "desc" },
            take: 60,
          }),
          deps.prisma.follow.findMany({
            where: { followerId: userId },
            select: { followingId: true },
          }),
          deps.prisma.outing.findMany({
            where: {
              members: { some: { userId } },
              status: { in: ["PLANNING", "CONFIRMED"] },
            },
            include: {
              title: { select: { id: true, canonicalTitle: true } },
              _count: { select: { members: true } },
            },
            orderBy: { updatedAt: "desc" },
            take: 4,
          }),
        ]);

      const settings = parseAlertSettings(pref?.alertSettings);

      // 1. Release Radar: Watchlisted titles releasing soon or recently hit theaters
      const watchlistRadar = watchLaterEntries
        .filter((w) => {
          const rd = w.title.releaseDate;
          if (rd && rd >= windowStart && rd <= windowEnd) return true;
          if (w.title.releaseYear && w.title.releaseYear >= now.getUTCFullYear()) return true;
          return false;
        })
        .slice(0, 6)
        .map((w) => {
          const rd = w.title.releaseDate;
          const daysDiff = rd
            ? Math.ceil((rd.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
            : null;
          let badge = "On Your Radar";
          if (daysDiff !== null) {
            if (daysDiff <= 0 && daysDiff >= -14) badge = "In Theaters Now";
            else if (daysDiff > 0 && daysDiff <= 7) badge = `Hits Theaters in ${daysDiff}d`;
            else if (daysDiff > 7) badge = `Premieres in ${daysDiff}d`;
          } else if (w.title.releaseYear && w.title.releaseYear >= now.getUTCFullYear()) {
            badge = `${w.title.releaseYear} Release`;
          }
          return {
            titleId: w.title.id,
            canonicalTitle: w.title.canonicalTitle,
            releaseYear: w.title.releaseYear,
            releaseDate: rd ? rd.toISOString() : null,
            posterUrl: w.title.mediaAssets[0]?.sourceUrl ?? null,
            badge,
            source: "WATCHLIST" as const,
          };
        });

      // If user has fewer than 3 watchlisted upcoming titles, supplement with upcoming catalog releases
      const releaseRadar = [...watchlistRadar];
      if (releaseRadar.length < 3) {
        const existingIds = new Set(releaseRadar.map((r) => r.titleId));
        const upcomingCatalog = await deps.prisma.title.findMany({
          where: {
            isTombstoned: false,
            id: { notIn: Array.from(existingIds) },
            OR: [
              { releaseDate: { gte: windowStart, lte: windowEnd } },
              { releaseYear: { gte: now.getUTCFullYear() } },
            ],
          },
          include: {
            mediaAssets: {
              where: { kind: "POSTER" },
              take: 1,
            },
          },
          orderBy: { popularityScore: "desc" },
          take: 4,
        });
        for (const t of upcomingCatalog) {
          if (releaseRadar.length >= 5) break;
          releaseRadar.push({
            titleId: t.id,
            canonicalTitle: t.canonicalTitle,
            releaseYear: t.releaseYear,
            releaseDate: t.releaseDate ? t.releaseDate.toISOString() : null,
            posterUrl: t.mediaAssets[0]?.sourceUrl ?? null,
            badge: t.releaseDate && t.releaseDate <= now ? "In Theaters This Week" : "Upcoming Premiere",
            source: "WATCHLIST" as const,
          });
        }
      }

      // 2. Live Alerts Feed combining DB notifications + Friend 5-star reviews + Club Outings
      interface AlertFeedItem {
        id: string;
        category: "RELEASE_RADAR" | "FIVE_STAR" | "CLUB_OUTING" | "TASTE_TWIN" | "SOCIAL";
        title: string;
        message: string;
        href: string;
        createdAt: string;
        unread: boolean;
      }

      const alerts: AlertFeedItem[] = [];

      for (const n of dbNotifications) {
        alerts.push({
          id: n.id,
          category: "SOCIAL",
          title: n.kind.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
          message: n.message,
          href: n.targetType === "TITLE" && n.targetId ? `/titles/${n.targetId}` : "/feed",
          createdAt: n.createdAt.toISOString(),
          unread: n.readAt === null,
        });
      }

      // Friend 5-star alerts
      const followedIds = follows.map((f) => f.followingId);
      if (settings.friendFiveStar && followedIds.length > 0) {
        const friendFiveStars = await deps.prisma.rating.findMany({
          where: {
            userId: { in: followedIds },
            score: { gte: 4.5 },
            updatedAt: { gte: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000) },
          },
          include: {
            title: { select: { id: true, canonicalTitle: true } },
            user: {
              select: {
                profile: { select: { username: true, displayName: true } },
              },
            },
          },
          orderBy: { updatedAt: "desc" },
          take: 4,
        });

        for (const r of friendFiveStars) {
          const name = r.user.profile?.displayName ?? "A friend";
          const handle = r.user.profile?.username ? `@${r.user.profile.username}` : "";
          alerts.push({
            id: `fivestar-${r.id}`,
            category: "FIVE_STAR",
            title: `${r.score}★ Rave from ${name}`,
            message: `${name} ${handle} rated ${r.title.canonicalTitle} ${r.score}★!`,
            href: `/titles/${r.title.id}`,
            createdAt: r.updatedAt.toISOString(),
            unread: false,
          });
        }
      }

      // Active Club Watch-Along Outing alerts
      if (settings.clubOuting) {
        for (const o of clubOutings) {
          alerts.push({
            id: `outing-${o.id}`,
            category: "CLUB_OUTING",
            title: "Watch-Along Outing Active",
            message: `${o.title?.canonicalTitle ?? o.name} · ${o._count.members} cinephiles in the room`,
            href: `/outings`,
            createdAt: o.updatedAt.toISOString(),
            unread: false,
          });
        }
      }

      // Release Radar alert card for top watchlisted upcoming title
      if (settings.releaseRadar && watchlistRadar[0]) {
        const topRadar = watchlistRadar[0];
        alerts.unshift({
          id: `radar-${topRadar.titleId}`,
          category: "RELEASE_RADAR",
          title: `Release Radar · ${topRadar.badge}`,
          message: `${topRadar.canonicalTitle} from your Watchlist is on the theatrical radar!`,
          href: `/titles/${topRadar.titleId}`,
          createdAt: now.toISOString(),
          unread: false,
        });
      }

      const unreadCount = dbNotifications.filter((n) => n.readAt === null).length;

      res.status(200).json({
        settings,
        pushSubscribed: subCount > 0 || settings.pushEnabled,
        subscriptionCount: subCount,
        countryCode: pref?.countryCode ?? "US",
        releaseRadar,
        alerts: alerts.slice(0, 15),
        unreadCount,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/alerts/settings", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ALERTS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const patch = UpdateAlertSettingsSchema.parse(req.body);
      const userId = req.principal!.userId;

      const existing = await deps.prisma.preference.findUnique({
        where: { userId },
        select: { alertSettings: true },
      });
      const current = parseAlertSettings(existing?.alertSettings);
      const merged: AlertSettings = {
        ...current,
        ...patch,
      };

      await deps.prisma.preference.upsert({
        where: { userId },
        update: {
          alertSettings: merged as unknown as object,
        },
        create: {
          userId,
          alertSettings: merged as unknown as object,
        },
      });

      res.status(200).json({ settings: merged });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/alerts/push/subscribe", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ALERTS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = PushSubscribeSchema.parse(req.body);
      const userId = req.principal!.userId;
      const ua = req.headers["user-agent"]?.slice(0, 500) ?? null;

      await deps.prisma.pushSubscriptionRecord.upsert({
        where: { endpoint: body.endpoint },
        update: {
          userId,
          p256dh: body.keys.p256dh,
          auth: body.keys.auth,
          userAgent: ua,
        },
        create: {
          userId,
          endpoint: body.endpoint,
          p256dh: body.keys.p256dh,
          auth: body.keys.auth,
          userAgent: ua,
        },
      });

      const existing = await deps.prisma.preference.findUnique({
        where: { userId },
        select: { alertSettings: true },
      });
      const merged = { ...parseAlertSettings(existing?.alertSettings), pushEnabled: true };
      await deps.prisma.preference.upsert({
        where: { userId },
        update: { alertSettings: merged as unknown as object },
        create: { userId, alertSettings: merged as unknown as object },
      });

      res.status(200).json({ subscribed: true, settings: merged });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/alerts/push/subscribe", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ALERTS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const userId = req.principal!.userId;
      await deps.prisma.pushSubscriptionRecord.deleteMany({ where: { userId } });

      const existing = await deps.prisma.preference.findUnique({
        where: { userId },
        select: { alertSettings: true },
      });
      const merged = { ...parseAlertSettings(existing?.alertSettings), pushEnabled: false };
      await deps.prisma.preference.upsert({
        where: { userId },
        update: { alertSettings: merged as unknown as object },
        create: { userId, alertSettings: merged as unknown as object },
      });

      res.status(200).json({ subscribed: false, settings: merged });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/alerts/mark-read", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ALERTS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }
      await deps.prisma.notification.updateMany({
        where: { recipientUserId: req.principal!.userId, readAt: null },
        data: { readAt: new Date() },
      });
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/alerts/test-notification", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ALERTS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const userId = req.principal!.userId;
      const created = await deps.prisma.notification.create({
        data: {
          recipientUserId: userId,
          kind: "VISIT_INVITE",
          targetType: "RADAR",
          message:
            "Release Radar & PWA Push is active! You'll get live alerts for watchlisted premieres, 5★ friend reviews, and 90%+ Taste Twins.",
        },
      });

      res.status(200).json({
        notificationId: created.id,
        title: "CineBridge Release Radar 🎬",
        body: created.message,
        url: "/library",
        tag: "cinebridge-test-push",
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
