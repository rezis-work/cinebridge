import { describe, expect, it } from "vitest";
import {
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
  TVMAZE_FIXTURES,
  TvMazeProvider,
  type FetchLike,
} from "./index.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Provider contract tests (recorded fixtures, zero live network)", () => {
  it("normalizes TMDB movie detail with attribution, credits, regional releases, and zero redistributable fields", async () => {
    const mockFetch: FetchLike = async (url) => {
      const target = String(url);
      if (target.includes("/movie/157336")) {
        return jsonResponse(TMDB_FIXTURES.interstellarDetail);
      }
      if (target.includes("/trending/movie/week")) {
        return jsonResponse(TMDB_FIXTURES.trendingMovies);
      }
      return jsonResponse({ status_message: "Not found" }, 404);
    };

    const tmdb = new TmdbMovieMetadataProvider({
      apiKey: "fixture-key",
      fetchFn: mockFetch,
    });

    const detail = await tmdb.getMovieByExternalId("157336");
    expect(detail).not.toBeNull();
    expect(detail?.canonicalTitle).toBe("Interstellar");
    expect(detail?.releaseYear).toBe(2014);
    expect(detail?.runtimeMinutes).toBe(169);
    expect(detail?.licensePolicy).toBe("NON_COMMERCIAL_ATTRIBUTION");
    expect(detail?.redistributableFields).toEqual([]);
    expect(detail?.attributionText).toContain("TMDB");
    expect(detail?.crosswalkIds).toEqual(
      expect.arrayContaining([
        { provider: "tmdb", externalId: "157336" },
        { provider: "imdb", externalId: "tt0816692" },
      ]),
    );
    expect(detail?.credits.some((c) => c.canonicalName === "Christopher Nolan")).toBe(true);
    expect(detail?.releases.some((r) => r.countryCode === "GE" && r.certification === "12+")).toBe(
      true,
    );

    const missing = await tmdb.getMovieByExternalId("99999999");
    expect(missing).toBeNull();
  });

  it("normalizes TVmaze series with CC BY-SA attribution, HTML stripping, seasons, and episodes", async () => {
    const mockFetch: FetchLike = async (url) => {
      const target = String(url);
      if (target.includes("/shows/17861")) {
        return jsonResponse(TVMAZE_FIXTURES.darkDetail);
      }
      if (target.includes("/search/shows")) {
        return jsonResponse(TVMAZE_FIXTURES.searchShows);
      }
      if (target.includes("/schedule")) {
        return jsonResponse(TVMAZE_FIXTURES.schedule);
      }
      return jsonResponse({}, 404);
    };

    const tvmaze = new TvMazeProvider({ fetchFn: mockFetch });

    const dark = await tvmaze.getSeriesByExternalId("17861");
    expect(dark).not.toBeNull();
    expect(dark?.type).toBe("SERIES");
    expect(dark?.canonicalTitle).toBe("Dark");
    expect(dark?.overview).toBe(
      "A missing child sets four families on a frantic hunt for answers.",
    );
    expect(dark?.licensePolicy).toBe("CC_BY_SA_ATTRIBUTION");
    expect(dark?.attributionText).toContain("TVmaze");
    expect(dark?.seasons).toHaveLength(1);
    expect(dark?.seasons?.[0]?.episodes).toHaveLength(2);
    expect(dark?.credits[0]?.canonicalName).toBe("Louis Hofmann");

    const scheduled = await tvmaze.getScheduledSeries({ limit: 5 });
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.canonicalTitle).toBe("Severance");
  });
});
