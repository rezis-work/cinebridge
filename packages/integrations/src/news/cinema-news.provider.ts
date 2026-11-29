import type { FetchLike } from "../tmdb.provider.js";

export type CinemaNewsCategory =
  | "ALL"
  | "UPCOMING_MOVIES"
  | "ACTORS_CASTING"
  | "TRAILERS_FIRST_LOOK"
  | "INDUSTRY_AWARDS";

export interface CinemaNewsArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  imageUrl: string | null;
  source: string;
  category: Exclude<CinemaNewsCategory, "ALL">;
  publishedAt: string;
  tags: string[];
}

export interface UpcomingMovieRadarItem {
  tmdbId: number;
  localTitleId: string | null;
  title: string;
  overview: string;
  releaseDate: string | null;
  daysUntilRelease: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  popularity: number;
  voteAverage: number | null;
}

export interface TrendingActorBuzzItem {
  tmdbId: number;
  localPersonId: string | null;
  name: string;
  department: string;
  profileImageUrl: string | null;
  popularity: number;
  knownFor: Array<{
    tmdbId: number;
    title: string;
    mediaType: "MOVIE" | "SERIES";
    releaseYear: number | null;
    posterUrl: string | null;
  }>;
}

interface RssSourceDef {
  name: string;
  url: string;
  defaultCategory: Exclude<CinemaNewsCategory, "ALL">;
}

const CURATED_CINEMA_FEEDS: RssSourceDef[] = [
  {
    name: "Variety",
    url: "https://variety.com/v/film/feed/",
    defaultCategory: "UPCOMING_MOVIES",
  },
  {
    name: "Deadline",
    url: "https://deadline.com/feed/",
    defaultCategory: "ACTORS_CASTING",
  },
  {
    name: "SlashFilm",
    url: "https://www.slashfilm.com/feed/",
    defaultCategory: "UPCOMING_MOVIES",
  },
  {
    name: "Collider",
    url: "https://collider.com/feed/category/movie-news/",
    defaultCategory: "TRAILERS_FIRST_LOOK",
  },
  {
    name: "The Hollywood Reporter",
    url: "https://www.hollywoodreporter.com/c/movies/feed/",
    defaultCategory: "INDUSTRY_AWARDS",
  },
  {
    name: "IndieWire",
    url: "https://www.indiewire.com/c/film/feed/",
    defaultCategory: "INDUSTRY_AWARDS",
  },
];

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

const TMDB_IMG_W500 = "https://image.tmdb.org/t/p/w500";
const TMDB_IMG_W780 = "https://image.tmdb.org/t/p/w780";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripHtml(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = block.match(re);
  return match?.[1] ? match[1].trim() : "";
}

function extractAllTags(block: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) {
    const cleaned = stripHtml(m[1] ?? "");
    if (cleaned) out.push(cleaned);
  }
  return out;
}

