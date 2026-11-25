import "reflect-metadata";
import type {
  NormalizedCreditInput,
  NormalizedMediaInput,
  NormalizedReleaseInput,
  NormalizedTitleInput,
} from "@cinebridge/application";
import { createPrismaClient, PrismaCatalogRepository } from "./index.js";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w780";
const TMDB_ATTRIBUTION =
  "This product uses the TMDB API but is not endorsed or certified by TMDB.";
const TVMAZE_ATTRIBUTION = "TV metadata provided by TVmaze (CC BY-SA 4.0).";

const TMDB_GENRE_MAP: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
};

interface TmdbMoviePayload {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string | null;
  release_date?: string | null;
  runtime?: number | null;
  status?: string | null;
  original_language?: string | null;
  origin_country?: string[];
  production_countries?: Array<{ iso_3166_1: string }>;
  popularity?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null };
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      known_for_department?: string;
      profile_path?: string | null;
      character?: string;
      order?: number;
    }>;
    crew?: Array<{
      id: number;
      name: string;
      known_for_department?: string;
      profile_path?: string | null;
      department?: string;
      job?: string;
    }>;
  };
  release_dates?: {
    results?: Array<{
      iso_3166_1: string;
      release_dates: Array<{
        certification?: string;
        release_date?: string;
        type?: number;
      }>;
    }>;
  };
}

interface TvMazeShowPayload {
  id: number;
  url?: string;
  name: string;
  language?: string | null;
  genres?: string[];
  status?: string | null;
  averageRuntime?: number | null;
  runtime?: number | null;
  premiered?: string | null;
  weight?: number;
  summary?: string | null;
  image?: { medium?: string; original?: string } | null;
  network?: { name?: string; country?: { code?: string } } | null;
  webChannel?: { name?: string; country?: { code?: string } | null } | null;
  externals?: {
    imdb?: string | null;
    thetvdb?: number | null;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtml(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

async function fetchJsonWithRetry<T>(url: string, retries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(12_000),
      });
      if (res.status === 429) {
        await sleep(1000 * attempt);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url.replace(/api_key=[^&]+/, "api_key=***")}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await sleep(400 * attempt);
      }
    }
  }
  throw lastError;
}

function normalizeTmdbMovie(raw: TmdbMoviePayload): NormalizedTitleInput {
  const releaseDate = raw.release_date ? new Date(`${raw.release_date}T00:00:00.000Z`) : null;
  const validReleaseDate =
    releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : null;
  const releaseYear = validReleaseDate ? validReleaseDate.getUTCFullYear() : null;

  const genres = raw.genres
    ? raw.genres.map((g) => g.name)
    : (raw.genre_ids ?? []).map((id) => TMDB_GENRE_MAP[id]).filter((g): g is string => Boolean(g));

  const mediaAssets: NormalizedMediaInput[] = [];
  if (raw.poster_path) {
    mediaAssets.push({
      kind: "POSTER",
      sourceUrl: `${TMDB_IMAGE_BASE}${raw.poster_path}`,
      redistributable: false,
    });
  }
  if (raw.backdrop_path) {
    mediaAssets.push({
      kind: "BACKDROP",
      sourceUrl: `${TMDB_IMAGE_BASE}${raw.backdrop_path}`,
      redistributable: false,
    });
  }

  const crosswalkIds: Array<{ provider: string; externalId: string }> = [
    { provider: "tmdb", externalId: String(raw.id) },
  ];
  const imdbId = raw.imdb_id ?? raw.external_ids?.imdb_id;
  if (imdbId) {
    crosswalkIds.push({ provider: "imdb", externalId: imdbId });
  }

  const credits: NormalizedCreditInput[] = [];
  for (const cast of (raw.credits?.cast ?? []).slice(0, 12)) {
    credits.push({
      personExternalId: String(cast.id),
      canonicalName: cast.name,
      knownForDepartment: cast.known_for_department ?? "Acting",
      profileImageUrl: cast.profile_path ? `${TMDB_IMAGE_BASE}${cast.profile_path}` : null,
      department: "Acting",
      roleName: "Actor",
      characterName: cast.character ?? null,
      billingOrder: cast.order ?? credits.length,
    });
  }
  for (const crew of (raw.credits?.crew ?? [])
    .filter((c) => c.job === "Director" || c.job === "Writer" || c.job === "Screenplay")
    .slice(0, 6)) {
    credits.push({
      personExternalId: String(crew.id),
      canonicalName: crew.name,
      knownForDepartment: crew.known_for_department ?? crew.department ?? "Directing",
      profileImageUrl: crew.profile_path ? `${TMDB_IMAGE_BASE}${crew.profile_path}` : null,
      department: crew.department ?? "Directing",
      roleName: crew.job ?? "Crew",
      characterName: null,
      billingOrder: 100 + credits.length,
    });
  }

  const releases: NormalizedReleaseInput[] = [];
  for (const country of (raw.release_dates?.results ?? []).slice(0, 6)) {
    for (const rel of country.release_dates.slice(0, 1)) {
      const dt = rel.release_date ? new Date(rel.release_date) : null;
      releases.push({
        countryCode: country.iso_3166_1.toUpperCase(),
        releaseDate: dt && !Number.isNaN(dt.getTime()) ? dt : null,
        certification: rel.certification || null,
        releaseType: rel.type === 3 ? "THEATRICAL" : rel.type === 4 ? "DIGITAL" : "GENERAL",
      });
    }
  }

  const countries =
    raw.origin_country && raw.origin_country.length > 0
      ? raw.origin_country
      : (raw.production_countries ?? []).map((c) => c.iso_3166_1);

  return {
    provider: "tmdb",
    externalId: String(raw.id),
    rawUrl: `https://www.themoviedb.org/movie/${raw.id}`,
    type: "MOVIE",
    canonicalTitle: (raw.title ?? raw.original_title ?? `TMDB Movie ${raw.id}`).trim(),
    originalTitle: raw.original_title?.trim() ?? null,
    overview: raw.overview?.trim() || null,
    releaseYear,
    releaseDate: validReleaseDate,
    runtimeMinutes: raw.runtime ?? null,
    status: raw.status ?? "Released",
    originalLanguage: raw.original_language ?? null,
    originCountries: countries.map((c) => c.toUpperCase()),
    aliases: [],
    popularityScore: raw.popularity ?? 0,
    genres,
    crosswalkIds,
    mediaAssets,
    credits,
    releases,
    seasons: [],
    licensePolicy: "NON_COMMERCIAL_ATTRIBUTION",
    attributionText: TMDB_ATTRIBUTION,
    redistributableFields: [],
  };
}

