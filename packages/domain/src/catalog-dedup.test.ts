import { describe, expect, it } from "vitest";
import {
  evaluateTitleDeduplication,
  normalizeCatalogTitle,
  type ExistingTitleCandidate,
} from "./index.js";

describe("catalog canonical deduplication policy", () => {
  const dune1984: ExistingTitleCandidate = {
    id: "title-dune-1984",
    type: "MOVIE",
    canonicalTitle: "Dune",
    originalTitle: "Dune",
    aliases: [],
    releaseYear: 1984,
    runtimeMinutes: 137,
    externalIds: [{ provider: "tmdb", externalId: "841" }],
  };

  const interstellar: ExistingTitleCandidate = {
    id: "title-interstellar",
    type: "MOVIE",
    canonicalTitle: "Interstellar",
    originalTitle: "Interstellar",
    aliases: [],
    releaseYear: 2014,
    runtimeMinutes: 169,
    externalIds: [
      { provider: "tmdb", externalId: "157336" },
      { provider: "imdb", externalId: "tt0816692" },
    ],
  };

  it("normalizes titles by folding accents and stripping punctuation", () => {
    expect(normalizeCatalogTitle("Amélie: Part-1!")).toBe("amelie part 1");
  });

  it("matches immediately when a trusted crosswalk ID matches", () => {
    const decision = evaluateTitleDeduplication(
      {
        type: "MOVIE",
        canonicalTitle: "Interstellar (IMAX)",
        releaseYear: 2014,
        runtimeMinutes: 169,
        crosswalkIds: [{ provider: "imdb", externalId: "tt0816692" }],
      },
      [dune1984, interstellar],
    );

    expect(decision.kind).toBe("MATCH");
    if (decision.kind === "MATCH") {
      expect(decision.titleId).toBe("title-interstellar");
      expect(decision.reason).toBe("EXACT_CROSSWALK");
    }
  });

  it("NEVER auto-merges remakes with the same title and different release years", () => {
    const decision = evaluateTitleDeduplication(
      {
        type: "MOVIE",
        canonicalTitle: "Dune",
        releaseYear: 2021,
        runtimeMinutes: 155,
        crosswalkIds: [{ provider: "tmdb", externalId: "438631" }],
      },
      [dune1984],
    );

    expect(decision.kind).toBe("CREATE_NEW");
  });

  it("matches when title, type, exact year, and runtime within 5 minutes align", () => {
    const decision = evaluateTitleDeduplication(
      {
        type: "MOVIE",
        canonicalTitle: "Interstellar",
        releaseYear: 2014,
        runtimeMinutes: 170,
        crosswalkIds: [{ provider: "other", externalId: "999" }],
      },
      [interstellar],
    );

    expect(decision.kind).toBe("MATCH");
    if (decision.kind === "MATCH") {
      expect(decision.reason).toBe("EXACT_TITLE_YEAR_RUNTIME");
    }
  });

  it("queues manual review when year differs by 1 or runtime differs sharply", () => {
    const yearSkew = evaluateTitleDeduplication(
      {
        type: "MOVIE",
        canonicalTitle: "Interstellar",
        releaseYear: 2015,
        runtimeMinutes: 169,
        crosswalkIds: [],
      },
      [interstellar],
    );
    expect(yearSkew.kind).toBe("REVIEW_REQUIRED");

    const runtimeSkew = evaluateTitleDeduplication(
      {
        type: "MOVIE",
        canonicalTitle: "Interstellar",
        releaseYear: 2014,
        runtimeMinutes: 120,
        crosswalkIds: [],
      },
      [interstellar],
    );
    expect(runtimeSkew.kind).toBe("REVIEW_REQUIRED");
  });
});
