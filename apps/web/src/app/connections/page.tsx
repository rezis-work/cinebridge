"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Film,
  GitBranch,
  Loader2,
  Puzzle,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Undo2,
  User,
  Users,
  Zap,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";

interface GraphNode {
  kind: "PERSON" | "TITLE";
  id: string;
  label: string;
  subtitle: string;
  imageUrl: string | null;
  creditsCount: number;
  viewerWatched?: boolean;
  roleLabel?: string;
}

interface PathResponse {
  connected: boolean;
  degrees: number | null;
  nodes: GraphNode[];
  edgeLabels: string[];
  watchedOnPathCount: number;
  totalTitlesOnPath: number;
}

interface HighlightsResponse {
  dailyChallenge: {
    puzzleDate: string;
    puzzleNumber: number;
    optimalHops: number;
    startPerson: GraphNode;
    targetPerson: GraphNode;
    viewerSolve: { hopsUsed: number; optimalHops: number } | null;
  } | null;
  samplePairs: Array<{
    kind: "PERSON" | "TITLE";
    degrees: number;
    from: GraphNode;
    to: GraphNode;
  }>;
  frequentCollaborators: Array<{
    personA: GraphNode;
    personB: GraphNode;
    sharedCount: number;
    sampleTitles: GraphNode[];
  }>;
  stats: {
    totalPeople: number;
    totalTitles: number;
    totalEdges: number;
  };
}