function normalizeTvMazeShow(raw: TvMazeShowPayload): NormalizedTitleInput {
  const releaseDate = raw.premiered ? new Date(`${raw.premiered}T00:00:00.000Z`) : null;
  const validReleaseDate =
    releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : null;
  const releaseYear = validReleaseDate ? validReleaseDate.getUTCFullYear() : null;

  const mediaAssets: NormalizedMediaInput[] = [];
  const posterUrl = raw.image?.original ?? raw.image?.medium ?? null;
  if (posterUrl) {
    mediaAssets.push({
      kind: "POSTER",
      sourceUrl: posterUrl,
      redistributable: false,
    });
  }

  const crosswalkIds: Array<{ provider: string; externalId: string }> = [
    { provider: "tvmaze", externalId: String(raw.id) },
  ];
  if (raw.externals?.imdb) {
    crosswalkIds.push({ provider: "imdb", externalId: raw.externals.imdb });
  }
  if (raw.externals?.thetvdb) {
    crosswalkIds.push({ provider: "tvdb", externalId: String(raw.externals.thetvdb) });
  }

  const countryCode = raw.network?.country?.code ?? raw.webChannel?.country?.code ?? null;
  const networkName = raw.network?.name ?? raw.webChannel?.name ?? null;

  return {
    provider: "tvmaze",
    externalId: String(raw.id),
    rawUrl: raw.url ?? `https://www.tvmaze.com/shows/${raw.id}`,
    type: "SERIES",
    canonicalTitle: raw.name.trim(),
    originalTitle: raw.name.trim(),
    overview: stripHtml(raw.summary),
    releaseYear,
    releaseDate: validReleaseDate,
    runtimeMinutes: raw.averageRuntime ?? raw.runtime ?? null,
    status: raw.status ?? null,
    originalLanguage: raw.language ? raw.language.slice(0, 2).toLowerCase() : null,
    originCountries: countryCode ? [countryCode.toUpperCase()] : [],
    aliases: [],
    popularityScore: raw.weight ?? 0,
    seriesStatus: raw.status ?? null,
    networkName,
    genres: raw.genres ?? [],
    crosswalkIds,
    mediaAssets,
    credits: [],
    releases: [],
    seasons: [],
    licensePolicy: "CC_BY_SA_ATTRIBUTION",
    attributionText: TVMAZE_ATTRIBUTION,
    redistributableFields: [],
  };
}

