export type SwipeDecision = "PASS" | "WATCH" | "SUPER_LIKE";

export type ReasonKind =
  | "BOTH_WATCHLIST"
  | "HOST_WATCHLIST"
  | "PARTNER_WATCHLIST"
  | "TASTE_BLEND"
  | "CROWD_PLEASER";

export interface HydratedDeckCardDto {
  id: string;
  type: "MOVIE" | "SERIES";
  canonicalTitle: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  overview: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  reasonBadge: string;
  reasonKind: ReasonKind;
  viewerDecision: SwipeDecision | null;
}

export interface MatchmakerParticipantDto {
  id: string;
  displayName: string;
  username: string | null;
  avatarKey: string | null;
  isHost: boolean;
  swipedCount: number;
  isViewer: boolean;
}

export interface MatchmakerMatchDto {
  titleId: string;
  title: HydratedDeckCardDto;
  isSuperMatch: boolean;
  likedBy: Array<{
    participantId: string;
    displayName: string;
    username: string | null;
    avatarKey: string | null;
    decision: "WATCH" | "SUPER_LIKE";
  }>;
  matchedAt: string;
}

export interface MatchmakerSessionStateDto {
  session: {
    id: string;
    code: string;
    title: string;
    mediaType: string;
    genres: string[];
    maxRuntimeMin: number | null;
    partnerUsername: string | null;
    status: string;
    expiresAt: string;
    createdAt: string;
  };
  viewerParticipant: MatchmakerParticipantDto | null;
  participants: MatchmakerParticipantDto[];
  deck: HydratedDeckCardDto[];
  matches: MatchmakerMatchDto[];
  guestToken?: string | null;
}

export interface RecentMatchmakerSessionDto {
  id: string;
  code: string;
  title: string;
  mediaType: string;
  partnerUsername: string | null;
  deckSize: number;
  participants: Array<{
    id: string;
    displayName: string;
    username: string | null;
    avatarKey: string | null;
  }>;
  matchCount: number;
  createdAt: string;
}

export function getStoredGuestToken(code: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`cb_matchmaker_guest_${code.toUpperCase()}`);
  } catch {
    return null;
  }
}

export function saveStoredGuestToken(code: string, token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`cb_matchmaker_guest_${code.toUpperCase()}`, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function formatRuntime(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
