export function buildOpenApiDocument(version = "0.1.0") {
  return {
    openapi: "3.1.0",
    info: {
      title: "CineBridge First-Party API",
      version,
      description:
        "Versioned first-party REST API for CineBridge discovery, personal cinema diary, collections, and community.",
    },
    servers: [{ url: "/v1", description: "Version 1 API" }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Opaque session token for mobile/API clients.",
        },
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "cb_session",
          description: "HTTP-only secure session cookie for web clients.",
        },
      },
      schemas: {
        ApiError: {
          type: "object",
          required: ["type", "title", "status", "code", "detail", "requestId"],
          properties: {
            type: { type: "string" },
            title: { type: "string" },
            status: { type: "integer" },
            code: { type: "string" },
            detail: { type: "string" },
            requestId: { type: "string" },
            details: { type: "object" },
          },
        },
      },
    },
    paths: {
      "/auth/signup": {
        post: {
          tags: ["IAM"],
          summary: "Register a new CineBridge user account",
          responses: {
            "201": { description: "Account created with active session" },
            "400": { description: "Validation error" },
            "409": { description: "Email or username already exists" },
          },
        },
      },
      "/auth/login": {
        post: {
          tags: ["IAM"],
          summary: "Authenticate with email and password",
          responses: {
            "200": { description: "Authenticated session created" },
            "401": { description: "Invalid credentials" },
          },
        },
      },
      "/auth/refresh": {
        post: {
          tags: ["IAM"],
          summary: "Rotate the active session token",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Session rotated" },
            "401": { description: "Session missing, expired, or revoked" },
          },
        },
      },
      "/auth/logout": {
        post: {
          tags: ["IAM"],
          summary: "Revoke the current session",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "204": { description: "Session revoked" },
            "401": { description: "Unauthenticated" },
          },
        },
      },
      "/me": {
        get: {
          tags: ["IAM"],
          summary: "Get the currently authenticated user, profile, and preferences",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Authenticated user profile" },
            "401": { description: "Authentication required" },
          },
        },
      },
      "/admin/status": {
        get: {
          tags: ["Admin"],
          summary: "Admin-only system status check verifying RBAC and MFA policies",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Admin status" },
            "401": { description: "Authentication required" },
            "403": { description: "Insufficient permissions or MFA required" },
          },
        },
      },
      "/catalog/titles": {
        get: {
          tags: ["Catalog"],
          summary: "Search normalized movies and TV series with typo tolerance and faceted filters",
          responses: {
            "200": { description: "Paginated catalog results with source attributions and degradation indicators" },
          },
        },
      },
      "/catalog/titles/trending": {
        get: {
          tags: ["Catalog"],
          summary: "List trending normalized movies and TV series",
          responses: {
            "200": { description: "Trending catalog items" },
          },
        },
      },
      "/catalog/titles/{id}": {
        get: {
          tags: ["Catalog"],
          summary: "Get canonical movie or TV series detail with credits, releases, media, and provenance",
          responses: {
            "200": { description: "Canonical title detail" },
            "404": { description: "Title not found" },
          },
        },
      },
      "/series/{id}/seasons": {
        get: {
          tags: ["Series"],
          summary: "Get seasons and episodes for a canonical TV series",
          responses: {
            "200": { description: "Series seasons and episodes" },
            "404": { description: "Series not found" },
          },
        },
      },
      "/series/upcoming-episodes": {
        get: {
          tags: ["Series"],
          summary: "Get upcoming episode release calendar",
          responses: {
            "200": { description: "Upcoming episodes ordered by air date" },
          },
        },
      },
      "/admin/providers": {
        get: {
          tags: ["Admin"],
          summary: "Inspect configured providers, circuit-breaker health, and daily usage",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Provider health and usage snapshot" },
            "403": { description: "Admin access required" },
          },
        },
      },
      "/admin/sync": {
        post: {
          tags: ["Admin"],
          summary: "Trigger an idempotent provider catalog sync job",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Completed sync job summary" },
            "403": { description: "Admin access required" },
          },
        },
      },
      "/admin/merge-reviews": {
        get: {
          tags: ["Admin"],
          summary: "List pending uncertain canonical merge reviews",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Pending merge review records" },
          },
        },
      },
      "/me/watch-history": {
        get: {
          tags: ["Personal Library"],
          summary: "List the authenticated user's watch history entries",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Paginated watch history" } },
        },
      },
      "/me/watch-history/{titleId}": {
        put: {
          tags: ["Personal Library"],
          summary: "Create or update a personal watch history entry",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Upserted watch entry" } },
        },
        delete: {
          tags: ["Personal Library"],
          summary: "Delete a personal watch history entry",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Deleted" } },
        },
      },
      "/me/watch-history/stats": {
        get: {
          tags: ["Personal Library"],
          summary: "Get annual and lifetime viewing statistics",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Personal viewing statistics" } },
        },
      },
      "/me/watch-history/export": {
        get: {
          tags: ["Personal Library"],
          summary: "Export first-party watch history and ratings (omitting restricted third-party fields)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "First-party export payload" } },
        },
      },
      "/me/watch-history/import": {
        post: {
          tags: ["Personal Library"],
          summary: "Import watch history entries against canonical catalog titles",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Import summary" } },
        },
      },
      "/me/ratings/{titleId}": {
        put: {
          tags: ["Personal Library"],
          summary: "Set or update a half-star rating (0.5-5.0) for a canonical title",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Saved rating" } },
        },
        delete: {
          tags: ["Personal Library"],
          summary: "Remove a personal rating",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Deleted" } },
        },
      },
      "/series/{id}/progress": {
        get: {
          tags: ["Series"],
          summary: "Get authenticated user's episode watch progress for a TV series",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Series progress summary" } },
        },
      },
      "/series/{id}/episodes/{episodeId}/check-in": {
        post: {
          tags: ["Series"],
          summary: "Mark an episode as watched",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Updated series progress" } },
        },
        delete: {
          tags: ["Series"],
          summary: "Unmark an episode check-in",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Updated series progress" } },
        },
      },
      "/collections": {
        get: {
          tags: ["Collections"],
          summary: "List collections owned by or shared with the authenticated user",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "User collections" } },
        },
        post: {
          tags: ["Collections"],
          summary: "Create a manual, cinema memories, shared, smart, challenge, or private archive collection",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Collection created" } },
        },
      },
      "/collections/public": {
        get: {
          tags: ["Collections"],
          summary: "Discover public non-archived collections (strictly excludes private records)",
          responses: { "200": { description: "Paginated public collections" } },
        },
      },
      "/collections/shared/{token}": {
        get: {
          tags: ["Collections"],
          summary: "View an unlisted or public collection via active share token",
          responses: { "200": { description: "Shared collection detail" }, "404": { description: "Invalid or revoked link" } },
        },
      },
      "/collections/{id}": {
        get: {
          tags: ["Collections"],
          summary: "Get collection details with object-level visibility enforcement",
          responses: { "200": { description: "Collection detail" }, "403": { description: "Forbidden" }, "404": { description: "Not found" } },
        },
        patch: {
          tags: ["Collections"],
          summary: "Update collection metadata, visibility, pinning, or archiving (owner only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Updated collection" } },
        },
        delete: {
          tags: ["Collections"],
          summary: "Delete a collection (owner only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Deleted" } },
        },
      },
      "/collections/{id}/items": {
        post: {
          tags: ["Collections"],
          summary: "Add a film, TV series, or cinema visit item to a collection",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Item added" } },
        },
      },
      "/collections/{id}/items/reorder": {
        put: {
          tags: ["Collections"],
          summary: "Drag-and-drop reorder items in a collection",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Items reordered" } },
        },
      },
      "/collections/{id}/share-link": {
        post: {
          tags: ["Collections"],
          summary: "Generate or rotate a collection share token (owner only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Generated share token" } },
        },
        delete: {
          tags: ["Collections"],
          summary: "Revoke the active collection share link immediately (owner only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Share link revoked" } },
        },
      },
      "/collections/{id}/members": {
        post: {
          tags: ["Collections"],
          summary: "Invite a collaborator as viewer or editor (owner only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Collaborator invited" } },
        },
      },
      "/cinemas": {
        get: {
          tags: ["Cinema Diary"],
          summary: "Search curated or manual cinema venues by name, city, or country",
          responses: { "200": { description: "Matching cinema venues" } },
        },
        post: {
          tags: ["Cinema Diary"],
          summary: "Create a cinema venue entry (works without partner booking agreements)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Cinema venue created" } },
        },
      },
      "/cinema-visits": {
        get: {
          tags: ["Cinema Diary"],
          summary: "List authenticated user's chronological cinema visit diary",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Paginated private cinema visits" } },
        },
        post: {
          tags: ["Cinema Diary"],
          summary: "Log a new cinema visit (supports repeat screenings and collection linking)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Cinema visit recorded" } },
        },
      },
      "/cinema-visits/stats": {
        get: {
          tags: ["Cinema Diary"],
          summary: "Get private cinema diary statistics, venue recap, and spending summary",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Private diary statistics" } },
        },
      },
      "/cinema-visits/export": {
        get: {
          tags: ["Cinema Diary"],
          summary: "Export authenticated user's first-party cinema diary",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "First-party diary export" } },
        },
      },
      "/cinema-visits/{id}": {
        get: {
          tags: ["Cinema Diary"],
          summary: "Get cinema visit (owner receives private projection; allowed viewers receive sanitized public card)",
          responses: { "200": { description: "Visit detail or public visit card" }, "404": { description: "Not found" } },
        },
        patch: {
          tags: ["Cinema Diary"],
          summary: "Update cinema visit details or visibility (owner only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Updated visit" } },
        },
        delete: {
          tags: ["Cinema Diary"],
          summary: "Delete cinema visit, remove private media, and safely tombstone linked collection items",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Deleted" } },
        },
      },
      "/cinema-visits/{id}/media": {
        post: {
          tags: ["Cinema Diary"],
          summary: "Upload visit photo/ticket with magic-byte validation, malware scan, EXIF stripping, and optional ticket redaction",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Processed media stored in private bucket" } },
        },
      },
      "/cinema-visits/{id}/invites": {
        post: {
          tags: ["Cinema Diary"],
          summary: "Invite a friend to consent and optionally link their own screening visit",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Companion invite sent" } },
        },
      },
      "/social/profiles/{username}": {
        get: {
          tags: ["Social"],
          summary: "View a user's public profile, follower counts, and public review summary",
          responses: { "200": { description: "Public profile" }, "404": { description: "Not found" } },
        },
      },
      "/social/follow/{userId}": {
        post: {
          tags: ["Social"],
          summary: "Follow a user (blocked pairs rejected)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Following" } },
        },
        delete: {
          tags: ["Social"],
          summary: "Unfollow a user",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Unfollowed" } },
        },
      },
      "/social/block/{userId}": {
        post: {
          tags: ["Social"],
          summary: "Block a user and remove mutual follows",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "User blocked" } },
        },
        delete: {
          tags: ["Social"],
          summary: "Unblock a user",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "204": { description: "Unblocked" } },
        },
      },
      "/social/feed": {
        get: {
          tags: ["Social"],
          summary: "Fetch cursor-paginated following or discovery feed (filters blocked, muted, and removed content)",
          responses: { "200": { description: "Social feed page" } },
        },
      },
      "/social/posts": {
        post: {
          tags: ["Social"],
          summary: "Publish a review, recommendation, public collection, sanitized visit card, poll, or question",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Post created" } },
        },
      },
      "/social/titles/{titleId}/reviews": {
        get: {
          tags: ["Social"],
          summary: "List spoiler-aware reviews and platform aggregate rating for a canonical title",
          responses: { "200": { description: "Reviews and platform aggregate" } },
        },
        put: {
          tags: ["Social"],
          summary: "Create or edit a spoiler-marked review",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Saved review" } },
        },
      },
      "/social/reports": {
        post: {
          tags: ["Trust & Moderation"],
          summary: "Report abusive content, spam, unmarked spoilers, or copyright issues",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Report filed" } },
        },
      },
      "/admin/moderation/reports": {
        get: {
          tags: ["Trust & Moderation"],
          summary: "List open/appealed moderation reports (MODERATOR/ADMIN only)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Moderation queue" } },
        },
      },
      "/ai/consent": {
        get: {
          tags: ["AI Movie Companion"],
          summary: "Get the authenticated user's AI consent & privacy settings",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "AI consent settings" } },
        },
        patch: {
          tags: ["AI Movie Companion"],
          summary: "Update AI opt-in, private diary consent, and spoiler-safe defaults",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Updated AI consent settings" } },
        },
      },
      "/ai/chat": {
        post: {
          tags: ["AI Movie Companion"],
          summary: "Grounded conversational discovery, Upstash Vector semantic search, movie identification, and personalized/group recommendations",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: {
            "200": { description: "Grounded AI response with verified canonical Title UUIDs" },
            "403": { description: "AI Companion opted out" },
            "429": { description: "Per-user AI quota exceeded" },
          },
        },
      },
      "/ai/diary/ocr": {
        post: {
          tags: ["AI Movie Companion"],
          summary: "Redact ticket PII and extract editable cinema visit draft fields (requires user confirmation)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Editable cinema visit suggestion" } },
        },
      },
      "/ai/collections/suggest": {
        post: {
          tags: ["AI Movie Companion"],
          summary: "Suggest a grounded collection name, theme, and canonical titles (requires user confirmation)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Collection suggestion" } },
        },
      },
      "/ai/reviews/summary": {
        post: {
          tags: ["AI Movie Companion"],
          summary: "Generate a labeled spoiler-free AI summary of community reviews for a canonical title",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Spoiler-aware AI review summary" } },
        },
      },
      "/ai/recap": {
        get: {
          tags: ["AI Movie Companion"],
          summary: "Generate annual viewing recap and personalized film trivia quiz from verified watch/diary data",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Annual recap and quiz" } },
        },
      },
      "/billing/plans": {
        get: {
          tags: ["Billing & Entitlements"],
          summary: "List consumer, developer, and business subscription tiers and entitlement limits",
          responses: { "200": { description: "Plan catalog" } },
        },
      },
      "/billing/me": {
        get: {
          tags: ["Billing & Entitlements"],
          summary: "Get authenticated user's active subscription and materialized entitlements",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Subscription and entitlements" } },
        },
      },
      "/billing/checkout": {
        post: {
          tags: ["Billing & Entitlements"],
          summary: "Create a signed PaymentProvider checkout session",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Checkout session URL" } },
        },
      },
      "/billing/webhooks/stripe": {
        post: {
          tags: ["Billing & Entitlements"],
          summary: "Verified, idempotent Stripe billing webhook endpoint",
          responses: {
            "200": { description: "Webhook processed or deduplicated" },
            "401": { description: "Invalid webhook signature" },
          },
        },
      },
      "/partners/cinemas/{cinemaId}/showtimes": {
        get: {
          tags: ["Cinema Partners"],
          summary: "List authorized partner showtimes and referral links for a cinema venue",
          responses: { "200": { description: "Authorized showtimes" } },
        },
      },
      "/partners/bookings": {
        get: {
          tags: ["Cinema Partners"],
          summary: "List the authenticated user's partner bookings",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Partner bookings list" } },
        },
        post: {
          tags: ["Cinema Partners"],
          summary: "Initiate an authorized cinema partner booking referral (never marked confirmed before partner webhook)",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Initiated partner booking" } },
        },
      },
      "/partners/webhooks/{provider}": {
        post: {
          tags: ["Cinema Partners"],
          summary: "Authenticated, idempotent cinema partner booking confirmation webhook",
          responses: {
            "200": { description: "Booking state updated" },
            "401": { description: "Invalid partner webhook signature" },
          },
        },
      },
      "/admin/commercial-readiness": {
        get: {
          tags: ["Admin"],
          summary: "Evaluate Commercial Rights Gate clearance across all external catalog providers",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Commercial readiness report" } },
        },
      },
      "/clubs": {
        get: {
          tags: ["Film Clubs & Outings"],
          summary: "Browse public film clubs and clubs the authenticated user belongs to",
          responses: { "200": { description: "List of clubs" } },
        },
        post: {
          tags: ["Film Clubs & Outings"],
          summary: "Create a public or private film club",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Club created" } },
        },
      },
      "/outings": {
        get: {
          tags: ["Film Clubs & Outings"],
          summary: "List movie night outings hosted by or joined by the authenticated user",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Outings list" } },
        },
        post: {
          tags: ["Film Clubs & Outings"],
          summary: "Plan a movie night outing with date/venue polls and legal viewing mode",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "201": { description: "Outing created" } },
        },
      },
      "/me/milestones": {
        get: {
          tags: ["Film Clubs & Outings"],
          summary: "Get optional bilingual (EN/KA) film milestones and badges from verified activity",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          responses: { "200": { description: "Milestones summary" } },
        },
      },
      "/locales": {
        get: {
          tags: ["Localization"],
          summary: "List supported UI locales (en, ka), currencies, and regional calendar defaults",
          responses: { "200": { description: "Supported locales" } },
        },
      },
    },
  };
}
