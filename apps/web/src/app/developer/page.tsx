"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Code2, KeyRound, Play, Trash2, Webhook } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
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

export default function DeveloperPortalPage() {
  const { account } = useAuth();
  const [devAccount, setDevAccount] = useState<DevAccountDto | null>(null);
  const [keys, setKeys] = useState<ApiKeyDto[]>([]);
  const [usage, setUsage] = useState<UsageDto | null>(null);
  const [webhooks, setWebhooks] = useState<WebhookEndpointDto[]>([]);
  const [openApi, setOpenApi] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<string | null>(null);

  // Forms
  const [orgName, setOrgName] = useState("");
  const [keyName, setKeyName] = useState("Production Server Key");
  const [webhookUrl, setWebhookUrl] = useState("https://example.com/webhooks/cinebridge");

  const load = useCallback(async () => {
    setError(null);
    try {
      const spec = await apiRequest<Record<string, unknown>>("/v1/developer/openapi.json");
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
        setKeys(k.items);
        setUsage(u);
        setWebhooks(w.items);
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
        body: JSON.stringify({ organizationName: orgName.trim() }),
      });
      setOrgName("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create developer account");
    }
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
          scopes: ["catalog:read", "releases:read"],
        }),
      });
      setOneTimeSecret(`New API Key (copy now — shown only once): ${res.plaintextKey}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create API key");
    }
  };

  const handleRevokeKey = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/v1/developer/keys/${id}`, { method: "DELETE" });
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
          events: ["catalog.title.updated", "developer.webhook.test"],
        }),
      });
      setOneTimeSecret(`Webhook Signing Secret (copy now — shown only once): ${res.signingSecret}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create webhook");
    }
  };

  const handleTestWebhook = async (id: string) => {
    setError(null);
    try {
      const delivery = await apiRequest<{ status: string; attempts: number }>(
        `/v1/developer/webhooks/${id}/test`,
        { method: "POST" },
      );
      setOneTimeSecret(
        `Test webhook dispatch finished with status: ${delivery.status} (${delivery.attempts} attempt(s)).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Webhook test failed");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Code2 className="h-6 w-6 text-amber-400" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-white">CineBridge Developer Platform</h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Strictly rights-filtered redistributable catalog API • Hashed scoped keys • Signed
            webhooks • TypeScript &amp; Python SDKs.
          </p>
        </div>

        {devAccount && (
          <Badge variant="gold">
            {devAccount.organizationName} • {devAccount.tier}
          </Badge>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {oneTimeSecret && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-4 font-mono text-xs text-amber-200 break-all">
          {oneTimeSecret}
        </div>
      )}

      {!account ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-6 text-sm text-slate-300">
          <Link href="/login" className="font-semibold text-amber-400 hover:underline">
            Sign in
          </Link>{" "}
          to register a Developer Account, generate scoped API keys, and test signed webhooks.
        </div>
      ) : loading ? (
        <div className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-[#111521]" />
      ) : !devAccount ? (
        <form
          onSubmit={(e) => void handleCreateAccount(e)}
          className="space-y-3 rounded-2xl border border-slate-800 bg-[#111521] p-5"
        >
          <h2 className="text-base font-semibold text-white">Create Your Developer Account</h2>
          <p className="text-xs text-slate-400">
            Start on the Free Sandbox tier (1,000 requests/mo) or upgrade to the Developer tier on{" "}
            <Link href="/billing" className="text-amber-400 hover:underline">
              Plans
            </Link>
            .
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Organization or App Name"
              className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              required
            />
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Register Developer Account
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">API Keys ({keys.length})</h2>
              </div>
              {usage && (
                <span className="text-xs text-slate-400">
                  {usage.totalRequests} / {usage.monthlyQuota} calls ({usage.monthKey})
                </span>
              )}
            </div>

            <form onSubmit={(e) => void handleCreateKey(e)} className="flex gap-2">
              <input
                type="text"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                placeholder="Key name"
                required
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                Generate Key
              </button>
            </form>

            <ul className="space-y-2 text-xs">
              {keys.map((k) => (
                <li
                  key={k.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
                >
                  <div>
                    <p className="font-semibold text-white">
                      {k.name}{" "}
                      <span className="font-mono text-slate-400">({k.keyPrefix}...)</span>
                    </p>
                    <p className="mt-0.5 text-slate-400">Scopes: {k.scopes.join(", ")}</p>
                  </div>
                  {k.revokedAt ? (
                    <Badge variant="rose">Revoked</Badge>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRevokeKey(k.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2 py-1 text-rose-300 hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                Signed Outbound Webhooks ({webhooks.length})
              </h2>
            </div>

            <form onSubmit={(e) => void handleCreateWebhook(e)} className="flex gap-2">
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                required
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                Add Endpoint
              </button>
            </form>

            <ul className="space-y-2 text-xs">
              {webhooks.map((w) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-white">{w.url}</p>
                    <p className="mt-0.5 text-slate-400">Events: {w.events.join(", ")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTestWebhook(w.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-slate-200 hover:border-amber-400"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Test
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-sm font-semibold text-white">TypeScript SDK (@cinebridge/sdk v1.0.0)</h2>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-emerald-300">{`import { CineBridgeDeveloperClient } from "@cinebridge/sdk";

const client = new CineBridgeDeveloperClient({
  apiKey: process.env.CINEBRIDGE_API_KEY!,
});
const { items } = await client.listTitles({ q: "Interstellar" });`}</pre>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-sm font-semibold text-white">Python SDK (cinebridge-sdk v1.0.0)</h2>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-sky-300">{`from cinebridge_sdk import CineBridgeDeveloperClient

client = CineBridgeDeveloperClient(api_key=os.environ["CINEBRIDGE_API_KEY"])
titles = client.list_titles(q="Interstellar")`}</pre>
        </div>
      </section>

      {openApi && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <h2 className="text-sm font-semibold text-white">
            Interactive Developer OpenAPI 3.1.0 Spec (/v1/developer/openapi.json)
          </h2>
          <pre className="mt-3 max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300">
            {JSON.stringify(openApi, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
