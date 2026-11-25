import { z } from "zod";

export const PostKindSchema = z.enum([
  "REVIEW",
  "RECOMMENDATION",
  "COLLECTION",
  "VISIT_CARD",
  "POLL",
  "QUESTION",
]);

export const ReactionTargetTypeSchema = z.enum(["POST", "REVIEW", "COMMENT"]);
export const ReactionKindSchema = z.enum(["LIKE", "HELPFUL", "BOOKMARK"]);

export const ReportTargetTypeSchema = z.enum(["POST", "REVIEW", "COMMENT", "COLLECTION", "USER"]);
export const ReportReasonSchema = z.enum([
  "SPAM",
  "HARASSMENT",
  "UNMARKED_SPOILER",
  "COPYRIGHT",
  "INAPPROPRIATE",
  "OTHER",
]);

export const ModerationActionKindSchema = z.enum([
  "REMOVE_CONTENT",
  "DISMISS_REPORT",
  "WARN_USER",
  "SUSPEND_USER",
  "RESTORE_CONTENT",
]);

export const UpsertReviewRequestSchema = z.object({
  body: z.string().trim().min(5).max(8000),
  containsSpoilers: z.boolean().default(false),
  screeningContext: z.string().trim().max(80).nullable().optional(),
  visitId: z.string().uuid().nullable().optional(),
});

export const ListTitleReviewsQuerySchema = z.object({
  sort: z.enum(["newest", "helpful"]).default("newest"),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const CreatePostRequestSchema = z.object({
  kind: PostKindSchema,
  titleId: z.string().uuid().nullable().optional(),
  collectionId: z.string().uuid().nullable().optional(),
  visitId: z.string().uuid().nullable().optional(),
  reviewId: z.string().uuid().nullable().optional(),
  body: z.string().trim().min(1).max(4000),
  containsSpoilers: z.boolean().default(false),
  pollOptions: z.array(z.string().trim().min(1).max(120)).min(2).max(6).nullable().optional(),
});

export const FeedQuerySchema = z.object({
  scope: z.enum(["following", "discovery"]).default("discovery"),
  titleId: z.string().uuid().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const CreateCommentRequestSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  parentCommentId: z.string().uuid().nullable().optional(),
  containsSpoilers: z.boolean().default(false),
});

export const ToggleReactionRequestSchema = z.object({
  targetType: ReactionTargetTypeSchema,
  targetId: z.string().uuid(),
  kind: ReactionKindSchema,
});

export const CreateReportRequestSchema = z.object({
  targetType: ReportTargetTypeSchema,
  targetId: z.string().uuid(),
  reason: ReportReasonSchema,
  details: z.string().trim().max(2000).nullable().optional(),
});

export const AppealReportRequestSchema = z.object({
  appealNote: z.string().trim().min(5).max(2000),
});

export const ResolveModerationReportRequestSchema = z.object({
  action: ModerationActionKindSchema,
  reason: z.string().trim().min(3).max(2000),
});
