"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  Gauge,
  KeyRound,
  Loader2,
  Play,
  Plus,
  ShieldCheck,
  Terminal,
  Trash2,
  Webhook,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ApiPlayground } from "@/components/developer/api-playground";
import { apiRequest, ApiClientError } from "@/lib/api-client";

interface DevAccountDto {
  id: string;
  organizationName: string;
  websiteUrl: string | null;
  tier: string;
  status: string;
  monthlyQuota: number;
  rateLimitPerMinute: number;
}

interface ApiKeyDto {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface UsageDto {
  monthKey: string;
  totalRequests: number;
  monthlyQuota: number;
  remainingQuota: number;
  byEndpoint: Array<{ endpoint: string; requestCount: number; errorCount: number }>;
}

interface WebhookEndpointDto {
  id: string;
  url: string;
  events: string[];
  isActive: boolean;
  failureCount: number;
  lastDeliveredAt: string | null;
}

interface OpenApiSpec {
  openapi?: string;
  info?: { title?: string; version?: string; description?: string };
  paths?: Record<
    string,
    Record<
      string,
      {
        operationId?: string;
        summary?: string;
        parameters?: Array<{ name: string; in: string; required?: boolean }>;
        responses?: Record<string, { description?: string }>;
      }
    >
  >;
}

type DevTab = "keys" | "playground" | "webhooks" | "sdks";
type SdkLang = "ts" | "py" | "curl" | "webhook";

const ALL_SCOPES = [
  { id: "catalog:read", label: "catalog:read", desc: "Read rights-cleared movies & series" },
  { id: "releases:read", label: "releases:read", desc: "Read upcoming episodes & premieres" },
  { id: "webhooks:manage", label: "webhooks:manage", desc: "Manage outbound webhook deliveries" },
] as const;

const ALL_WEBHOOK_EVENTS = [
  "catalog.title.updated",
  "catalog.release.announced",
  "developer.webhook.test",
] as const;

const SDK_SNIPPETS: Record<SdkLang, { label: string; install: string; code: string }> = {
  ts: {
    label: "TypeScript SDK",
    install: "pnpm add @cinebridge/sdk",
    code: `import { CineBridgeDeveloperClient } from "@cinebridge/sdk";

const client = new CineBridgeDeveloperClient({
  apiKey: process.env.CINEBRIDGE_API_KEY!,
});

const { items } = await client.listTitles({ q: "Interstellar", limit: 10 });
const upcoming = await client.listUpcomingReleases({ limit: 15 });
console.log(items[0]?.canonicalTitle, upcoming.items.length);`,
  },
  py: {
    label: "Python SDK",
    install: "pip install cinebridge-sdk",
    code: `import os
from cinebridge_sdk import CineBridgeDeveloperClient

client = CineBridgeDeveloperClient(api_key=os.environ["CINEBRIDGE_API_KEY"])

titles = client.list_titles(q="Interstellar", limit=10)
upcoming = client.list_upcoming_releases(limit=15)
print(titles["items"][0]["canonicalTitle"], len(upcoming["items"]))`,
  },
  curl: {
    label: "cURL",
    install: "No dependencies — standard HTTPS + X-API-Key",
    code: `curl -sS "https://cinebridge-api.fly.dev/v1/developer/catalog/titles?q=Interstellar&limit=5" \\
  -H "X-API-Key: $CINEBRIDGE_API_KEY" \\
  -H "Accept: application/json"`,
  },
  webhook: {
    label: "Webhook Verify (HMAC)",
    install: "Verify X-CineBridge-Signature with HMAC-SHA256",
    code: `import { verifyCineBridgeWebhook } from "@cinebridge/sdk";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-cinebridge-signature") ?? "";

  const ok = verifyCineBridgeWebhook({
    rawBody,
    signatureHeader: signature,
    signingSecret: process.env.CINEBRIDGE_WEBHOOK_SECRET!,
  });
  if (!ok) return new Response("Invalid signature", { status: 401 });
  return Response.json({ received: true });
}`,
  },
};

export default function DeveloperPortalPage() {
  const { account } = useAuth();
  const [tab, setTab] = useState<DevTab>("keys");
  const [devAccount, setDevAccount] = useState<DevAccountDto | null>(null);
  const [keys, setKeys] = useState<ApiKeyDto[]>([]);
  const [usage, setUsage] = useState<UsageDto | null>(null);
  const [webhooks, setWebhooks] = useState<WebhookEndpointDto[]>([]);
  const [openApi, setOpenApi] = useState<OpenApiSpec | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // One-time secret banner
  const [oneTimeSecret, setOneTimeSecret] = useState<{ label: string; value: string } | null>(null);
  const [lastCreatedApiKey, setLastCreatedApiKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Registration form
  const [orgName, setOrgName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");

  // API key creation
  const [keyName, setKeyName] = useState("Production Server Key");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["catalog:read", "releases:read"]);
  const [expiresInDays, setExpiresInDays] = useState<number | "">("");
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  // Webhook creation
  const [webhookUrl, setWebhookUrl] = useState("https://example.com/webhooks/cinebridge");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    "catalog.title.updated",
    "developer.webhook.test",
  ]);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);

  // SDK / OpenAPI state
  const [sdkLang, setSdkLang] = useState<SdkLang>("ts");
  const [copiedSdk, setCopiedSdk] = useState(false);
  const [showRawOpenApi, setShowRawOpenApi] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const spec = await apiRequest<OpenApiSpec>("/v1/developer/openapi.json");
      setOpenApi(spec);

      if (!account) {
        setLoading(false);
        return;
      }

      const accRes = await apiRequest<{ account: DevAccountDto | null }>("/v1/developer/account");
      setDevAccount(accRes.account);

      if (accRes.account) {
        const [k, u, w] = await Promise.all([
          apiRequest<{ items: ApiKeyDto[] }>("/v1/developer/keys"),
          apiRequest<UsageDto>("/v1/developer/usage"),
          apiRequest<{ items: WebhookEndpointDto[] }>("/v1/developer/webhooks"),
        ]);
        setKeys(k.items ?? []);
        setUsage(u);
        setWebhooks(w.items ?? []);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load Developer Portal");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) return;
    setError(null);
    try {
      await apiRequest("/v1/developer/account", {
        method: "POST",
        body: JSON.stringify({
          organizationName: orgName.trim(),
          websiteUrl: websiteUrl.trim() || null,
        }),
      });
      setOrgName("");
      setWebsiteUrl("");
      setNotice("Developer account activated! You can now generate scoped API keys.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create developer account");
    }
  };

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope)
        ? prev.length > 1
          ? prev.filter((s) => s !== scope)
          : prev
        : [...prev, scope],
    );
  };

  const toggleWebhookEvent = (ev: string) => {
    setSelectedEvents((prev) =>
      prev.includes(ev)
        ? prev.length > 1
          ? prev.filter((item) => item !== ev)
          : prev
        : [...prev, ev],
    );
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOneTimeSecret(null);
    try {
      const res = await apiRequest<{ plaintextKey: string }>("/v1/developer/keys", {
        method: "POST",
        body: JSON.stringify({
          name: keyName.trim() || "API Key",
          scopes: selectedScopes,
          expiresInDays: expiresInDays === "" ? null : Number(expiresInDays),
        }),
      });
      setLastCreatedApiKey(res.plaintextKey);
      setOneTimeSecret({
        label: "New Scoped API Key (shown once — also loaded into Live Playground)",
        value: res.plaintextKey,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create API key");
    }
  };

  const handleRevokeKey = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/v1/developer/keys/${id}`, { method: "DELETE" });
      setConfirmRevokeId(null);
      setNotice("API key revoked immediately.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to revoke API key");
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOneTimeSecret(null);
    try {
      const res = await apiRequest<{ signingSecret: string }>("/v1/developer/webhooks", {
        method: "POST",
        body: JSON.stringify({
          url: webhookUrl.trim(),
          events: selectedEvents,
        }),
      });
      setOneTimeSecret({
        label: "Webhook HMAC Signing Secret (copy now — shown only once)",
        value: res.signingSecret,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create webhook");
    }
  };

  const handleTestWebhook = async (id: string) => {
    setError(null);
    setTestingWebhookId(id);
    try {
      const delivery = await apiRequest<{ status: string; attempts: number }>(
        `/v1/developer/webhooks/${id}/test`,
        { method: "POST" },
      );
      setNotice(
        `Test webhook dispatch finished with status: ${delivery.status} (${delivery.attempts} attempt(s)).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Webhook test failed");
    } finally {
      setTestingWebhookId(null);
    }
  };

  const handleDownloadOpenApi = () => {
    if (!openApi) return;
    const blob = new Blob([JSON.stringify(openApi, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cinebridge-developer-openapi-3.1.0.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const usagePct = usage
    ? Math.min(100, Math.round((usage.totalRequests / Math.max(1, usage.monthlyQuota)) * 100))
    : 0;
  const activeKeyCount = keys.filter((k) => !k.revokedAt).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Hero Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-teal-400/20 bg-[#0d111b] p-5 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(45,212,191,0.16),transparent_60%),radial-gradient(ellipse_55%_90%_at_0%_100%,rgba(245,184,65,0.10),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-teal-300">
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              OpenAPI 3.1.0 • Rights-Cleared Cinema Data Platform
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              CineBridge Developer Console
            </h1>
            <p className="max-w-2xl text-xs text-slate-400 sm:text-sm">
              Strictly rights-filtered canonical movie &amp; release metadata • SHA-256 hashed
              scoped keys • HMAC-signed webhooks • Official TypeScript &amp; Python SDKs.
            </p>
          </div>

          {devAccount ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-[#080b12] px-4 py-2.5 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Workspace
                </p>
                <p className="font-extrabold text-white">
                  {devAccount.organizationName}{" "}
                  <span className="ml-1 rounded-md bg-teal-500/20 px-1.5 py-0.5 text-[10px] text-teal-200">
                    {devAccount.tier}
                  </span>
                </p>
              </div>
              <Link
                href="/billing"
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-3 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
              >
                Upgrade Quota
              </Link>
            </div>
          ) : (
            <Link
              href="/billing"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-extrabold text-amber-200 hover:bg-amber-500/25"
            >
              Compare API Tiers →
            </Link>
          )}
        </div>

        {/* Telemetry Strip */}
        {devAccount && usage && (
          <div className="relative mt-5 grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-slate-400">
                  <Activity className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                  Monthly Quota ({usage.monthKey})
                </span>
                <span className="font-mono font-extrabold text-white">
                  {usage.totalRequests.toLocaleString()} / {usage.monthlyQuota.toLocaleString()}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-teal-400 transition-all"
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                <Gauge className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Rate Limit Burst
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-white">
                {devAccount.rateLimitPerMinute}{" "}
                <span className="text-xs font-normal text-slate-400">req / min</span>
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                Active Keys &amp; Webhooks
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-white">
                {activeKeyCount}{" "}
                <span className="text-xs font-normal text-slate-400">
                  keys · {webhooks.length} webhooks
                </span>
              </p>
            </div>
          </div>
        )}
      </header>

      {/* Alerts & One-Time Secret Banner */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}
      {oneTimeSecret && (
        <div className="space-y-2 rounded-2xl border border-amber-400/50 bg-[#171206] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-amber-300">{oneTimeSecret.label}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(oneTimeSecret.value);
                setCopiedKey(true);
                setTimeout(() => setCopiedKey(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
            >
              {copiedKey ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Secret
                </>
              )}
            </button>
          </div>
          <p className="break-all rounded-xl border border-white/10 bg-[#080b12] px-3 py-2 font-mono text-xs text-amber-100">
            {oneTimeSecret.value}
          </p>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav aria-label="Developer console tabs" className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["keys", "API Keys & Usage", KeyRound],
            ["playground", "Live API Playground", Terminal],
            ["webhooks", `Webhooks (${webhooks.length})`, Webhook],
            ["sdks", "SDKs & OpenAPI 3.1", BookOpen],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition ${
              tab === id
                ? "bg-amber-400 text-slate-950"
                : "border border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/40 hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      {/* ================================================================
          TAB 1: ACCOUNT REGISTRATION, SCOPED KEYS & ENDPOINT TELEMETRY
         ================================================================ */}
      {tab === "keys" && (
        <>
          {!account ? (
            <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-8 text-center">
              <KeyRound className="mx-auto h-9 w-9 text-amber-300" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-extrabold text-white">
                Sign in to create API Keys &amp; Webhooks
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Start free with 1,000 monthly API calls on the Sandbox tier, or inspect the SDKs
                and OpenAPI 3.1 spec right away.
              </p>
              <Link
                href="/login"
                className="mt-4 inline-flex rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950"
              >
                Sign in to Continue
              </Link>
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-16 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
              Loading developer workspace...
            </div>
          ) : !devAccount ? (
            <form
              onSubmit={(e) => void handleCreateAccount(e)}
              className="space-y-4 rounded-3xl border border-teal-400/25 bg-[#0d111b] p-6"
            >
              <div>
                <h2 className="text-lg font-extrabold text-white">
                  Activate Your Developer Workspace
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Instant Free Sandbox access (1,000 req/mo, 30 req/min). Upgrade anytime on{" "}
                  <Link href="/billing" className="font-bold text-amber-300 hover:underline">
                    Plans
                  </Link>
                  .
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Organization / App Name
                  </label>
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g. CinemaPulse Mobile"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Website URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://yourapp.dev"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Register Developer Account
              </button>
            </form>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
              {/* Scoped API Key Studio */}
              <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-white">
                    Scoped API Keys ({keys.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab("playground")}
                    className="text-xs font-bold text-teal-300 hover:underline"
                  >
                    Test in Playground →
                  </button>
                </div>

                <form
                  onSubmit={(e) => void handleCreateKey(e)}
                  className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_130px]">
                    <input
                      type="text"
                      value={keyName}
                      onChange={(e) => setKeyName(e.target.value)}
                      className="rounded-xl border border-white/15 bg-[#0d111b] px-3 py-2 text-xs text-white"
                      placeholder="Key label (e.g. Production Server)"
                      required
                    />
                    <select
                      aria-label="Key expiration"
                      value={expiresInDays}
                      onChange={(e) =>
                        setExpiresInDays(e.target.value === "" ? "" : Number(e.target.value))
                      }
                      className="rounded-xl border border-white/15 bg-[#0d111b] px-3 py-2 text-xs text-white"
                    >
                      <option value="">No expiry</option>
                      <option value={30}>30 days</option>
                      <option value={90}>90 days</option>
                      <option value={365}>365 days</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {ALL_SCOPES.map((s) => {
                      const active = selectedScopes.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleScope(s.id)}
                          title={s.desc}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                            active
                              ? "border-teal-400 bg-teal-500/20 text-teal-200"
                              : "border-white/10 bg-[#0d111b] text-slate-400 hover:text-white"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {s.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate Scoped Key
                  </button>
                </form>

                <ul className="space-y-2.5">
                  {keys.map((k) => (
                    <li
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3.5 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-white">{k.name}</span>
                          <code className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-amber-200">
                            {k.keyPrefix}••••••••
                          </code>
                          {k.revokedAt && (
                            <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                              Revoked
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {k.scopes.map((sc) => (
                            <span
                              key={sc}
                              className="rounded border border-teal-400/25 bg-teal-500/10 px-1.5 py-0.5 font-mono text-[10px] text-teal-200"
                            >
                              {sc}
                            </span>
                          ))}
                          <span className="text-[10px] text-slate-500">
                            · Last used:{" "}
                            {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString() : "Never"}
                          </span>
                        </div>
                      </div>

                      {!k.revokedAt &&
                        (confirmRevokeId === k.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRevokeKey(k.id)}
                              className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-extrabold text-white"
                            >
                              Confirm Revoke
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(null)}
                              className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(k.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            Revoke
                          </button>
                        ))}
                    </li>
                  ))}
                </ul>
              </section>

              {/* Endpoint Breakdown Telemetry */}
              <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5">
                <div>
                  <h2 className="text-base font-extrabold text-white">Endpoint Telemetry</h2>
                  <p className="text-xs text-slate-400">
                    Metered calls &amp; error rates across your active keys this month.
                  </p>
                </div>

                {!usage || usage.byEndpoint.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-6 text-center text-xs text-slate-400">
                    No metered API requests yet this month. Run a request in the{" "}
                    <button
                      type="button"
                      onClick={() => setTab("playground")}
                      className="font-bold text-amber-300 underline"
                    >
                      Live Playground
                    </button>{" "}
                    to see live metrics appear here!
                  </div>
                ) : (
                  <div className="space-y-3">
                    {usage.byEndpoint.map((row) => {
                      const pct = Math.max(
                        6,
                        Math.round((row.requestCount / Math.max(1, usage.totalRequests)) * 100),
                      );
                      return (
                        <div
                          key={row.endpoint}
                          className="space-y-1.5 rounded-2xl border border-white/10 bg-[#080b12] p-3"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <code className="truncate font-bold text-white">{row.endpoint}</code>
                            <span className="shrink-0 font-mono text-[11px] text-teal-300">
                              {row.requestCount} calls
                              {row.errorCount > 0 ? ` (${row.errorCount} err)` : ""}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-teal-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* ================================================================
          TAB 2: LIVE API PLAYGROUND
         ================================================================ */}
      {tab === "playground" && (
        <ApiPlayground initialApiKey={lastCreatedApiKey} onSuccessRefresh={load} />
      )}

      {/* ================================================================
          TAB 3: SIGNED OUTBOUND WEBHOOKS
         ================================================================ */}
      {tab === "webhooks" && (
        <section className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-extrabold text-white">Signed Outbound Webhooks</h2>
            <p className="text-xs text-slate-400">
              Every delivery is signed with HMAC-SHA256 in the{" "}
              <code className="text-amber-200">X-CineBridge-Signature</code> header and retries
              automatically with exponential backoff.
            </p>
          </div>

          {!devAccount ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] p-6 text-center text-xs text-slate-400">
              Activate your Developer Workspace in the <strong>API Keys &amp; Usage</strong> tab to
              register webhook endpoints.
            </div>
          ) : (
            <>
              <form
                onSubmit={(e) => void handleCreateWebhook(e)}
                className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4"
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://api.yourapp.com/webhooks/cinebridge"
                    className="flex-1 rounded-xl border border-white/15 bg-[#0d111b] px-3.5 py-2 font-mono text-xs text-white"
                    required
                  />
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Endpoint
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEBHOOK_EVENTS.map((ev) => {
                    const active = selectedEvents.includes(ev);
                    return (
                      <button
                        key={ev}
                        type="button"
                        onClick={() => toggleWebhookEvent(ev)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                          active
                            ? "border-violet-400 bg-violet-500/20 text-violet-200"
                            : "border-white/10 bg-[#0d111b] text-slate-400 hover:text-white"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
                        {ev}
                      </button>
                    );
                  })}
                </div>
              </form>

              {webhooks.length === 0 ? (
                <p className="text-xs text-slate-500">No webhook endpoints registered yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {webhooks.map((w) => (
                    <li
                      key={w.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-4 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              w.isActive
                                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                                : "border-rose-400/35 bg-rose-500/15 text-rose-200"
                            }`}
                          >
                            {w.isActive ? "Active" : "Paused"}
                          </span>
                          <code className="truncate font-bold text-white">{w.url}</code>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {w.events.map((ev) => (
                            <span
                              key={ev}
                              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                            >
                              {ev}
                            </span>
                          ))}
                          <span className="text-[10px] text-slate-500">
                            · Failures: {w.failureCount} · Last:{" "}
                            {w.lastDeliveredAt
                              ? new Date(w.lastDeliveredAt).toLocaleString()
                              : "Never"}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={testingWebhookId === w.id}
                        onClick={() => void handleTestWebhook(w.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        {testingWebhookId === w.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Send Test Event
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      {/* ================================================================
          TAB 4: SDK QUICKSTARTS & INTERACTIVE OPENAPI 3.1 EXPLORER
         ================================================================ */}
      {tab === "sdks" && (
        <div className="space-y-5">
          {/* Interactive Multi-Language SDK Studio */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-white">Official SDKs &amp; Quickstarts</h2>
                <p className="text-xs text-slate-400">{SDK_SNIPPETS[sdkLang].install}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(SDK_SNIPPETS[sdkLang].code);
                  setCopiedSdk(true);
                  setTimeout(() => setCopiedSdk(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400/50"
              >
                {copiedSdk ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Code
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(["ts", "py", "curl", "webhook"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setSdkLang(lang)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                    sdkLang === lang
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/10 bg-[#080b12] text-slate-300 hover:text-white"
                  }`}
                >
                  {SDK_SNIPPETS[lang].label}
                </button>
              ))}
            </div>

            <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-[#06080e] p-4 font-mono text-xs leading-relaxed text-emerald-300">
              {SDK_SNIPPETS[sdkLang].code}
            </pre>
          </section>

          {/* Interactive OpenAPI 3.1.0 Explorer */}
          {openApi && (
            <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    OpenAPI {openApi.openapi ?? "3.1.0"}
                  </div>
                  <h2 className="text-lg font-extrabold text-white">
                    {openApi.info?.title ?? "CineBridge Licensed Developer API"}{" "}
                    <span className="font-mono text-xs font-normal text-slate-400">
                      v{openApi.info?.version ?? "1.0.0"}
                    </span>
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRawOpenApi((v) => !v)}
                    className="rounded-xl border border-white/15 bg-[#080b12] px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                  >
                    {showRawOpenApi ? "Endpoint Cards" : "View Raw JSON"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadOpenApi}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download Spec
                  </button>
                </div>
              </div>

              {showRawOpenApi ? (
                <pre className="max-h-96 overflow-auto rounded-2xl border border-white/10 bg-[#06080e] p-4 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(openApi, null, 2)}
                </pre>
              ) : (
                <div className="space-y-3">
                  {Object.entries(openApi.paths ?? {}).map(([pathStr, methods]) =>
                    Object.entries(methods).map(([method, op]) => (
                      <div
                        key={`${method}-${pathStr}`}
                        className="rounded-2xl border border-white/10 bg-[#080b12] p-4"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-emerald-300">
                            {method}
                          </span>
                          <code className="font-mono text-xs font-bold text-white">
                            /v1/developer{pathStr}
                          </code>
                          {op.operationId && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {op.operationId}
                            </span>
                          )}
                        </div>
                        {op.summary && (
                          <p className="mt-1.5 text-xs text-slate-300">{op.summary}</p>
                        )}
                        {op.parameters && op.parameters.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {op.parameters.map((p) => (
                              <span
                                key={p.name}
                                className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-amber-200"
                              >
                                {p.name} ({p.in}
                                {p.required ? ", required" : ""})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )),
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
