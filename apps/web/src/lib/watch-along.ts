export interface WatchAlongMarker {
  episodeCode: string | null; // e.g. "S02E04"
  season: number | null;
  episode: number | null;
  timestampLabel: string | null; // e.g. "00:48:12"
  timestampSeconds: number | null;
  cleanBody: string;
}

const MARKER_REGEX =
  /^\s*\[(?:ep:([A-Za-z0-9]+))?(?:\|)?(?:ts:([0-9:]+))?\]\s*/i;

export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const parts = cleaned.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 3) {
    const [h, m, s] = parts as [number, number, number];
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const [m, s] = parts as [number, number];
    return m * 60 + s;
  }
  if (parts.length === 1) {
    return parts[0]!;
  }
  return null;
}

export function formatSecondsToTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

export function parseEpisodeCode(raw: string): {
  code: string;
  season: number;
  episode: number;
} | null {
  const match = raw.trim().toUpperCase().match(/^S(\d{1,2})E(\d{1,2})$/);
  if (!match) return null;
  const season = Number(match[1]);
  const episode = Number(match[2]);
  if (!Number.isFinite(season) || !Number.isFinite(episode)) return null;
  return {
    code: `S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`,
    season,
    episode,
  };
}

export function parseWatchAlongBody(body: string): WatchAlongMarker {
  const match = body.match(MARKER_REGEX);
  if (!match || (!match[1] && !match[2])) {
    return {
      episodeCode: null,
      season: null,
      episode: null,
      timestampLabel: null,
      timestampSeconds: null,
      cleanBody: body,
    };
  }

  const epParsed = match[1] ? parseEpisodeCode(match[1]) : null;
  const tsSeconds = match[2] ? parseTimestampToSeconds(match[2]) : null;
  const tsLabel = tsSeconds !== null ? formatSecondsToTimestamp(tsSeconds) : null;

  return {
    episodeCode: epParsed?.code ?? (match[1] ? match[1].toUpperCase() : null),
    season: epParsed?.season ?? null,
    episode: epParsed?.episode ?? null,
    timestampLabel: tsLabel,
    timestampSeconds: tsSeconds,
    cleanBody: body.slice(match[0].length),
  };
}

export function formatWatchAlongBody(
  cleanBody: string,
  opts: { episodeCode?: string; timestamp?: string },
): string {
  const parts: string[] = [];
  if (opts.episodeCode?.trim()) {
    const parsed = parseEpisodeCode(opts.episodeCode);
    parts.push(`ep:${parsed ? parsed.code : opts.episodeCode.trim().toUpperCase()}`);
  }
  if (opts.timestamp?.trim()) {
    const secs = parseTimestampToSeconds(opts.timestamp);
    if (secs !== null) {
      parts.push(`ts:${formatSecondsToTimestamp(secs)}`);
    }
  }
  if (parts.length === 0) return cleanBody.trim();
  return `[${parts.join("|")}] ${cleanBody.trim()}`;
}

export function isMarkerLockedByScrubber(
  marker: WatchAlongMarker,
  scrubberSeconds: number,
  scrubberEpisodeCode: string | null,
): boolean {
  if (marker.timestampSeconds === null && !marker.episodeCode) return false;

  if (marker.episodeCode && scrubberEpisodeCode) {
    const curEp = parseEpisodeCode(scrubberEpisodeCode);
    if (curEp && marker.season !== null && marker.episode !== null) {
      const markerKey = marker.season * 1000 + marker.episode;
      const curKey = curEp.season * 1000 + curEp.episode;
      if (markerKey > curKey) return true;
      if (markerKey < curKey) return false;
      // Same episode: check timestamp if present
      if (marker.timestampSeconds !== null) {
        return marker.timestampSeconds > scrubberSeconds;
      }
      return false;
    }
  }

  if (marker.timestampSeconds !== null) {
    return marker.timestampSeconds > scrubberSeconds;
  }
  return false;
}
