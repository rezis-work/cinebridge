import { z } from "zod";

export const DeveloperScopeSchema = z.enum(["catalog:read", "releases:read", "webhooks:manage"]);

export const CreateDeveloperAccountRequestSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  websiteUrl: z.string().url().nullable().optional(),
});

export const CreateApiKeyRequestSchema = z.object({
  name: z.string().trim().min(2).max(80),
  scopes: z.array(DeveloperScopeSchema).min(1).max(5),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

export const CreateDeveloperWebhookRequestSchema = z.object({
  url: z.string().url(),
  events: z
    .array(
      z.enum([
        "catalog.title.updated",
        "catalog.release.announced",
        "developer.webhook.test",
      ]),
    )
    .min(1)
    .max(10),
});

export const DeveloperCatalogQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  type: z.enum(["MOVIE", "SERIES"]).optional(),
  yearFrom: z.coerce.number().int().min(1880).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1880).max(2100).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export function buildDeveloperOpenApiDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: "CineBridge Licensed Developer API",
      version: "1.0.0",
      description:
        "Redistributable catalog & release metadata API. Only fields with FieldProvenance.redistributable=true are emitted. Authenticate with X-API-Key.",
    },
    servers: [{ url: "/v1/developer", description: "Developer API v1" }],
    components: {
      securitySchemes: {
        apiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
        },
      },
    },
    security: [{ apiKeyAuth: [] }],
    paths: {
      "/catalog/titles": {
        get: {
          operationId: "listRedistributableTitles",
          summary: "List rights-cleared canonical titles (scope: catalog:read)",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" } },
            { name: "type", in: "query", schema: { type: "string", enum: ["MOVIE", "SERIES"] } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50 } },
          ],
          responses: {
            "200": { description: "Redistributable title projections" },
            "401": { description: "Missing, invalid, or revoked API key" },
            "403": { description: "Missing required scope" },
            "429": { description: "Monthly quota or rate limit exceeded" },
          },
        },
      },
      "/catalog/titles/{id}": {
        get: {
          operationId: "getRedistributableTitle",
          summary: "Get a single rights-cleared canonical title by UUID (scope: catalog:read)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          responses: {
            "200": { description: "Redistributable title projection" },
            "404": { description: "Title not found" },
          },
        },
      },
      "/releases/upcoming": {
        get: {
          operationId: "listUpcomingReleases",
          summary: "List upcoming episodes/releases with strict rights filtering (scope: releases:read)",
          responses: {
            "200": { description: "Upcoming release schedule" },
          },
        },
      },
    },
  };
}