function extractImageUrl(block: string): string | null {
  const patterns = [
    /<media:content[^>]+url=["'](https?:\/\/[^"']+)["'][^>]*>/i,
    /<media:thumbnail[^>]+url=["'](https?:\/\/[^"']+)["'][^>]*>/i,
    /<enclosure[^>]+url=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["'][^>]*>/i,
    /<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/i,
  ];
  for (const re of patterns) {
    const m = block.match(re);
    const candidate = m?.[1]?.replace(/&amp;/g, "&");
    if (candidate && !/pixel|tracker|1x1|gravatar|avatar/i.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

function classifyArticle(
  title: string,
  summary: string,
  tags: string[],
  fallback: Exclude<CinemaNewsCategory, "ALL">,
): Exclude<CinemaNewsCategory, "ALL"> {
  const hay = `${title} ${summary} ${tags.join(" ")}`.toLowerCase();
  if (/\b(trailer|teaser|first look|clip|sneak peek|poster reveal|official preview)\b/.test(hay)) {
    return "TRAILERS_FIRST_LOOK";
  }
  if (
    /\b(cast|casting|joins|to star|starring|actor|actress|director|filmmaker|interview|talks about|opens up|reunites|leads|plays|portray)\b/.test(
      hay,
    )
  ) {
    return "ACTORS_CASTING";
  }
  if (
    /\b(upcoming|release date|in theaters|sequel|reboot|remake|spin-off|spinoff|greenlit|production|filming|wraps|premiere|2026|2027|2028)\b/.test(
      hay,
    )
  ) {
    return "UPCOMING_MOVIES";
  }
  if (/\b(box office|oscar|academy award|golden globe|cannes|sundance|venice|bafta|emmy|studio|festival|grosses)\b/.test(hay)) {
    return "INDUSTRY_AWARDS";
  }
  return fallback;
}

function stableId(source: string, url: string, title: string): string {
  const raw = `${source}:${url || title}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `news-${Math.abs(hash).toString(36)}`;
}

function parseRssXml(
  xml: string,
  sourceName: string,
  defaultCategory: Exclude<CinemaNewsCategory, "ALL">,
  limit = 16,
): CinemaNewsArticle[] {
  const items: CinemaNewsArticle[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null && items.length < limit) {
    const block = match[1] ?? "";
    const rawTitle = extractTag(block, "title");
    const title = stripHtml(rawTitle);
    const rawLink = stripHtml(extractTag(block, "link"));
    if (!title || !rawLink || !/^https?:\/\//i.test(rawLink)) continue;

    // Extract source override for Google News items (<source url="...">Publisher</source>)
    const embeddedSource = stripHtml(extractTag(block, "source"));
    const publisher = embeddedSource || sourceName;

    // Clean trailing " - Publisher" from Google News titles
    const cleanTitle =
      embeddedSource && title.endsWith(` - ${embeddedSource}`)
        ? title.slice(0, -(` - ${embeddedSource}`.length)).trim()
        : title;

    const rawDesc = extractTag(block, "description") || extractTag(block, "content:encoded");
    let summary = stripHtml(rawDesc);
    if (summary.length > 260) {
      summary = `${summary.slice(0, 257).trimEnd()}...`;
    }
    if (!summary || summary.toLowerCase() === cleanTitle.toLowerCase()) {
      summary = `Latest cinema coverage from ${publisher}.`;
    }

    const rawDate = extractTag(block, "pubDate") || extractTag(block, "dc:date");
    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const tags = extractAllTags(block, "category").slice(0, 4);
    const imageUrl = extractImageUrl(block);
    const category = classifyArticle(cleanTitle, summary, tags, defaultCategory);

    items.push({
      id: stableId(publisher, rawLink, cleanTitle),
      title: cleanTitle,
      summary,
      url: rawLink,
      imageUrl,
      source: publisher,
      category,
      publishedAt,
      tags,
    });
  }

  return items;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

export interface CinemaNewsProviderOptions {
  tmdbApiKey?: string;
  tmdbBaseUrl?: string;
  fetchFn?: FetchLike;
  cacheTtlMs?: number;
}

export class CinemaNewsProvider {
  private readonly tmdbApiKey: string;
  private readonly tmdbBaseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly cacheTtlMs: number;

  private feedCache: CacheEntry<CinemaNewsArticle[]> | null = null;
  private upcomingCache = new Map<string, CacheEntry<UpcomingMovieRadarItem[]>>();
  private trendingActorsCache: CacheEntry<TrendingActorBuzzItem[]> | null = null;
  private searchCache = new Map<string, CacheEntry<CinemaNewsArticle[]>>();

  constructor(options: CinemaNewsProviderOptions = {}) {
    this.tmdbApiKey = options.tmdbApiKey ?? "";
    this.tmdbBaseUrl = (options.tmdbBaseUrl ?? "https://api.themoviedb.org/3").replace(/\/$/, "");
    this.fetchFn = options.fetchFn ?? fetch;
    this.cacheTtlMs = options.cacheTtlMs ?? 10 * 60 * 1000; // 10 min TTL
  }

  async getCuratedCinemaNews(): Promise<CinemaNewsArticle[]> {
    if (this.feedCache && Date.now() < this.feedCache.expiresAt) {
      return this.feedCache.data;
    }

    const settled = await Promise.allSettled(
      CURATED_CINEMA_FEEDS.map(async (feed) => {
        const res = await this.fetchFn(feed.url, {
          headers: {
            "User-Agent": "CineBridge/1.0 (+https://cinebridge-delta.vercel.app)",
            Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
          },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) return [] as CinemaNewsArticle[];
        const xml = await res.text();
        return parseRssXml(xml, feed.name, feed.defaultCategory, 14);
      }),
    );

    const all: CinemaNewsArticle[] = [];
    const seenTitleKeys = new Set<string>();
    for (const res of settled) {
      if (res.status !== "fulfilled") continue;
      for (const item of res.value) {
        const key = item.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim()
          .slice(0, 64);
        if (seenTitleKeys.has(key)) continue;
        seenTitleKeys.add(key);
        all.push(item);
      }
    }

    all.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    if (all.length > 0) {
      this.feedCache = { data: all, expiresAt: Date.now() + this.cacheTtlMs };
    }
    return all;
  }

  async searchEntityNews(
    query: string,
    kind: "all" | "actor" | "movie" = "all",
    limit = 12,
  ): Promise<CinemaNewsArticle[]> {
    const cleanQ = query.trim().slice(0, 100);
    if (cleanQ.length < 2) return [];

    const cacheKey = `${kind}:${cleanQ.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data.slice(0, limit);
    }

    // 1. Check curated cinema feeds first (these have rich thumbnails!)
    const curated = await this.getCuratedCinemaNews().catch(() => [] as CinemaNewsArticle[]);
    const qLower = cleanQ.toLowerCase();
    const curatedMatches = curated.filter(
      (a) =>
        a.title.toLowerCase().includes(qLower) ||
        a.summary.toLowerCase().includes(qLower) ||
        a.tags.some((t) => t.toLowerCase().includes(qLower)),
    );

    // 2. Fetch live Google News RSS scoped to film/cinema/actors
    const suffix =
      kind === "actor"
        ? "actor OR actress OR movie OR film OR casting"
        : kind === "movie"
          ? "movie OR film OR trailer OR release"
          : "movie OR film OR actor OR cinema";
    const googleUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      `"${cleanQ}" (${suffix})`,
    )}&hl=en-US&gl=US&ceid=US:en`;

    let googleItems: CinemaNewsArticle[] = [];
    try {
      const res = await this.fetchFn(googleUrl, {
        headers: { "User-Agent": "CineBridge/1.0 (+https://cinebridge-delta.vercel.app)" },
        signal: AbortSignal.timeout(5500),
      });
      if (res.ok) {
        const xml = await res.text();
        googleItems = parseRssXml(
          xml,
          "Cinema Press",
          kind === "actor" ? "ACTORS_CASTING" : "UPCOMING_MOVIES",
          limit + 4,
        );
      }
    } catch {
      googleItems = [];
    }

    const merged: CinemaNewsArticle[] = [];
    const seen = new Set<string>();
    for (const item of [...curatedMatches, ...googleItems]) {
      const key = item.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= limit) break;
    }

    // LRU cap at 100 cached searches
    if (this.searchCache.size >= 100) {
      const oldest = this.searchCache.keys().next().value;
      if (oldest) this.searchCache.delete(oldest);
    }
    this.searchCache.set(cacheKey, {
      data: merged,
      expiresAt: Date.now() + this.cacheTtlMs,
    });

    return merged;
  }

  async getUpcomingMoviesRadar(region = "US", limit = 16): Promise<UpcomingMovieRadarItem[]> {
    const reg = /^[A-Z]{2}$/.test(region.toUpperCase()) ? region.toUpperCase() : "US";
    const cached = this.upcomingCache.get(reg);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data.slice(0, limit);
    }
    if (!this.tmdbApiKey) return [];

    try {
      const url = `${this.tmdbBaseUrl}/movie/upcoming?api_key=${encodeURIComponent(
        this.tmdbApiKey,
      )}&language=en-US&page=1&region=${reg}`;
      const res = await this.fetchFn(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        results?: Array<{
          id: number;
          title?: string;
          overview?: string;
          release_date?: string;
          poster_path?: string | null;
          backdrop_path?: string | null;
          genre_ids?: number[];
          popularity?: number;
          vote_average?: number;
        }>;
      };

      const nowMs = Date.now();
      const items: UpcomingMovieRadarItem[] = (data.results ?? [])
        .filter((m) => Boolean(m.title))
        .map((m) => {
          const releaseDate = m.release_date || null;
          let daysUntilRelease: number | null = null;
          if (releaseDate) {
            const diff = Math.ceil((new Date(releaseDate).getTime() - nowMs) / (1000 * 60 * 60 * 24));
            if (Number.isFinite(diff)) daysUntilRelease = diff;
          }
          return {
            tmdbId: m.id,
            localTitleId: null,
            title: m.title!,
            overview: m.overview || "Upcoming theatrical release.",
            releaseDate,
            daysUntilRelease,
            posterUrl: m.poster_path ? `${TMDB_IMG_W500}${m.poster_path}` : null,
            backdropUrl: m.backdrop_path ? `${TMDB_IMG_W780}${m.backdrop_path}` : null,
            genres: (m.genre_ids ?? []).map((id) => TMDB_GENRE_MAP[id]).filter((g): g is string => Boolean(g)),
            popularity: m.popularity ?? 0,
            voteAverage: typeof m.vote_average === "number" && m.vote_average > 0 ? Math.round(m.vote_average * 10) / 10 : null,
          };
        })
        .sort((a, b) => b.popularity - a.popularity);

      this.upcomingCache.set(reg, { data: items, expiresAt: Date.now() + 20 * 60 * 1000 });
      return items.slice(0, limit);
    } catch {
      return [];
    }
  }

  async getTrendingActorsBuzz(limit = 14): Promise<TrendingActorBuzzItem[]> {
    if (this.trendingActorsCache && Date.now() < this.trendingActorsCache.expiresAt) {
      return this.trendingActorsCache.data.slice(0, limit);
    }
    if (!this.tmdbApiKey) return [];

    try {
      const url = `${this.tmdbBaseUrl}/trending/person/week?api_key=${encodeURIComponent(
        this.tmdbApiKey,
      )}&language=en-US`;
      const res = await this.fetchFn(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        results?: Array<{
          id: number;
          name?: string;
          known_for_department?: string;
          profile_path?: string | null;
          popularity?: number;
          known_for?: Array<{
            id: number;
            title?: string;
            name?: string;
            media_type?: string;
            release_date?: string;
            first_air_date?: string;
            poster_path?: string | null;
          }>;
        }>;
      };

      const items: TrendingActorBuzzItem[] = (data.results ?? [])
        .filter((p) => Boolean(p.name))
        .map((p) => ({
          tmdbId: p.id,
          localPersonId: null,
          name: p.name!,
          department: p.known_for_department || "Acting",
          profileImageUrl: p.profile_path ? `${TMDB_IMG_W500}${p.profile_path}` : null,
          popularity: p.popularity ?? 0,
          knownFor: (p.known_for ?? [])
            .filter((k) => Boolean(k.title || k.name))
            .slice(0, 3)
            .map((k) => {
              const dt = k.release_date || k.first_air_date || "";
              const year = /^\d{4}/.test(dt) ? Number(dt.slice(0, 4)) : null;
              return {
                tmdbId: k.id,
                title: (k.title || k.name)!,
                mediaType: k.media_type === "tv" ? "SERIES" : "MOVIE",
                releaseYear: year,
                posterUrl: k.poster_path ? `${TMDB_IMG_W500}${k.poster_path}` : null,
              };
            }),
        }));

      this.trendingActorsCache = { data: items, expiresAt: Date.now() + 20 * 60 * 1000 };
      return items.slice(0, limit);
    } catch {
      return [];
    }
  }
}
