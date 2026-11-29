import { apiRequest } from "./api-client";

export interface StreamingServiceOption {
  key: string;
  name: string;
  shortName: string;
  badgeColor: string;
  activeCard: string;
  dotColor: string;
}

export const STREAMING_SERVICES: readonly StreamingServiceOption[] = [
  {
    key: "netflix",
    name: "Netflix",
    shortName: "Netflix",
    badgeColor: "border-red-500/45 bg-red-500/15 text-red-200",
    activeCard: "border-red-500/60 bg-red-500/15 ring-1 ring-red-500/35",
    dotColor: "bg-red-500",
  },
  {
    key: "max",
    name: "Max",
    shortName: "Max",
    badgeColor: "border-indigo-400/45 bg-indigo-500/15 text-indigo-200",
    activeCard: "border-indigo-400/60 bg-indigo-500/15 ring-1 ring-indigo-400/35",
    dotColor: "bg-indigo-400",
  },
  {
    key: "disney_plus",
    name: "Disney+",
    shortName: "Disney+",
    badgeColor: "border-sky-400/45 bg-sky-500/15 text-sky-200",
    activeCard: "border-sky-400/60 bg-sky-500/15 ring-1 ring-sky-400/35",
    dotColor: "bg-sky-400",
  },
  {
    key: "prime_video",
    name: "Prime Video",
    shortName: "Prime",
    badgeColor: "border-cyan-400/45 bg-cyan-500/15 text-cyan-200",
    activeCard: "border-cyan-400/60 bg-cyan-500/15 ring-1 ring-cyan-400/35",
    dotColor: "bg-cyan-400",
  },
  {
    key: "apple_tv_plus",
    name: "Apple TV+",
    shortName: "Apple TV+",
    badgeColor: "border-slate-300/40 bg-white/10 text-slate-100",
    activeCard: "border-slate-300/55 bg-white/12 ring-1 ring-white/25",
    dotColor: "bg-slate-200",
  },
  {
    key: "hulu",
    name: "Hulu",
    shortName: "Hulu",
    badgeColor: "border-emerald-400/45 bg-emerald-500/15 text-emerald-200",
    activeCard: "border-emerald-400/60 bg-emerald-500/15 ring-1 ring-emerald-400/35",
    dotColor: "bg-emerald-400",
  },
  {
    key: "paramount_plus",
    name: "Paramount+",
    shortName: "Paramount+",
    badgeColor: "border-blue-400/45 bg-blue-500/15 text-blue-200",
    activeCard: "border-blue-400/60 bg-blue-500/15 ring-1 ring-blue-400/35",
    dotColor: "bg-blue-400",
  },
  {
    key: "peacock",
    name: "Peacock",
    shortName: "Peacock",
    badgeColor: "border-amber-400/45 bg-amber-500/15 text-amber-200",
    activeCard: "border-amber-400/60 bg-amber-500/15 ring-1 ring-amber-400/35",
    dotColor: "bg-amber-400",
  },
  {
    key: "mubi",
    name: "MUBI",
    shortName: "MUBI",
    badgeColor: "border-violet-400/45 bg-violet-500/15 text-violet-200",
    activeCard: "border-violet-400/60 bg-violet-500/15 ring-1 ring-violet-400/35",
    dotColor: "bg-violet-400",
  },
  {
    key: "crunchyroll",
    name: "Crunchyroll",
    shortName: "Crunchyroll",
    badgeColor: "border-orange-400/45 bg-orange-500/15 text-orange-200",
    activeCard: "border-orange-400/60 bg-orange-500/15 ring-1 ring-orange-400/35",
    dotColor: "bg-orange-400",
  },
] as const;

const SERVICE_BY_KEY = new Map(STREAMING_SERVICES.map((s) => [s.key, s]));

export function getServiceVisual(serviceKey: string): StreamingServiceOption | null {
  return SERVICE_BY_KEY.get(serviceKey.toLowerCase()) ?? null;
}

export interface WatchProviderBadgeItem {
  serviceKey: string;
  serviceName: string;
  logoUrl: string | null;
  deepLinkUrl: string;
  offerType?: string;
  matchesUserSubscription?: boolean;
}

export interface TitleWatchBadgesDto {
  stream: WatchProviderBadgeItem[];
  rent: WatchProviderBadgeItem[];
  buy: WatchProviderBadgeItem[];
  streamableOnMyApps: boolean;
  matchingServices: string[];
}

export interface BatchAvailabilityResponseDto {
  countryCode: string;
  userSelectedServices?: string[];
  byTitleId: Record<string, TitleWatchBadgesDto>;
}

export async function fetchBatchAvailability(params: {
  titleIds: string[];
  country: string;
  services?: string[];
  enrichMissing?: boolean;
  signal?: AbortSignal;
}): Promise<Record<string, TitleWatchBadgesDto>> {
  const unique = [...new Set(params.titleIds)].filter(Boolean).slice(0, 48);
  if (unique.length === 0) return {};

  const res = await apiRequest<BatchAvailabilityResponseDto>("/v1/catalog/availability/batch", {
    method: "POST",
    signal: params.signal,
    body: JSON.stringify({
      titleIds: unique,
      country: params.country && params.country.length === 2 ? params.country : "US",
      services: params.services && params.services.length > 0 ? params.services : undefined,
      enrichMissing: params.enrichMissing ?? true,
    }),
  });
  return res.byTitleId ?? {};
}
