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
    },
  };
}
