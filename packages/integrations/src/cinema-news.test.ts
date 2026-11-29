import { describe, expect, it } from "vitest";
import { CinemaNewsProvider } from "./news/cinema-news.provider.js";

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Variety Film</title>
    <item>
      <title><![CDATA[Zendaya Joins Cast of Christopher Nolan&#8217;s Upcoming Sci-Fi Epic]]></title>
      <link>https://variety.com/2026/film/news/zendaya-nolan-12345/</link>
      <pubDate>Sun, 29 Nov 2026 10:00:00 +0000</pubDate>
      <category><![CDATA[Casting]]></category>
      <description><![CDATA[<p>Zendaya has officially joined the ensemble cast of the highly anticipated 2027 theatrical event.</p>]]></description>
      <media:content url="https://variety.com/wp-content/uploads/2026/11/zendaya.jpg" medium="image" />
    </item>
    <item>
      <title><![CDATA[Dune: Messiah Official First Trailer Drops With IMAX Release Date]]></title>
      <link>https://variety.com/2026/film/news/dune-messiah-trailer/</link>
      <pubDate>Sun, 29 Nov 2026 08:00:00 +0000</pubDate>
      <description><![CDATA[Watch the first trailer for Denis Villeneuve's upcoming sequel.]]></description>
    </item>
  </channel>
</rss>`;

describe("CinemaNewsProvider", () => {
  it("parses RSS feeds, decodes entities, extracts images, classifies categories, and fetches TMDB upcoming & trending actors", async () => {
    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      if (url.includes("api.themoviedb.org/3/movie/upcoming")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 999001,
                title: "Dune: Messiah",
                overview: "Paul Atreides faces the consequences of his rule.",
                release_date: "2026-12-18",
                poster_path: "/dune3.jpg",
                backdrop_path: "/dune3bg.jpg",
                genre_ids: [878, 12],
                popularity: 950.5,
                vote_average: 8.6,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("api.themoviedb.org/3/trending/person/week")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 505710,
                name: "Zendaya",
                known_for_department: "Acting",
                profile_path: "/zendaya.jpg",
                popularity: 185.2,
                known_for: [
                  {
                    id: 693134,
                    title: "Dune: Part Two",
                    media_type: "movie",
                    release_date: "2024-02-27",
                    poster_path: "/dune2.jpg",
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(SAMPLE_RSS, { status: 200, headers: { "content-type": "application/xml" } });
    };

    const provider = new CinemaNewsProvider({
      tmdbApiKey: "test-tmdb-key",
      fetchFn: mockFetch,
    });

    const articles = await provider.getCuratedCinemaNews();
    expect(articles.length).toBe(2);
    expect(articles[0]!.title).toContain("Christopher Nolan’s");
    expect(articles[0]!.category).toBe("ACTORS_CASTING");
    expect(articles[0]!.imageUrl).toBe("https://variety.com/wp-content/uploads/2026/11/zendaya.jpg");
    expect(articles[1]!.category).toBe("TRAILERS_FIRST_LOOK");

    const upcoming = await provider.getUpcomingMoviesRadar("US", 10);
    expect(upcoming.length).toBe(1);
    expect(upcoming[0]!.title).toBe("Dune: Messiah");
    expect(upcoming[0]!.genres).toEqual(["Science Fiction", "Adventure"]);

    const actors = await provider.getTrendingActorsBuzz(10);
    expect(actors.length).toBe(1);
    expect(actors[0]!.name).toBe("Zendaya");
    expect(actors[0]!.knownFor[0]!.title).toBe("Dune: Part Two");

    const actorSearch = await provider.searchEntityNews("Zendaya", "actor", 5);
    expect(actorSearch.length).toBeGreaterThanOrEqual(1);
  });
});
