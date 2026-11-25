import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CineBridge — Cinema Discovery & Diary",
    short_name: "CineBridge",
    description:
      "Discover 900+ movies and TV series, check legal streaming availability, track ratings & reviews, explore actor filmographies, and keep a private cinema diary.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#06070b",
    theme_color: "#06070b",
    categories: ["entertainment", "lifestyle", "social"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Discover Films",
        short_name: "Discover",
        description: "Browse movies & TV series",
        url: "/",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Cinema Diary",
        short_name: "Diary",
        description: "Log a cinema visit",
        url: "/diary",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Actors & Directors",
        short_name: "People",
        description: "Explore cast & filmmaker profiles",
        url: "/people",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "My Profile",
        short_name: "Profile",
        description: "View watchlist, ratings & milestones",
        url: "/profile",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
