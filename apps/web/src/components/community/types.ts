export type PostKind =
  | "REVIEW"
  | "RECOMMENDATION"
  | "COLLECTION"
  | "VISIT_CARD"
  | "POLL"
  | "QUESTION";

export type ReportReason =
  | "UNMARKED_SPOILER"
  | "SPAM"
  | "HARASSMENT"
  | "INAPPROPRIATE"
  | "COPYRIGHT"
  | "OTHER";

export interface FeedPostDto {
  id: string;
  authorId: string;
  kind: PostKind;
  titleId: string | null;
  collectionId?: string | null;
  visitId?: string | null;
  reviewId?: string | null;
  body: string;
  containsSpoilers: boolean;
  pollOptions?: string[] | null;
  createdAt: string;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
  title?: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl?: string | null;
  } | null;
  likesCount: number;
  commentsCount: number;
  viewerLiked: boolean;
  viewerBookmarked: boolean;
}

export interface CommentDto {
  id: string;
  postId: string;
  parentCommentId?: string | null;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  author?: {
    userId?: string;
    username: string;
    displayName: string;
  };
}

export interface ClubLiteDto {
  id: string;
  name: string;
  slug?: string;
  description: string | null;
  memberCount?: number;
}

export interface PublicShelfLiteDto {
  id: string;
  name: string;
  itemCount?: number;
  type: string;
  previewPosters?: string[];
}

export const POST_KIND_META: Record<
  PostKind,
  { label: string; shortLabel: string; badgeClass: string; placeholder: string }
> = {
  RECOMMENDATION: {
    label: "Recommendation",
    shortLabel: "Rec",
    badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    placeholder: "Recommend a hidden gem, a weekend double-feature, or a must-watch classic…",
  },
  REVIEW: {
    label: "Short Review",
    shortLabel: "Review",
    badgeClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    placeholder: "Share your spoiler-safe takeaway, standout performance, or direction note…",
  },
  QUESTION: {
    label: "Film Question",
    shortLabel: "Question",
    badgeClass: "border-sky-400/35 bg-sky-500/15 text-sky-200",
    placeholder: "Ask the community for a movie recommendation, ending theory, or cinema tip…",
  },
  POLL: {
    label: "Community Poll",
    shortLabel: "Poll",
    badgeClass: "border-violet-400/35 bg-violet-500/15 text-violet-200",
    placeholder: "Ask a debate question (e.g. Best Christopher Nolan film in IMAX?)…",
  },
  COLLECTION: {
    label: "Shared Shelf",
    shortLabel: "Collection",
    badgeClass: "border-teal-400/35 bg-teal-500/15 text-teal-200",
    placeholder: "Introduce your curated collection and what inspired it…",
  },
  VISIT_CARD: {
    label: "Cinema Visit",
    shortLabel: "Visit Card",
    badgeClass: "border-rose-400/35 bg-rose-500/15 text-rose-200",
    placeholder: "How was the theatrical atmosphere, crowd reaction, and big-screen experience?",
  },
};

export const REPORT_REASON_OPTIONS: Array<{ value: ReportReason; label: string; hint: string }> = [
  {
    value: "UNMARKED_SPOILER",
    label: "Unmarked Spoiler",
    hint: "Reveals major plot twists without the spoiler shield",
  },
  {
    value: "SPAM",
    label: "Spam or Self-Promotion",
    hint: "Repetitive, off-topic, or promotional links",
  },
  {
    value: "HARASSMENT",
    label: "Harassment or Abuse",
    hint: "Personal attacks, hate speech, or targeted hostility",
  },
  {
    value: "INAPPROPRIATE",
    label: "Inappropriate Content",
    hint: "NSFW, offensive, or unsafe material",
  },
  {
    value: "COPYRIGHT",
    label: "Piracy / Copyright Violation",
    hint: "Unauthorized streaming links or infringing content",
  },
  {
    value: "OTHER",
    label: "Other Issue",
    hint: "Something else for our Trust & Safety team",
  },
];

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 7 * 86400) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

export function getInitials(displayName?: string | null, username?: string | null): string {
  const src = (displayName || username || "CB").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}
