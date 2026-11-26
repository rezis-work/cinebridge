export interface SyncJobDto {
  id: string;
  providerId: string;
  jobType: string;
  status: "RUNNING" | "COMPLETED" | "FAILED" | string;
  checkpoint?: string | null;
  itemsProcessed: number;
  itemsCreated: number;
  itemsUpdated: number;
  duplicatesSkipped?: number;
  reviewsQueued?: number;
  startedAt?: string;
  finishedAt?: string | null;
  errorMessage?: string | null;
  createdAt?: string;
}

export interface ProviderHealthDto {
  providerId: string;
  displayName: string;
  capability: string;
  circuitState: string;
  commercialAllowed: boolean;
  licensePolicy: string;
  dailyRequests: number;
  dailyQuotaLimit: number;
}

export interface ProviderOverviewDto {
  health: ProviderHealthDto[];
  recentJobs: SyncJobDto[];
}

export interface CatalogStatsDto {
  totalTitles: number;
  moviesCount: number;
  seriesCount: number;
  titlesWithCredits: number;
  peopleCount: number;
  vectorsIndexed: number;
}

export interface MergeReviewDto {
  id: string;
  provider: string;
  externalId: string;
  incomingTitle: string;
  incomingYear: number | null;
  confidenceScore: number;
  reason: string;
}

export interface ModerationReportDto {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: string;
  appealNote: string | null;
  createdAt: string;
}

export interface CommercialReadinessDto {
  commercialModeActive: boolean;
  readyForCommercialLaunch: boolean;
  blockedProviderIds: string[];
  providers: Array<{
    providerId: string;
    displayName: string;
    licensePolicy: string;
    commercialAllowed: boolean;
  }>;
}

export interface ParsedCheckpointMetrics {
  slice?: string;
  movies?: string;
  series?: string;
  credits?: number;
  episodes?: number;
  vectors?: number;
  catalogTotal?: number;
  duration?: string;
}

export function parseCheckpointStats(checkpoint?: string | null): ParsedCheckpointMetrics | null {
  if (!checkpoint || !checkpoint.includes("·")) return null;
  const result: ParsedCheckpointMetrics = {};
  const parts = checkpoint.split("·").map((p) => p.trim());
  for (const part of parts) {
    if (part.startsWith("slice#")) result.slice = part.replace("slice#", "Slice #");
    else if (part.startsWith("movies:")) result.movies = part.replace("movies:", "");
    else if (part.startsWith("series:")) result.series = part.replace("series:", "");
    else if (part.startsWith("credits:")) result.credits = Number(part.replace("credits:", ""));
    else if (part.startsWith("episodes:")) result.episodes = Number(part.replace("episodes:", ""));
    else if (part.startsWith("vectors:")) result.vectors = Number(part.replace("vectors:", ""));
    else if (part.startsWith("catalog:")) result.catalogTotal = Number(part.replace("catalog:", ""));
    else if (part.endsWith("s") && /^\d+(\.\d+)?s$/.test(part)) result.duration = part;
  }
  return Object.keys(result).length > 0 ? result : null;
}

export function formatDurationMs(startedAt?: string, finishedAt?: string | null): string | null {
  if (!startedAt || !finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function describeJobType(providerId: string, jobType: string): {
  title: string;
  summary: string;
  triggerLabel: string;
} {
  if (jobType.includes("freshness")) {
    return {
      title: "Freshness Catalog Sync",
      summary:
        "Fetches TMDB now playing, upcoming, trending movies & TV on-the-air, 5-day TVmaze episode schedule, backfills missing actors/directors, and embeds new titles into Upstash Vector.",
      triggerLabel: jobType.startsWith("admin:") ? "Admin Trigger" : "12h Worker Schedule",
    };
  }
  if (jobType.includes("deep")) {
    return {
      title: "Deep Catalog Expansion",
      summary:
        "Expands the catalog by ingesting a rotating decade / world cinema slice (2020s, 2010s, 90s, classics, Georgian cinema, animation & docs) with full cast & Upstash Vector embeddings.",
      triggerLabel: jobType.startsWith("admin:") ? "Admin Trigger" : "Weekly Schedule",
    };
  }
  if (providerId === "tmdb") {
    return {
      title: "Quick TMDB Trending Sync",
      summary: "Pulls the latest TMDB weekly trending movies into the canonical catalog.",
      triggerLabel: "Manual Provider Tool",
    };
  }
  if (providerId === "tvmaze") {
    return {
      title: "Quick TVmaze Schedule Sync",
      summary: "Refreshes upcoming TV series episode air dates for the Release Calendar.",
      triggerLabel: "Manual Provider Tool",
    };
  }
  return {
    title: `${providerId} · ${jobType}`,
    summary: "Catalog synchronization job recorded in Postgres.",
    triggerLabel: "System Job",
  };
}

export const SYNC_PLAYBOOK = {
  freshness: {
    name: "Freshness Sync",
    cadence: "Auto-runs every 12 hours",
    eta: "~20–35 seconds",
    dbImpact: "Gentle (sequential writes)",
    whatItDoes: [
      "Pulls TMDB Now Playing, Upcoming, Trending movies (up to 20 detailed titles) & TV On-the-Air (10 series) with full cast, portraits & directors.",
      "Syncs the next 5 days of real TV episode air dates from TVmaze so /calendar & Countdown Spotlight stay fresh.",
      "Backfills full cast, directors & runtime for 15 older catalog movies that don't have credits yet.",
      "Incrementally embeds up to 60 newly added/enriched titles into Upstash Vector (SHA-256 deduplicated).",
    ],
  },
  deep: {
    name: "Deep Expansion Sync",
    cadence: "Auto-runs every 7 days",
    eta: "~30–50 seconds",
    dbImpact: "Gentle (sequential writes)",
    whatItDoes: [
      "Rotates weekly through 8 curated discovery slices: 2020s, 2010s, 2000s, 90s, 70s–80s classics, Georgian (ka) cinema, World arthouse & Documentaries/Animation.",
      "Adds up to 30 movies & 10 series per run with full 15-actor cast, character names, portraits & directors.",
      "Backfills 20 existing titles missing cast credits.",
      "Embeds up to 80 newly added titles into Upstash Vector for the LangGraph AI Companion.",
    ],
  },
} as const;
