import { ImageResponse } from "next/og";

export const runtime = "edge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "https://cinebridge-api.fly.dev";

const ACCENT_HEX: Record<string, string> = {
  amber: "#f5b841",
  rose: "#fb7185",
  emerald: "#34d399",
  sky: "#38bdf8",
  violet: "#a78bfa",
};

interface ShowcaseOgData {
  profile: {
    username: string;
    displayName: string;
    bio: string | null;
    accentTheme?: string;
    followersCount: number;
    reviewsCount: number;
    watchedCount?: number;
  };
  allTimeFour: Array<{ canonicalTitle: string; releaseYear: number | null; rating: number | null }>;
  tasteFingerprint: {
    archetype: string;
    archetypeSubline: string;
    topGenres: Array<{ name: string; pct: number }>;
    averageRating: number | null;
  } | null;
}

export default async function PublicProfileOgImage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  let data: ShowcaseOgData | null = null;

  try {
    const res = await fetch(
      `${API_BASE}/v1/social/profiles/${encodeURIComponent(username)}/showcase`,
      { next: { revalidate: 120 } },
    );
    if (res.ok) {
      data = (await res.json()) as ShowcaseOgData;
    }
  } catch {
    data = null;
  }

  const displayName = data?.profile.displayName ?? `@${username}`;
  const handle = `@${data?.profile.username ?? username}`;
  const accent = ACCENT_HEX[data?.profile.accentTheme ?? "amber"] ?? "#f5b841";
  const archetype = data?.tasteFingerprint?.archetype ?? "CineBridge Cinephile";
  const subline = data?.tasteFingerprint?.archetypeSubline ?? "Personal film canon & cinema diary";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase() || "CB";
  const topGenres = (data?.tasteFingerprint?.topGenres ?? []).slice(0, 4);
  const favs = (data?.allTimeFour ?? []).slice(0, 4);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #090c15 0%, #111629 55%, #0a0e18 100%)",
          color: "#ffffff",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              fontSize: "20px",
              fontWeight: 800,
              letterSpacing: "0.18em",
              color: accent,
            }}
          >
            CINEBRIDGE · PUBLIC PROFILE
          </div>
          <div style={{ display: "flex", gap: "18px", fontSize: "20px", color: "#94a3b8" }}>
            <span>{data?.profile.watchedCount ?? 0} Watched</span>
            <span>·</span>
            <span>{data?.profile.reviewsCount ?? 0} Reviews</span>
            <span>·</span>
            <span>{data?.profile.followersCount ?? 0} Followers</span>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "40px" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
              <div
                style={{
                  width: "104px",
                  height: "104px",
                  borderRadius: "28px",
                  background: accent,
                  color: "#090c15",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "40px",
                  fontWeight: 900,
                }}
              >
                {initials}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ fontSize: "48px", fontWeight: 900, lineHeight: 1.1 }}>
                  {displayName}
                </div>
                <div style={{ fontSize: "24px", color: accent, marginTop: "6px" }}>{handle}</div>
              </div>
            </div>

            <div
              style={{
                marginTop: "28px",
                padding: "18px 24px",
                borderRadius: "20px",
                background: "rgba(255,255,255,0.05)",
                border: `1px solid ${accent}55`,
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div style={{ fontSize: "26px", fontWeight: 800, color: "#ffffff" }}>{archetype}</div>
              <div style={{ fontSize: "18px", color: "#94a3b8", marginTop: "4px" }}>{subline}</div>
            </div>

            {topGenres.length > 0 && (
              <div style={{ display: "flex", gap: "10px", marginTop: "20px", flexWrap: "wrap" }}>
                {topGenres.map((g) => (
                  <div
                    key={g.name}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "999px",
                      background: "rgba(255,255,255,0.07)",
                      fontSize: "17px",
                      color: "#e2e8f0",
                    }}
                  >
                    {g.name} {g.pct}%
                  </div>
                ))}
              </div>
            )}
          </div>

          {favs.length > 0 && (
            <div
              style={{
                width: "390px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                padding: "24px",
                borderRadius: "24px",
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.1)",
              }}
            >
              <div
                style={{
                  fontSize: "15px",
                  fontWeight: 800,
                  letterSpacing: "0.14em",
                  color: accent,
                }}
              >
                ALL-TIME FAVORITES
              </div>
              {favs.map((f, idx) => (
                <div
                  key={`${f.canonicalTitle}-${idx}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 14px",
                    borderRadius: "14px",
                    background: "rgba(255,255,255,0.05)",
                    fontSize: "19px",
                  }}
                >
                  <span style={{ color: "#f8fafc", fontWeight: 700 }}>
                    {idx + 1}. {f.canonicalTitle.slice(0, 22)}
                  </span>
                  {f.rating ? <span style={{ color: accent, fontWeight: 800 }}>{f.rating}★</span> : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "18px", color: "#64748b" }}>
          <span>cinebridge-delta.vercel.app/u/{username}</span>
          <span>Track · Rate · Blend Movie Nights</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