async function importTmdbMovies(
  catalogRepo: PrismaCatalogRepository,
  apiKey: string,
  baseUrl: string,
  popularPages: number,
  topRatedPages: number,
  detailEnrichCount: number,
): Promise<{ created: number; updated: number; totalFetched: number }> {
  const uniqueMovies = new Map<number, TmdbMoviePayload>();

  const endpoints: Array<{ path: string; pages: number }> = [
    { path: "/trending/movie/week", pages: 3 },
    { path: "/movie/popular", pages: popularPages },
    { path: "/movie/top_rated", pages: topRatedPages },
    { path: "/movie/now_playing", pages: 3 },
    { path: "/movie/upcoming", pages: 2 },
  ];

  for (const ep of endpoints) {
    for (let page = 1; page <= ep.pages; page += 1) {
      const url = `${baseUrl}${ep.path}?api_key=${encodeURIComponent(apiKey)}&language=en-US&page=${page}`;
      const data = await fetchJsonWithRetry<{ results?: TmdbMoviePayload[] }>(url);
      for (const movie of data.results ?? []) {
        if (movie.id && movie.title) {
          const existing = uniqueMovies.get(movie.id);
          if (!existing || (movie.popularity ?? 0) > (existing.popularity ?? 0)) {
            uniqueMovies.set(movie.id, movie);
          }
        }
      }
      await sleep(80);
    }
  }

  // Enrich top N movies with runtime, credits, certifications, and IMDb IDs
  const sortedByPopularity = [...uniqueMovies.values()].sort(
    (a, b) => (b.popularity ?? 0) - (a.popularity ?? 0),
  );
  const toEnrich = sortedByPopularity.slice(0, detailEnrichCount);

  for (const summary of toEnrich) {
    try {
      const detailUrl = `${baseUrl}/movie/${summary.id}?api_key=${encodeURIComponent(apiKey)}&language=en-US&append_to_response=credits,release_dates,external_ids`;
      const detail = await fetchJsonWithRetry<TmdbMoviePayload>(detailUrl);
      uniqueMovies.set(summary.id, detail);
      await sleep(80);
    } catch (err) {
      console.warn(`Skipped TMDB detail enrich for ${summary.id}:`, err instanceof Error ? err.message : err);
    }
  }

  let created = 0;
  let updated = 0;
  const now = new Date();

  for (const movie of uniqueMovies.values()) {
    const normalized = normalizeTmdbMovie(movie);
    const existingId = await catalogRepo.findTitleIdByExternalId("tmdb", normalized.externalId);
    const res = await catalogRepo.upsertCanonicalTitle(normalized, existingId, now);
    if (res.action === "created") created += 1;
    else updated += 1;
  }

  return { created, updated, totalFetched: uniqueMovies.size };
}

async function importTvMazeShows(
  catalogRepo: PrismaCatalogRepository,
  baseUrl: string,
  pageCount: number,
): Promise<{ created: number; updated: number; totalFetched: number }> {
  const uniqueShows = new Map<number, TvMazeShowPayload>();

  for (let page = 0; page < pageCount; page += 1) {
    const url = `${baseUrl}/shows?page=${page}`;
    const shows = await fetchJsonWithRetry<TvMazeShowPayload[]>(url);
    for (const show of shows ?? []) {
      if (show.id && show.name && show.image) {
        uniqueShows.set(show.id, show);
      }
    }
    await sleep(150);
  }

  let created = 0;
  let updated = 0;
  const now = new Date();

  for (const show of uniqueShows.values()) {
    const normalized = normalizeTvMazeShow(show);
    const existingId = await catalogRepo.findTitleIdByExternalId("tvmaze", normalized.externalId);
    const res = await catalogRepo.upsertCanonicalTitle(normalized, existingId, now);
    if (res.action === "created") created += 1;
    else updated += 1;
  }

  return { created, updated, totalFetched: uniqueShows.size };
}

async function main() {
  const databaseUrl =
    process.env.DATABASE_URL ??
    "postgresql://cinebridge:cinebridge_dev@localhost:5433/cinebridge?schema=public";
  const tmdbApiKey = process.env.TMDB_API_KEY?.trim() ?? "";
  const tmdbBaseUrl = (process.env.TMDB_API_BASE_URL ?? "https://api.themoviedb.org/3").replace(
    /\/$/,
    "",
  );
  const tvmazeBaseUrl = (process.env.TVMAZE_API_BASE_URL ?? "https://api.tvmaze.com").replace(
    /\/$/,
    "",
  );

  const popularPages = Number(process.env.TMDB_POPULAR_PAGES ?? "12");
  const topRatedPages = Number(process.env.TMDB_TOP_RATED_PAGES ?? "12");
  const detailEnrichCount = Number(process.env.TMDB_DETAIL_ENRICH_COUNT ?? "40");
  const tvmazePages = Number(process.env.TVMAZE_PAGES ?? "2");

  const prisma = createPrismaClient(databaseUrl);
  await prisma.$connect();
  const catalogRepo = new PrismaCatalogRepository(prisma);

  try {
    if (tmdbApiKey) {
      console.log(
        `Importing TMDB movies (popular=${popularPages}p, top_rated=${topRatedPages}p, enrich=${detailEnrichCount})...`,
      );
      const tmdbResult = await importTmdbMovies(
        catalogRepo,
        tmdbApiKey,
        tmdbBaseUrl,
        popularPages,
        topRatedPages,
        detailEnrichCount,
      );
      console.log("TMDB import complete:", tmdbResult);
    } else {
      console.log("Skipping TMDB import: TMDB_API_KEY is not set.");
    }

    if (tvmazePages > 0) {
      console.log(`Importing TVmaze series (${tvmazePages} pages)...`);
      const tvResult = await importTvMazeShows(catalogRepo, tvmazeBaseUrl, tvmazePages);
      console.log("TVmaze import complete:", tvResult);
    }

    const totalTitles = await prisma.title.count();
    const movieCount = await prisma.title.count({ where: { type: "MOVIE" } });
    const seriesCount = await prisma.title.count({ where: { type: "SERIES" } });
    console.log(
      `Catalog ready: ${totalTitles} total titles (${movieCount} movies, ${seriesCount} series).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
