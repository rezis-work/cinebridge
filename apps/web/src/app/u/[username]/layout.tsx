import type { Metadata } from "next";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "https://cinebridge-api.fly.dev";

interface ShowcaseMetaPayload {
  profile: {
    username: string;
    displayName: string;
    bio: string | null;
    followersCount: number;
    reviewsCount: number;
    watchedCount?: number;
  };
  tasteFingerprint: {
    archetype: string;
    topGenres: Array<{ name: string }>;
  } | null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  try {
    const res = await fetch(
      `${API_BASE}/v1/social/profiles/${encodeURIComponent(username)}/showcase`,
      { next: { revalidate: 120 } },
    );
    if (res.ok) {
      const data = (await res.json()) as ShowcaseMetaPayload;
      const genres = (data.tasteFingerprint?.topGenres ?? [])
        .slice(0, 3)
        .map((g) => g.name)
        .join(" · ");
      const title = `${data.profile.displayName} (@${data.profile.username}) — CineBridge`;
      const description =
        data.profile.bio ||
        [
          data.tasteFingerprint?.archetype,
          genres,
          `${data.profile.watchedCount ?? 0} films watched`,
        ]
          .filter(Boolean)
          .join(" • ") ||
        `Explore @${data.profile.username}'s film taste, All-Time 4, reviews, and Cinema Passport on CineBridge.`;
      return {
        title,
        description,
        openGraph: {
          title,
          description,
          type: "profile",
        },
        twitter: {
          card: "summary_large_image",
          title,
          description,
        },
      };
    }
  } catch {
    // Fallback static metadata
  }

  return {
    title: `@${username} — CineBridge Cinephile Profile`,
    description: `Discover @${username}'s favorite films, Taste DNA, reviews, and Cinema Passport on CineBridge.`,
  };
}

export default function PublicProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
