import "reflect-metadata";
import { createPrismaClient, PrismaCatalogRepository, PrismaDiaryRepository, PrismaDiscoveryRepository } from "./index.js";

/**
 * Idempotent development & E2E seed script populating canonical films/series,
 * Georgian & global cinema venues, official YouTube trailer embeds, and country-aware availability.
 */
async function seed() {
  const prisma = createPrismaClient(
    process.env.DATABASE_URL ??
      "postgresql://cinebridge:cinebridge_dev@localhost:5433/cinebridge?schema=public",
  );
  await prisma.$connect();

  const catalogRepo = new PrismaCatalogRepository(prisma);
  const diaryRepo = new PrismaDiaryRepository(prisma);
  const discoveryRepo = new PrismaDiscoveryRepository(prisma);
  const now = new Date();

  const sampleTitles = [
    {
      provider: "tmdb",
      externalId: "157336",
      rawUrl: "https://www.themoviedb.org/movie/157336",
      type: "MOVIE" as const,
      canonicalTitle: "Interstellar",
      originalTitle: "Interstellar",
      overview:
        "A team of explorers travel through a wormhole in space in an attempt to ensure humanity's survival.",
      releaseYear: 2014,
      releaseDate: new Date("2014-11-05T00:00:00.000Z"),
      runtimeMinutes: 169,
      status: "Released",
      originalLanguage: "en",
      originCountries: ["US", "GB"],
      aliases: [],
      popularityScore: 195.4,
      genres: ["Adventure", "Drama", "Science Fiction"],
      crosswalkIds: [
        { provider: "tmdb", externalId: "157336" },
        { provider: "imdb", externalId: "tt0816692" },
      ],
      mediaAssets: [
        {
          kind: "POSTER" as const,
          sourceUrl: "https://image.tmdb.org/t/p/w780/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
          redistributable: false,
        },
        {
          kind: "BACKDROP" as const,
          sourceUrl: "https://image.tmdb.org/t/p/w780/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
          redistributable: false,
        },
      ],
      credits: [
        {
          personExternalId: "10297",
          canonicalName: "Matthew McConaughey",
          knownForDepartment: "Acting",
          department: "Acting",
          roleName: "Actor",
          characterName: "Cooper",
          billingOrder: 0,
        },
        {
          personExternalId: "1813",
          canonicalName: "Anne Hathaway",
          knownForDepartment: "Acting",
          department: "Acting",
          roleName: "Actor",
          characterName: "Brand",
          billingOrder: 1,
        },
        {
          personExternalId: "525",
          canonicalName: "Christopher Nolan",
          knownForDepartment: "Directing",
          department: "Directing",
          roleName: "Director",
          characterName: null,
          billingOrder: null,
        },
      ],
      releases: [
        {
          countryCode: "US",
          releaseDate: new Date("2014-11-07T00:00:00.000Z"),
          certification: "PG-13",
          releaseType: "THEATRICAL",
        },
        {
          countryCode: "GE",
          releaseDate: new Date("2014-11-06T00:00:00.000Z"),
          certification: "12+",
          releaseType: "THEATRICAL",
        },
      ],
      licensePolicy: "NON_COMMERCIAL_ATTRIBUTION" as const,
      attributionText: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
      redistributableFields: [],
    },
    {
      provider: "tmdb",
      externalId: "438631",
      rawUrl: "https://www.themoviedb.org/movie/438631",
      type: "MOVIE" as const,
      canonicalTitle: "Dune",
      originalTitle: "Dune",
      overview:
        "Paul Atreides, a brilliant and gifted young man born into a great destiny beyond his understanding, must travel to the most dangerous planet in the universe.",
      releaseYear: 2021,
      releaseDate: new Date("2021-09-15T00:00:00.000Z"),
      runtimeMinutes: 155,
      status: "Released",
      originalLanguage: "en",
      originCountries: ["US"],
      aliases: ["Dune: Part One"],
      popularityScore: 215.2,
      genres: ["Science Fiction", "Adventure"],
      crosswalkIds: [
        { provider: "tmdb", externalId: "438631" },
        { provider: "imdb", externalId: "tt1160419" },
      ],
      mediaAssets: [
        {
          kind: "POSTER" as const,
          sourceUrl: "https://image.tmdb.org/t/p/w780/d5NXSklXo0qyIYkgV94XAgMIckC.jpg",
          redistributable: false,
        },
      ],
      credits: [
        {
          personExternalId: "1190668",
          canonicalName: "Timothee Chalamet",
          knownForDepartment: "Acting",
          department: "Acting",
          roleName: "Actor",
          characterName: "Paul Atreides",
          billingOrder: 0,
        },
        {
          personExternalId: "137427",
          canonicalName: "Denis Villeneuve",
          knownForDepartment: "Directing",
          department: "Directing",
          roleName: "Director",
          characterName: null,
          billingOrder: null,
        },
      ],
      releases: [
        {
          countryCode: "US",
          releaseDate: new Date("2021-10-22T00:00:00.000Z"),
          certification: "PG-13",
          releaseType: "THEATRICAL",
        },
        {
          countryCode: "GE",
          releaseDate: new Date("2021-09-16T00:00:00.000Z"),
          certification: "12+",
          releaseType: "THEATRICAL",
        },
      ],
      licensePolicy: "NON_COMMERCIAL_ATTRIBUTION" as const,
      attributionText: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
      redistributableFields: [],
    },
    {
      provider: "tvmaze",
      externalId: "44933",
      rawUrl: "https://www.tvmaze.com/shows/44933/severance",
      type: "SERIES" as const,
      canonicalTitle: "Severance",
      originalTitle: "Severance",
      overview:
        "Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives.",
      releaseYear: 2022,
      releaseDate: new Date("2022-02-18T00:00:00.000Z"),
      runtimeMinutes: 50,
      status: "Running",
      originalLanguage: "en",
      originCountries: ["US"],
      aliases: [],
      popularityScore: 180.0,
      seriesStatus: "Running",
      networkName: "Apple TV+",
      genres: ["Drama", "Science Fiction", "Thriller"],
      crosswalkIds: [
        { provider: "tvmaze", externalId: "44933" },
        { provider: "imdb", externalId: "tt11280740" },
      ],
      mediaAssets: [
        {
          kind: "POSTER" as const,
          sourceUrl: "https://static.tvmaze.com/uploads/images/original_untouched/396/992108.jpg",
          redistributable: false,
        },
      ],
      credits: [
        {
          personExternalId: "tvm-304",
          canonicalName: "Adam Scott",
          knownForDepartment: "Acting",
          department: "Acting",
          roleName: "Actor",
          characterName: "Mark Scout",
          billingOrder: 0,
        },
      ],
      releases: [],
      seasons: [
        {
          seasonNumber: 1,
          name: "Season 1",
          overview: "Lumon Industries introduces Helly to the Macrodata Refinement team.",
          airDate: new Date("2022-02-18T00:00:00.000Z"),
          episodeCount: 2,
          posterUrl: null,
          episodes: [
            {
              externalId: "ep-sev-101",
              episodeNumber: 1,
              name: "Good News About Hell",
              overview: "Mark is promoted to lead a team of severed employees.",
              airDate: new Date("2022-02-18T00:00:00.000Z"),
              runtimeMinutes: 57,
              isSpecial: false,
              stillUrl: null,
            },
            {
              externalId: "ep-sev-102",
              episodeNumber: 2,
              name: "Half Loop",
              overview: "The team trains new hire Helly on macrodata refinement.",
              airDate: new Date("2026-11-30T00:00:00.000Z"),
              runtimeMinutes: 55,
              isSpecial: false,
              stillUrl: null,
            },
          ],
        },
      ],
      licensePolicy: "CC_BY_SA_ATTRIBUTION" as const,
      attributionText: "TV metadata provided by TVmaze (CC BY-SA 4.0).",
      redistributableFields: [],
    },
  ];

  const titleIds = new Map<string, string>();
  for (const item of sampleTitles) {
    const existingId = await catalogRepo.findTitleIdByExternalId(item.provider, item.externalId);
    const res = await catalogRepo.upsertCanonicalTitle(item, existingId, now);
    titleIds.set(item.canonicalTitle, res.titleId);
  }

  // Seed sample official YouTube trailers & country-aware availability for Interstellar & Dune
  const interstellarId = titleIds.get("Interstellar");
  if (interstellarId) {
    await discoveryRepo.upsertTitleTrailers(interstellarId, [
      {
        provider: "youtube",
        externalVideoId: "zSWdZVtXT7E",
        title: "Interstellar — Official Trailer",
        embedUrl: "https://www.youtube-nocookie.com/embed/zSWdZVtXT7E?rel=0&cc_load_policy=1",
        channelName: "Warner Bros. Pictures",
        language: "en",
        captionsAvailable: true,
        isOfficial: true,
        attributionText: "Official trailers embedded via YouTube Player API.",
        fetchedAt: now,
      },
    ]);
    await discoveryRepo.upsertAvailabilityOffers(interstellarId, [
      {
        serviceKey: "netflix",
        serviceName: "Netflix",
        countryCode: "GE",
        offerType: "SUBSCRIPTION",
        priceMinor: null,
        currencyCode: null,
        quality: "4K",
        deepLinkUrl: "https://www.netflix.com/title/70305903",
        provider: "watchmode",
        attributionText: "Streaming availability data provided by Watchmode.",
        lastCheckedAt: now,
      },
      {
        serviceKey: "apple_tv",
        serviceName: "Apple TV",
        countryCode: "GE",
        offerType: "RENT",
        priceMinor: 999,
        currencyCode: "GEL",
        quality: "4K",
        deepLinkUrl: "https://tv.apple.com",
        provider: "watchmode",
        attributionText: "Streaming availability data provided by Watchmode.",
        lastCheckedAt: now,
      },
      {
        serviceKey: "paramount_plus",
        serviceName: "Paramount+",
        countryCode: "US",
        offerType: "SUBSCRIPTION",
        priceMinor: null,
        currencyCode: null,
        quality: "4K",
        deepLinkUrl: "https://www.paramountplus.com",
        provider: "watchmode",
        attributionText: "Streaming availability data provided by Watchmode.",
        lastCheckedAt: now,
      },
    ]);
  }

  const duneId = titleIds.get("Dune");
  if (duneId) {
    await discoveryRepo.upsertTitleTrailers(duneId, [
      {
        provider: "youtube",
        externalVideoId: "n9xhJrPXop4",
        title: "Dune — Official Main Trailer",
        embedUrl: "https://www.youtube-nocookie.com/embed/n9xhJrPXop4?rel=0&cc_load_policy=1",
        channelName: "Warner Bros. Pictures",
        language: "en",
        captionsAvailable: true,
        isOfficial: true,
        attributionText: "Official trailers embedded via YouTube Player API.",
        fetchedAt: now,
      },
    ]);
    await discoveryRepo.upsertAvailabilityOffers(duneId, [
      {
        serviceKey: "max",
        serviceName: "Max",
        countryCode: "US",
        offerType: "SUBSCRIPTION",
        priceMinor: null,
        currencyCode: null,
        quality: "4K",
        deepLinkUrl: "https://www.max.com",
        provider: "watchmode",
        attributionText: "Streaming availability data provided by Watchmode.",
        lastCheckedAt: now,
      },
      {
        serviceKey: "apple_tv",
        serviceName: "Apple TV",
        countryCode: "GE",
        offerType: "BUY",
        priceMinor: 2499,
        currencyCode: "GEL",
        quality: "4K",
        deepLinkUrl: "https://tv.apple.com",
        provider: "watchmode",
        attributionText: "Streaming availability data provided by Watchmode.",
        lastCheckedAt: now,
      },
    ]);
  }

  // Seed Georgian & international cinema venues idempotently
  const seedCinemas = [
    {
      name: "Cavea Galleria Tbilisi",
      city: "Tbilisi",
      countryCode: "GE",
      address: "2/4 Shota Rustaveli Ave, Tbilisi",
      latitude: 41.7008,
      longitude: 44.8005,
    },
    {
      name: "Cavea East Point IMAX",
      city: "Tbilisi",
      countryCode: "GE",
      address: "2 Aleksandre Tvalchrelidze St, Tbilisi",
      latitude: 41.6889,
      longitude: 44.8926,
    },
    {
      name: "Amirani Cinema",
      city: "Tbilisi",
      countryCode: "GE",
      address: "36 Merab Kostava St, Tbilisi",
      latitude: 41.7115,
      longitude: 44.7876,
    },
    {
      name: "Apollo Cinema Batumi",
      city: "Batumi",
      countryCode: "GE",
      address: "17 Memed Abashidze Ave, Batumi",
      latitude: 41.6487,
      longitude: 41.6359,
    },
  ];

  for (const venue of seedCinemas) {
    const existing = await diaryRepo.searchCinemas({ q: venue.name, city: venue.city, limit: 1 });
    if (existing.length === 0) {
      await prisma.cinema.create({
        data: { ...venue, isVerified: true, isPartner: false },
      });
    }
  }

  console.log(`Seeded ${titleIds.size} canonical titles and ${seedCinemas.length} cinema venues.`);
  await prisma.$disconnect();
}

void seed();
