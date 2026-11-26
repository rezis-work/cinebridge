"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, Loader2, Play, Terminal } from "lucide-react";
import { API_BASE_URL } from "@/lib/api-client";

interface ApiPlaygroundProps {
  initialApiKey?: string | null;
  onSuccessRefresh?: () => Promise<void>;
}

type EndpointKey = "titles" | "releases";

export function ApiPlayground({ initialApiKey, onSuccessRefresh }: ApiPlaygroundProps) {
  const [endpoint, setEndpoint] = useState<EndpointKey>("titles");
  const [apiKey, setApiKey] = useState(initialApiKey ?? "");
  const [queryText, setQueryText] = useState("Interstellar");
  const [titleType, setTitleType] = useState<"" | "MOVIE" | "SERIES">("");
  const [limit, setLimit] = useState(5);

  const [busy, setBusy] = useState(false);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [responseText, setResponseText] = useState<string | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Sync newly generated key when passed in
  React.useEffect(() => {
    if (initialApiKey) setApiKey(initialApiKey);
  }, [initialApiKey]);

  const baseUrl = API_BASE_URL;
  const requestPath =
    endpoint === "titles"
      ? `/v1/developer/catalog/titles?${new URLSearchParams({
          ...(queryText.trim() ? { q: queryText.trim() } : {}),
          ...(titleType ? { type: titleType } : {}),
          limit: String(limit),
        }).toString()}`
      : `/v1/developer/releases/upcoming?limit=${limit}`;

  const fullUrl = `${baseUrl}${requestPath}`;
  const curlSnippet = `curl -sS "${fullUrl}" \\\n  -H "X-API-Key: ${apiKey.trim() || "YOUR_CINEBRIDGE_API_KEY"}"`;

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() || busy) return;
    setBusy(true);
    setStatusCode(null);
    setLatencyMs(null);
    const t0 = performance.now();
    try {
      const res = await fetch(fullUrl, {
        method: "GET",
        headers: {
          "X-API-Key": apiKey.trim(),
          Accept: "application/json",
        },
      });
      const elapsed = Math.round(performance.now() - t0);
      setStatusCode(res.status);
      setLatencyMs(elapsed);
      const raw = await res.text();
      try {
        setResponseText(JSON.stringify(JSON.parse(raw), null, 2));
      } catch {
        setResponseText(raw);
      }
      if (res.ok && onSuccessRefresh) {
        await onSuccessRefresh();
      }
    } catch (err) {
      setLatencyMs(Math.round(performance.now() - t0));
      setStatusCode(0);
      setResponseText(err instanceof Error ? err.message : "Network error");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCurl = () => {
    void navigator.clipboard.writeText(curlSnippet);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-teal-300">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            Interactive Request Runner
          </div>
          <h2 className="mt-0.5 text-lg font-extrabold text-white">Live API Playground</h2>
          <p className="text-xs text-slate-400">
            Execute real rights-filtered requests against the production CineBridge API using your
            scoped <code className="text-amber-200">X-API-Key</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyCurl}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
        >
          {copiedCurl ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Copied cURL
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy cURL
            </>
          )}
        </button>
      </div>

      <form onSubmit={(e) => void handleRun(e)} className="space-y-4">
        {/* Endpoint Switcher */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setEndpoint("titles")}
            className={`flex items-center justify-between rounded-2xl border p-3 text-left transition ${
              endpoint === "titles"
                ? "border-amber-400 bg-amber-500/15"
                : "border-white/10 bg-[#080b12] hover:border-white/25"
            }`}
          >
            <div>
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-300">
                GET
              </span>
              <span className="ml-2 font-mono text-xs font-bold text-white">/catalog/titles</span>
              <p className="mt-1 text-[11px] text-slate-400">
                Search rights-cleared canonical titles (`catalog:read`)
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setEndpoint("releases")}
            className={`flex items-center justify-between rounded-2xl border p-3 text-left transition ${
              endpoint === "releases"
                ? "border-amber-400 bg-amber-500/15"
                : "border-white/10 bg-[#080b12] hover:border-white/25"
            }`}
          >
            <div>
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-300">
                GET
              </span>
              <span className="ml-2 font-mono text-xs font-bold text-white">
                /releases/upcoming
              </span>
              <p className="mt-1 text-[11px] text-slate-400">
                Upcoming episode &amp; release feed (`releases:read`)
              </p>
            </div>
          </button>
        </div>

        {/* Key + Params */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              X-API-Key Header
            </label>
            <div className="relative mt-1">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-300"
                aria-hidden="true"
              />
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste your cb_live_... key"
                className="w-full rounded-xl border border-white/15 bg-[#080b12] py-2 pl-9 pr-3 font-mono text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                required
              />
            </div>
          </div>

          {endpoint === "titles" && (
            <>
              <div className="md:col-span-3">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Query (`q`)
                </label>
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Interstellar"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Type
                </label>
                <select
                  value={titleType}
                  onChange={(e) => setTitleType(e.target.value as "" | "MOVIE" | "SERIES")}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs text-white"
                >
                  <option value="">All</option>
                  <option value="MOVIE">MOVIE</option>
                  <option value="SERIES">SERIES</option>
                </select>
              </div>
            </>
          )}

          <div className={endpoint === "titles" ? "md:col-span-2" : "md:col-span-7"}>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Limit
            </label>
            <div className="mt-1 flex gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={limit}
                onChange={(e) => setLimit(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                className="w-20 rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busy || !apiKey.trim()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Send
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* cURL Preview */}
      <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-[#080b12] p-3.5 font-mono text-[11px] text-slate-300">
        {curlSnippet}
      </pre>

      {/* Live Response */}
      {responseText !== null && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-extrabold ${
                statusCode && statusCode >= 200 && statusCode < 300
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-400/40 bg-rose-500/15 text-rose-200"
              }`}
            >
              HTTP {statusCode ?? "ERR"}
            </span>
            {latencyMs !== null && (
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                {latencyMs} ms
              </span>
            )}
          </div>
          <pre className="max-h-80 overflow-auto rounded-2xl border border-white/10 bg-[#06080e] p-4 font-mono text-[11px] leading-relaxed text-emerald-300">
            {responseText}
          </pre>
        </div>
      )}
    </section>
  );
}
