import { describe, expect, it } from "vitest";
import {
  WatchmodeAvailabilityProvider,
  YouTubeTrailerProvider,
  type FetchLike,
} from "./index.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Phase 5 Discovery provider contract tests (YouTube trailers + Watchmode availability)", () => {
  it("normalizes official YouTube trailers strictly as youtube-nocookie embed URLs", async () => {
    const mockFetch: FetchLike = async () =>
      jsonResponse({
        items: [
          {
            id: { videoId: "zSWdZVtXT7E" },
            snippet: {
              title: "Interstellar - Trailer - Official Warner Bros. UK",
              channelTitle: "Warner Bros. UK & Ireland",
            },
          },
        ],
      });

    const yt = new YouTubeTrailerProvider({ apiKey: "yt-fixture", fetchFn: mockFetch });
    const trailers = await yt.getOfficialTrailers({ title: "Interstellar", releaseYear: 2014 });

    expect(trailers).toHaveLength(1);
    expect(trailers[0]?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/zSWdZVtXT7E?rel=0&cc_load_policy=1",
    );
    expect(trailers[0]?.captionsAvailable).toBe(true);
    expect(trailers[0]?.attributionText).toContain("YouTube");
  });

  it("normalizes country-aware Watchmode availability offers with attribution and price", async () => {
    const mockFetch: FetchLike = async () =>
      jsonResponse([
        {
          source_id: 203,
          name: "Netflix",
          type: "sub",
          region: "GE",
          web_url: "https://www.netflix.com/title/70305903",
          format: "4K",
          price: null,
        },
        {
          source_id: 349,
          name: "Apple TV",
          type: "rent",
          region: "GE",
          web_url: "https://tv.apple.com/movie/interstellar",
          format: "HD",
          price: 3.99,
        },
      ]);

    const wm = new WatchmodeAvailabilityProvider({ apiKey: "wm-fixture", fetchFn: mockFetch });
    const offers = await wm.getOffersForTitle({ imdbId: "tt0816692", countryCode: "GE" });

    expect(offers).toHaveLength(2);
    expect(offers[0]?.offerType).toBe("SUBSCRIPTION");
    expect(offers[0]?.serviceKey).toBe("netflix");
    expect(offers[1]?.offerType).toBe("RENT");
    expect(offers[1]?.priceMinor).toBe(399);
    expect(offers[1]?.currencyCode).toBe("GEL");
    expect(offers[0]?.attributionText).toContain("Watchmode");
  });
});
