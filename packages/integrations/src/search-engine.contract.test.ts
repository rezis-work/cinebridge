import { describe, expect, it } from "vitest";
import { TypesenseSearchEngineProvider } from "./search/external-search.provider.js";
import type { FetchLike } from "./tmdb.provider.js";

describe("Phase 10 Scale-Out SearchEngineProvider (Typesense Adapter)", () => {
  it("imports NDJSON documents and executes faceted title search against Typesense", async () => {
    const seenUrls: string[] = [];
    const mockFetch: FetchLike = async (url, init) => {
      seenUrls.push(`${init?.method ?? "GET"} ${String(url)}`);
      if (String(url).includes("/documents/import")) {
        return new Response('{"success":true}\n', { status: 200 });
      }
      return new Response(
        JSON.stringify({
          found: 1,
          hits: [{ document: { id: "11111111-1111-4111-8111-111111111111" } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const provider = new TypesenseSearchEngineProvider({
      baseUrl: "https://typesense.cinebridge.internal",
      apiKey: "ts-test-key",
      fetchFn: mockFetch,
    });

    const indexed = await provider.indexDocuments([
      {
        id: "11111111-1111-4111-8111-111111111111",
        canonicalTitle: "Interstellar",
        releaseYear: 2014,
        type: "MOVIE",
        genres: ["Sci-Fi"],
        originCountries: ["US"],
        popularityScore: 98,
      },
    ]);
    expect(indexed.indexed).toBe(1);

    const hits = await provider.searchTitleIds({
      query: "Interstelar",
      type: "MOVIE",
      genre: "Sci-Fi",
      limit: 10,
    });
    expect(hits.titleIds).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(hits.totalEstimate).toBe(1);
    expect(seenUrls[1]).toContain("filter_by=type");
  });
});