function NodePickerInput({
  kind,
  label,
  selected,
  onSelect,
}: {
  kind: "PERSON" | "TITLE";
  label: string;
  selected: GraphNode | null;
  onSelect: (node: GraphNode | null) => void;
}) {
  const [query, setQuery] = useState(selected?.label ?? "");
  const [results, setResults] = useState<GraphNode[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setQuery(selected?.label ?? "");
  }, [selected?.id, selected?.label]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || (selected && trimmed === selected.label)) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ items: GraphNode[] }>(
          `/v1/connections/search?kind=${kind}&q=${encodeURIComponent(trimmed)}`,
        );
        setResults(res.items ?? []);
        setOpen(true);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, kind, selected]);

  return (
    <div className="relative flex-1">
      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (selected) onSelect(null);
          }}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          placeholder={
            kind === "PERSON" ? "Search actor or director…" : "Search movie or series…"
          }
          className="w-full rounded-2xl border border-white/15 bg-[#080b12] py-2.5 pl-9 pr-3 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>
      {open && results.length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-60 overflow-y-auto rounded-2xl border border-white/15 bg-[#0e1320] p-1.5 shadow-2xl">
          {results.map((item) => {
            const img = item.imageUrl
              ? item.kind === "TITLE"
                ? optimizePosterUrl(item.imageUrl, "w185")
                : item.imageUrl
              : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item);
                  setQuery(item.label);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-amber-400/20 hover:text-amber-100"
              >
                <div className="h-9 w-7 shrink-0 overflow-hidden rounded-lg bg-[#161c2d]">
                  {img ? (
                    <img src={img} alt={item.label} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-500">
                      {item.kind === "PERSON" ? (
                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-white">{item.label}</p>
                  <p className="truncate text-[10px] text-slate-400">
                    {item.subtitle} · {item.creditsCount}{" "}
                    {item.kind === "PERSON" ? "credits" : "cast & crew"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SixDegreesPage() {
  const [activeTab, setActiveTab] = useState<"explorer" | "challenge">("explorer");
  const [highlights, setHighlights] = useState<HighlightsResponse | null>(null);
  const [loadingHighlights, setLoadingHighlights] = useState(true);

  // Explorer state
  const [searchKind, setSearchKind] = useState<"PERSON" | "TITLE">("PERSON");
  const [fromNode, setFromNode] = useState<GraphNode | null>(null);
  const [toNode, setToNode] = useState<GraphNode | null>(null);
  const [pathResult, setPathResult] = useState<PathResponse | null>(null);
  const [loadingPath, setLoadingPath] = useState(false);

  // Link It! Challenge state
  const [isDailyChallenge, setIsDailyChallenge] = useState(true);
  const [challengeStart, setChallengeStart] = useState<GraphNode | null>(null);
  const [challengeTarget, setChallengeTarget] = useState<GraphNode | null>(null);
  const [challengeOptimal, setChallengeOptimal] = useState<number>(2);
  const [chain, setChain] = useState<GraphNode[]>([]);
  const [neighbors, setNeighbors] = useState<GraphNode[]>([]);
  const [neighborFilter, setNeighborFilter] = useState("");
  const [loadingNeighbors, setLoadingNeighbors] = useState(false);
  const [challengeSolved, setChallengeSolved] = useState(false);
  const [revealedOptimalPath, setRevealedOptimalPath] = useState<PathResponse | null>(null);

  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadNeighbors = useCallback(async (node: GraphNode) => {
    setLoadingNeighbors(true);
    setNeighborFilter("");
    try {
      const res = await apiRequest<{ items: GraphNode[] }>(
        `/v1/connections/node/${node.kind}/${node.id}/neighbors`,
      );
      setNeighbors(res.items ?? []);
    } catch {
      setNeighbors([]);
    } finally {
      setLoadingNeighbors(false);
    }
  }, []);

  const initChallenge = useCallback(
    (start: GraphNode, target: GraphNode, optimalHops: number, dailyFlag: boolean) => {
      setIsDailyChallenge(dailyFlag);
      setChallengeStart(start);
      setChallengeTarget(target);
      setChallengeOptimal(optimalHops);
      setChain([start]);
      setChallengeSolved(false);
      setRevealedOptimalPath(null);
      void loadNeighbors(start);
    },
    [loadNeighbors],
  );

  const runPathSearch = useCallback(
    async (kind: "PERSON" | "TITLE", from: GraphNode, to: GraphNode) => {
      setLoadingPath(true);
      try {
        const res = await apiRequest<PathResponse>(
          `/v1/connections/path?kind=${kind}&fromId=${from.id}&toId=${to.id}`,
        );
        setPathResult(res);
      } catch {
        setPathResult(null);
        showToast("Could not compute path right now.");
      } finally {
        setLoadingPath(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    const load = async () => {
      setLoadingHighlights(true);
      try {
        const res = await apiRequest<HighlightsResponse>("/v1/connections/highlights");
        setHighlights(res);
        // Auto-load the first sample pair in Explorer so the page opens with a dazzling live chain!
        const firstSample = res.samplePairs[0];
        if (firstSample?.from && firstSample?.to) {
          setSearchKind(firstSample.kind);
          setFromNode(firstSample.from);
          setToNode(firstSample.to);
          void runPathSearch(firstSample.kind, firstSample.from, firstSample.to);
        }
        if (res.dailyChallenge) {
          initChallenge(
            res.dailyChallenge.startPerson,
            res.dailyChallenge.targetPerson,
            res.dailyChallenge.optimalHops,
            true,
          );
        }
      } catch {
        setHighlights(null);
      } finally {
        setLoadingHighlights(false);
      }
    };
    void load();
  }, [runPathSearch, initChallenge]);

  const handleStepPick = async (picked: GraphNode) => {
    if (challengeSolved || !challengeTarget || !challengeStart) return;
    const nextChain = [...chain, picked];
    setChain(nextChain);

    if (picked.kind === "PERSON" && picked.id === challengeTarget.id) {
      setChallengeSolved(true);
      setNeighbors([]);
      const hopsUsed = Math.floor((nextChain.length - 1) / 2);
      const pathTitleIds = nextChain.filter((n) => n.kind === "TITLE").map((n) => n.id);
      try {
        await apiRequest("/v1/connections/challenge/complete", {
          method: "POST",
          body: JSON.stringify({
            startPersonId: challengeStart.id,
            endPersonId: challengeTarget.id,
            pathTitleIds,
            hopsUsed,
            optimalHops: challengeOptimal,
            isDaily: isDailyChallenge,
          }),
        });
      } catch {
        // Non-fatal
      }
      showToast(
        hopsUsed <= challengeOptimal
          ? `⚡ Optimal solve in ${hopsUsed} ${hopsUsed === 1 ? "hop" : "hops"}!`
          : `🎉 Connected in ${hopsUsed} hops (Optimal was ${challengeOptimal})!`,
      );
      return;
    }

    void loadNeighbors(picked);
  };

  const handleUndoStep = () => {
    if (chain.length <= 1 || challengeSolved) return;
    const nextChain = chain.slice(0, -1);
    setChain(nextChain);
    const last = nextChain[nextChain.length - 1];
    if (last) void loadNeighbors(last);
  };

  const handleRevealOptimal = async () => {
    if (!challengeStart || !challengeTarget) return;
    try {
      const res = await apiRequest<PathResponse>(
        `/v1/connections/path?kind=PERSON&fromId=${challengeStart.id}&toId=${challengeTarget.id}`,
      );
      setRevealedOptimalPath(res);
    } catch {
      showToast("Could not reveal optimal path.");
    }
  };

  const handleNewRandomChallenge = async () => {
    setLoadingNeighbors(true);
    try {
      const res = await apiRequest<{
        optimalHops: number;
        startPerson: GraphNode;
        targetPerson: GraphNode;
      }>("/v1/connections/practice-pair");
      initChallenge(res.startPerson, res.targetPerson, res.optimalHops, false);
    } catch {
      showToast("Could not generate a new pair.");
      setLoadingNeighbors(false);
    }
  };

  const handleShareChain = async (text: string) => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Six Degrees of Cinema · CineBridge", text });
        return;
      }
    } catch {
      // Fallback
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast("Copied to clipboard!");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      showToast("Could not copy.");
    }
  };

  const currentChallengeNode = chain[chain.length - 1] ?? null;
  const filteredNeighbors = neighbors.filter((n) =>
    neighborFilter.trim()
      ? n.label.toLowerCase().includes(neighborFilter.trim().toLowerCase())
      : true,
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Header Hero */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#161229] via-[#0d111b] to-[#1a1308] p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                Six Degrees of Cinema
              </span>
              {highlights && (
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                  {highlights.stats.totalPeople.toLocaleString()} stars ·{" "}
                  {highlights.stats.totalTitles.toLocaleString()} films ·{" "}
                  {highlights.stats.totalEdges.toLocaleString()} links
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              Connect Any Two Stars or Films
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Trace the shortest cast-and-crew chain between any two artists or movies in our live
              cinema graph — or test your movie brain in the daily <strong>Link It!</strong> puzzle!
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="flex gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("explorer")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                activeTab === "explorer"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              Path Explorer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("challenge")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                activeTab === "challenge"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
              Link It! Puzzle
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-amber-400/40 bg-[#121725] px-4 py-2.5 text-xs font-bold text-amber-100 shadow-2xl sm:bottom-6"
        >
          {toast}
        </div>
      )}

      {/* ========================================================
          TAB 1: SHORTEST-PATH EXPLORER
         ======================================================== */}
      {activeTab === "explorer" && (
        <div className="space-y-6">
          {/* Search Controls Card */}
          <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#080b12] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSearchKind("PERSON");
                    setFromNode(null);
                    setToNode(null);
                    setPathResult(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    searchKind === "PERSON"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  Actors &amp; Directors
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchKind("TITLE");
                    setFromNode(null);
                    setToNode(null);
                    setPathResult(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    searchKind === "TITLE"
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  Movies &amp; Series
                </button>
              </div>

              <span className="text-[11px] text-slate-400">
                Powered by live BFS across cast &amp; crew credits
              </span>
            </div>

            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <NodePickerInput
                kind={searchKind}
                label={searchKind === "PERSON" ? "Start Actor / Director" : "Start Movie / Series"}
                selected={fromNode}
                onSelect={setFromNode}
              />

              <button
                type="button"
                aria-label="Swap endpoints"
                onClick={() => {
                  const a = fromNode;
                  setFromNode(toNode);
                  setToNode(a);
                }}
                className="flex h-10 w-10 shrink-0 items-center justify-center self-center rounded-2xl border border-white/15 bg-[#121725] text-slate-300 hover:border-amber-400/45 hover:text-amber-200 md:self-end"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <NodePickerInput
                kind={searchKind}
                label={
                  searchKind === "PERSON" ? "Target Actor / Director" : "Target Movie / Series"
                }
                selected={toNode}
                onSelect={setToNode}
              />

              <button
                type="button"
                disabled={!fromNode || !toNode || loadingPath}
                onClick={() => {
                  if (fromNode && toNode) void runPathSearch(searchKind, fromNode, toNode);
                }}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-45"
              >
                {loadingPath ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="h-4 w-4" aria-hidden="true" />
                )}
                Find Connection
              </button>
            </div>

            {/* 1-Click Live Sample Pairings */}
            {highlights && highlights.samplePairs.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Try instant pairs:
                </span>
                {highlights.samplePairs.map((p, idx) =>
                  p.from && p.to ? (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSearchKind(p.kind);
                        setFromNode(p.from);
                        setToNode(p.to);
                        void runPathSearch(p.kind, p.from, p.to);
                      }}
                      className="rounded-full border border-white/10 bg-[#080b12] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
                    >
                      {p.from.label} → {p.to.label}
                    </button>
                  ) : null,
                )}
              </div>
            )}
          </div>

          {/* Visual Node-and-Poster Chain Result */}
          {loadingPath || loadingHighlights ? (
            <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-16 text-xs text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Traversing CineBridge credit graph…
            </div>
          ) : pathResult ? (
            <div className="rounded-3xl border border-amber-400/25 bg-gradient-to-b from-[#13182a] via-[#0d111b] to-[#0d111b] p-5 sm:p-6">
              {pathResult.connected ? (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-extrabold text-emerald-200">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {pathResult.degrees}{" "}
                        {pathResult.degrees === 1 ? "Degree" : "Degrees"} of Separation!
                      </span>
                      {pathResult.totalTitlesOnPath > 0 && (
                        <p className="mt-1.5 text-xs text-slate-400">
                          You&apos;ve watched{" "}
                          <strong className="text-amber-300">
                            {pathResult.watchedOnPathCount} / {pathResult.totalTitlesOnPath}
                          </strong>{" "}
                          connecting films on this chain.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const summary = pathResult.nodes.map((n) => n.label).join(" → ");
                        void handleShareChain(
                          `🔗 Six Degrees of Cinema (${pathResult.degrees} ${pathResult.degrees === 1 ? "degree" : "degrees"}):\n${summary}\nhttps://cinebridge-delta.vercel.app/connections`,
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400 hover:text-slate-950"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copied ? "Copied!" : "Share Chain"}
                    </button>
                  </div>

                  {/* Alternating Horizontal/Responsive Visual Chain */}
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {pathResult.nodes.map((node, idx) => {
                      const img = node.imageUrl
                        ? node.kind === "TITLE"
                          ? optimizePosterUrl(node.imageUrl, "w185")
                          : node.imageUrl
                        : null;
                      const href =
                        node.kind === "PERSON" ? `/people/${node.id}` : `/titles/${node.id}`;
                      const edgeLabel = pathResult.edgeLabels[idx];

                      return (
                        <React.Fragment key={`${node.kind}-${node.id}-${idx}`}>
                          <Link
                            href={href}
                            className={`group relative flex w-36 flex-col items-center rounded-2xl border p-3 text-center transition hover:-translate-y-1 ${
                              node.kind === "PERSON"
                                ? "border-sky-400/30 bg-[#0d1424] hover:border-sky-400"
                                : "border-amber-400/35 bg-[#15121e] hover:border-amber-400"
                            }`}
                          >
                            {node.kind === "TITLE" && node.viewerWatched && (
                              <span className="absolute right-2 top-2 rounded-full bg-emerald-500 p-1 text-slate-950 shadow">
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                              </span>
                            )}
                            <div
                              className={`overflow-hidden border border-white/15 bg-[#080b12] ${
                                node.kind === "PERSON"
                                  ? "h-20 w-20 rounded-full"
                                  : "aspect-[2/3] w-20 rounded-xl"
                              }`}
                            >
                              {img ? (
                                <img
                                  src={img}
                                  alt={node.label}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-500">
                                  {node.kind === "PERSON" ? (
                                    <User className="h-7 w-7" aria-hidden="true" />
                                  ) : (
                                    <Film className="h-7 w-7" aria-hidden="true" />
                                  )}
                                </div>
                              )}
                            </div>
                            <p className="mt-2 line-clamp-2 text-xs font-extrabold text-white group-hover:text-amber-300">
                              {node.label}
                            </p>
                            {node.subtitle && (
                              <p className="mt-0.5 text-[10px] text-slate-400">{node.subtitle}</p>
                            )}
                          </Link>

                          {edgeLabel && (
                            <div className="flex flex-col items-center gap-1 px-1">
                              <span className="max-w-[110px] truncate rounded-full border border-white/10 bg-[#080b12] px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                {edgeLabel}
                              </span>
                              <ArrowRight
                                className="h-4 w-4 text-amber-400"
                                aria-hidden="true"
                              />
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="py-8 text-center">
                  <p className="text-sm font-extrabold text-white">
                    No connection found within 6 degrees in our current catalog.
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Try connecting more popular stars or try one of the instant pairs above!
                  </p>
                </div>
              )}
            </div>
          ) : null}

          {/* Frequent Collaborators Spotlight */}
          {highlights && highlights.frequentCollaborators.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <h2 className="text-base font-extrabold text-white">
                  Iconic Frequent Collaborators in Our Catalog
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {highlights.frequentCollaborators.map((duo, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-white/10 bg-[#0d111b] p-4 transition hover:border-amber-400/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/people/${duo.personA.id}`}
                          className="text-xs font-extrabold text-white hover:text-amber-300"
                        >
                          {duo.personA.label}
                        </Link>
                        <span className="text-amber-400">×</span>
                        <Link
                          href={`/people/${duo.personB.id}`}
                          className="text-xs font-extrabold text-white hover:text-amber-300"
                        >
                          {duo.personB.label}
                        </Link>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-200">
                        {duo.sharedCount} films
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {duo.sampleTitles.map((t) => (
                        <Link
                          key={t.id}
                          href={`/titles/${t.id}`}
                          className="rounded-lg border border-white/10 bg-[#080b12] px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-amber-400/40 hover:text-amber-200"
                        >
                          {t.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          TAB 2: "LINK IT!" INTERACTIVE PATH PUZZLE
         ======================================================== */}
      {activeTab === "challenge" && (
        <div className="space-y-5">
          {!challengeStart || !challengeTarget ? (
            <div className="flex items-center justify-center rounded-3xl border border-white/10 bg-[#0d111b] py-16 text-xs text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Preparing today&apos;s Six Degrees challenge…
            </div>
          ) : (
            <>
              {/* Challenge Goal Header */}
              <div className="rounded-3xl border border-amber-400/30 bg-gradient-to-r from-[#13192c] via-[#0d111b] to-[#1a1308] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-400 px-3 py-1 text-[10px] font-black uppercase text-slate-950">
                      {isDailyChallenge
                        ? `Daily Challenge #${highlights?.dailyChallenge?.puzzleNumber ?? 1}`
                        : "Endless Practice"}
                    </span>
                    <span className="text-xs font-bold text-slate-300">
                      Optimal target:{" "}
                      <strong className="text-amber-300">
                        {challengeOptimal} {challengeOptimal === 1 ? "movie hop" : "movie hops"}
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!challengeSolved && chain.length > 1 && (
                      <button
                        type="button"
                        onClick={handleUndoStep}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white"
                      >
                        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Undo
                      </button>
                    )}
                    {!challengeSolved && (
                      <button
                        type="button"
                        onClick={() => void handleRevealOptimal()}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-amber-200 hover:border-amber-400/45"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Show Optimal
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleNewRandomChallenge()}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400/45"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Random Pair
                    </button>
                  </div>
                </div>

                {/* Start -> Live Chain -> Target Strip */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/35 p-4">
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-14 overflow-hidden rounded-full border-2 border-sky-400 bg-[#080b12]">
                      {challengeStart.imageUrl ? (
                        <img
                          src={challengeStart.imageUrl}
                          alt={challengeStart.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sky-300">
                          <User className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-sky-300">Start</p>
                      <p className="text-sm font-black text-white">{challengeStart.label}</p>
                    </div>
                  </div>

                  {/* Growing Chain Breadcrumbs */}
                  <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5">
                    {chain.map((n, i) => (
                      <React.Fragment key={`${n.id}-${i}`}>
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                            n.kind === "PERSON"
                              ? "border-sky-400/35 bg-sky-500/15 text-sky-100"
                              : "border-amber-400/35 bg-amber-500/15 text-amber-100"
                          }`}
                        >
                          {n.label}
                        </span>
                        {i < chain.length - 1 && (
                          <ArrowRight className="h-3 w-3 text-slate-500" aria-hidden="true" />
                        )}
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase text-amber-300">Target</p>
                      <p className="text-sm font-black text-white">{challengeTarget.label}</p>
                    </div>
                    <div className="h-14 w-14 overflow-hidden rounded-full border-2 border-amber-400 bg-[#080b12]">
                      {challengeTarget.imageUrl ? (
                        <img
                          src={challengeTarget.imageUrl}
                          alt={challengeTarget.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-amber-300">
                          <User className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Victory Banner */}
              {challengeSolved && (
                <div className="rounded-3xl border border-emerald-400/40 bg-emerald-950/30 p-6 text-center">
                  <CheckCircle2
                    className="mx-auto h-10 w-10 text-emerald-300"
                    aria-hidden="true"
                  />
                  <h2 className="mt-2 text-2xl font-black text-white">
                    Connection Complete in {Math.floor((chain.length - 1) / 2)}{" "}
                    {Math.floor((chain.length - 1) / 2) === 1 ? "Hop" : "Hops"}!
                  </h2>
                  <p className="mt-1 text-xs text-emerald-200">
                    {Math.floor((chain.length - 1) / 2) <= challengeOptimal
                      ? "⚡ Optimal Path Achieved! You matched CineBridge's shortest possible chain."
                      : `Optimal shortest path was ${challengeOptimal} hops.`}
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const hops = Math.floor((chain.length - 1) / 2);
                        const badge = hops <= challengeOptimal ? "⚡ Optimal!" : "🔗 Solved!";
                        void handleShareChain(
                          `🔗 CineBridge Six Degrees — ${challengeStart.label} → ${challengeTarget.label}\nConnected in ${hops} ${hops === 1 ? "hop" : "hops"} ${badge}\nhttps://cinebridge-delta.vercel.app/connections`,
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Share Result
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleNewRandomChallenge()}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-white/20"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Play Next Pair →
                    </button>
                  </div>
                </div>
              )}

              {/* Revealed Optimal Hint Box */}
              {revealedOptimalPath && revealedOptimalPath.connected && (
                <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-100">
                  <p className="font-extrabold text-amber-300">
                    Optimal Shortest Path ({revealedOptimalPath.degrees} hops):
                  </p>
                  <p className="mt-1 font-semibold">
                    {revealedOptimalPath.nodes.map((n) => n.label).join(" → ")}
                  </p>
                </div>
              )}

              {/* Step Picker Grid */}
              {!challengeSolved && currentChallengeNode && (
                <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-5">
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Step {chain.length}
                      </p>
                      <h3 className="text-base font-extrabold text-white">
                        {currentChallengeNode.kind === "PERSON"
                          ? `Pick a film featuring ${currentChallengeNode.label}`
                          : `Pick a co-star or director from ${currentChallengeNode.label}`}
                      </h3>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={neighborFilter}
                        onChange={(e) => setNeighborFilter(e.target.value)}
                        placeholder="Filter options…"
                        className="w-full rounded-xl border border-white/10 bg-[#080b12] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {loadingNeighbors ? (
                    <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                      <Loader2
                        className="mr-2 h-5 w-5 animate-spin text-amber-400"
                        aria-hidden="true"
                      />
                      Loading connected {currentChallengeNode.kind === "PERSON" ? "films" : "cast"}…
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                      {filteredNeighbors.map((item) => {
                        const isWinningTarget =
                          item.kind === "PERSON" && item.id === challengeTarget.id;
                        const img = item.imageUrl
                          ? item.kind === "TITLE"
                            ? optimizePosterUrl(item.imageUrl, "w185")
                            : item.imageUrl
                          : null;

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void handleStepPick(item)}
                            className={`group flex flex-col items-center rounded-2xl border p-3 text-center transition hover:-translate-y-0.5 ${
                              isWinningTarget
                                ? "border-emerald-400 bg-emerald-500/20 shadow-lg shadow-emerald-500/20"
                                : "border-white/10 bg-[#080b12] hover:border-amber-400/60"
                            }`}
                          >
                            <div
                              className={`overflow-hidden border border-white/10 bg-[#121725] ${
                                item.kind === "PERSON"
                                  ? "h-16 w-16 rounded-full"
                                  : "aspect-[2/3] w-20 rounded-xl"
                              }`}
                            >
                              {img ? (
                                <img
                                  src={img}
                                  alt={item.label}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-500">
                                  {item.kind === "PERSON" ? (
                                    <User className="h-6 w-6" aria-hidden="true" />
                                  ) : (
                                    <Film className="h-6 w-6" aria-hidden="true" />
                                  )}
                                </div>
                              )}
                            </div>
                            <p className="mt-2 line-clamp-2 text-xs font-extrabold text-white group-hover:text-amber-300">
                              {item.label}
                            </p>
                            {isWinningTarget ? (
                              <span className="mt-1 rounded-full bg-emerald-400 px-2 py-0.5 text-[9px] font-black uppercase text-slate-950">
                                🎯 Target! Tap to Win
                              </span>
                            ) : (
                              <p className="mt-0.5 truncate text-[10px] text-slate-400">
                                {item.roleLabel ?? item.subtitle}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
