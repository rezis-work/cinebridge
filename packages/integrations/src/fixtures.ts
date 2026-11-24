export const TMDB_FIXTURES = {
  trendingMovies: {
    results: [
      {
        id: 157336,
        title: "Interstellar",
        original_title: "Interstellar",
        overview:
          "A team of explorers travel through a wormhole in space in an attempt to ensure humanity's survival.",
        release_date: "2014-11-05",
        runtime: 169,
        status: "Released",
        original_language: "en",
        origin_country: ["US", "GB"],
        popularity: 185.4,
        poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
        backdrop_path: "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
        genre_ids: [12, 18, 878],
        imdb_id: "tt0816692",
      },
      {
        id: 438631,
        title: "Dune",
        original_title: "Dune",
        overview:
          "Paul Atreides, a brilliant and gifted young man born into a great destiny beyond his understanding, must travel to the most dangerous planet in the universe.",
        release_date: "2021-09-15",
        runtime: 155,
        status: "Released",
        original_language: "en",
        origin_country: ["US"],
        popularity: 210.2,
        poster_path: "/d5NXSklXo0qyIYkgV94XAgMIckC.jpg",
        backdrop_path: "/iopYFB1b6Bh7FWZh3onQhph1sih.jpg",
        genre_ids: [878, 12],
        imdb_id: "tt1160419",
      },
      {
        id: 841,
        title: "Dune",
        original_title: "Dune",
        overview:
          "In the year 10,191, the world is at war for control of the desert planet Arrakis and its spice melange.",
        release_date: "1984-12-14",
        runtime: 137,
        status: "Released",
        original_language: "en",
        origin_country: ["US"],
        popularity: 64.8,
        poster_path: "/4f9mDune1984.jpg",
        backdrop_path: null,
        genre_ids: [878, 12],
        imdb_id: "tt0087182",
      },
    ],
  },
  interstellarDetail: {
    id: 157336,
    title: "Interstellar",
    original_title: "Interstellar",
    overview:
      "A team of explorers travel through a wormhole in space in an attempt to ensure humanity's survival.",
    release_date: "2014-11-05",
    runtime: 169,
    status: "Released",
    original_language: "en",
    production_countries: [{ iso_3166_1: "US" }, { iso_3166_1: "GB" }],
    popularity: 185.4,
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    backdrop_path: "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    genres: [
      { id: 12, name: "Adventure" },
      { id: 18, name: "Drama" },
      { id: 878, name: "Science Fiction" },
    ],
    external_ids: { imdb_id: "tt0816692" },
    credits: {
      cast: [
        {
          id: 10297,
          name: "Matthew McConaughey",
          known_for_department: "Acting",
          profile_path: "/mcconaughey.jpg",
          character: "Cooper",
          order: 0,
        },
        {
          id: 1813,
          name: "Anne Hathaway",
          known_for_department: "Acting",
          profile_path: "/hathaway.jpg",
          character: "Brand",
          order: 1,
        },
      ],
      crew: [
        {
          id: 525,
          name: "Christopher Nolan",
          known_for_department: "Directing",
          department: "Directing",
          job: "Director",
        },
      ],
    },
    release_dates: {
      results: [
        {
          iso_3166_1: "US",
          release_dates: [
            { certification: "PG-13", release_date: "2014-11-07T00:00:00.000Z", type: 3 },
          ],
        },
        {
          iso_3166_1: "GE",
          release_dates: [
            { certification: "12+", release_date: "2014-11-06T00:00:00.000Z", type: 3 },
          ],
        },
      ],
    },
  },
};

export const TVMAZE_FIXTURES = {
  searchShows: [
    {
      score: 0.95,
      show: {
        id: 17861,
        url: "https://www.tvmaze.com/shows/17861/dark",
        name: "Dark",
        language: "German",
        genres: ["Drama", "Science-Fiction", "Mystery"],
        status: "Ended",
        averageRuntime: 56,
        premiered: "2017-12-01",
        weight: 98,
        summary: "<p>A missing child sets four families on a frantic hunt for answers.</p>",
        image: { original: "https://static.tvmaze.com/uploads/images/original_untouched/dark.jpg" },
        webChannel: { name: "Netflix", country: { code: "DE" } },
        externals: { imdb: "tt5753856", thetvdb: 334824 },
      },
    },
  ],
  darkDetail: {
    id: 17861,
    url: "https://www.tvmaze.com/shows/17861/dark",
    name: "Dark",
    language: "German",
    genres: ["Drama", "Science-Fiction", "Mystery"],
    status: "Ended",
    averageRuntime: 56,
    premiered: "2017-12-01",
    weight: 98,
    summary: "<p>A missing child sets four families on a frantic hunt for answers.</p>",
    image: { original: "https://static.tvmaze.com/uploads/images/original_untouched/dark.jpg" },
    webChannel: { name: "Netflix", country: { code: "DE" } },
    externals: { imdb: "tt5753856", thetvdb: 334824 },
    _embedded: {
      cast: [
        {
          person: { id: 9101, name: "Louis Hofmann" },
          character: { name: "Jonas Kahnwald" },
        },
      ],
      episodes: [
        {
          id: 1295484,
          season: 1,
          number: 1,
          name: "Secrets",
          airdate: "2017-12-01",
          runtime: 51,
          summary: "<p>In 2019, a local boy's disappearance stokes fear in the residents of Winden.</p>",
        },
        {
          id: 1295485,
          season: 1,
          number: 2,
          name: "Lies",
          airdate: "2026-12-01",
          runtime: 44,
          summary: "<p>A grim discovery leaves the police baffled.</p>",
        },
      ],
    },
  },
  schedule: [
    {
      id: 999001,
      show: {
        id: 44933,
        url: "https://www.tvmaze.com/shows/44933/severance",
        name: "Severance",
        language: "English",
        genres: ["Drama", "Science-Fiction", "Thriller"],
        status: "Running",
        averageRuntime: 50,
        premiered: "2022-02-18",
        weight: 99,
        summary: "<p>Mark leads a team of office workers whose memories have been surgically divided.</p>",
        image: { original: "https://static.tvmaze.com/uploads/images/original_untouched/severance.jpg" },
        webChannel: { name: "Apple TV+", country: { code: "US" } },
        externals: { imdb: "tt11280740", thetvdb: 371980 },
        _embedded: {
          episodes: [
            {
              id: 2999001,
              season: 2,
              number: 1,
              name: "Hello, Ms. Cobel",
              airdate: "2026-11-28",
              runtime: 52,
              summary: "<p>Mark returns to Lumon under changed circumstances.</p>",
            },
          ],
        },
      },
    },
  ],
};
