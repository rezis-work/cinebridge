"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Film,
  HelpCircle,
  Loader2,
  RefreshCw,
  ScanSearch,
  Send,
  Sparkles,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { useAuth } from "@/components/auth-provider";

interface SuspectDto {
  titleId: string | null;
  title: string;
  releaseYear: number | null;
  mediaType: "MOVIE" | "SERIES";
  confidence: number;
  matchedClues: string[];
  reasoning: string;
  posterUrl: string | null;
  runtimeMinutes: number | null;
  genres: string[];
  director: string | null;
  viewerStatus: string | null;
}

interface InvestigateResponse {
  aiPowered: boolean;
  model: string;
  detectiveNote: string;
  clarifyingQuestion: string;
  suspects: SuspectDto[];
}

const EXAMPLE_CASES = [
  {
    label: "Train time loop & bomb",
    clues:
      "A soldier wakes up on a commuter train in someone else's body and only has 8 minutes before a bomb explodes, repeating over and over to find the bomber.",
    decade: "2010s",
  },
  {
    label: "Tattooed memory clues",
    clues:
      "A man with short-term memory loss uses polaroid photos and tattoos all over his body to hunt down his wife's killer, told backwards.",
    decade: "2000s",
  },
  {
    label: "Poor family infiltrates mansion",
    clues:
      "A struggling Korean family schemes one by one to get hired as tutors, driver, and housekeeper in a rich modernist house, and there is a secret basement.",
    decade: "2010s",
  },
  {
    label: "Work & home memories split",
    clues:
      "Office workers undergo a brain procedure so their work self has zero memory of their outside life, working in eerie white hallways refining numbers.",
    decade: "2020s",
  },
];

const DECADE_OPTIONS = ["Any Era", "Pre-1980", "1980s", "1990s", "2000s", "2010s", "2020s"] as const;

export default function SceneDetectivePage() {
  const { account } = useAuth();
  const [clues, setClues] = useState("");
  const [decade, setDecade] = useState<string>("Any Era");
  const [mediaType, setMediaType] = useState<"ANY" | "MOVIE" | "SERIES">("ANY");
  const [result, setResult] = useState<InvestigateResponse | null>(null);
  const [ruledOut, setRuledOut] = useState<string[]>([]);
  const [followUpAnswer, setFollowUpAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loggedIds, setLoggedIds] = useState<Record<string, "WATCHED" | "WATCH_LATER">>({});
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const runInvestigation = async (opts?: {
    overrideClues?: string;
    overrideDecade?: string;
    isRefinement?: boolean;
  }) => {
    const activeClues = (opts?.overrideClues ?? clues).trim();
    if (activeClues.length < 4 || loading) return;

    setLoading(true);
    setErrorMsg(null);
    const nextRuledOut = opts?.isRefinement
      ? Array.from(new Set([...ruledOut, ...(result?.suspects.map((s) => s.title) ?? [])]))
      : [];

    if (!opts?.isRefinement) {
      setRuledOut([]);
      setFollowUpAnswer("");
    } else {
      setRuledOut(nextRuledOut);
    }

    const activeDecade = opts?.overrideDecade ?? decade;

    try {
      const res = await apiRequest<InvestigateResponse>("/v1/ai/detective/investigate", {
        method: "POST",
        body: JSON.stringify({
          clues: activeClues,
          ...(activeDecade !== "Any Era" ? { decade: activeDecade } : {}),
          mediaType,
          previousSuspects: nextRuledOut,
          ...(opts?.isRefinement && followUpAnswer.trim()
            ? { followUpAnswer: followUpAnswer.trim() }
            : {}),
        }),
      });
      setResult(res);
      if (opts?.isRefinement) setFollowUpAnswer("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Investigation failed. Try again!");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLog = async (
    titleId: string,
    titleName: string,
    status: "WATCHED" | "WATCH_LATER",
  ) => {
    if (!account) {
      showToast("Sign in to log movies or add them to your Watchlist.");
      return;
    }
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({
          status,
          ...(status === "WATCHED" ? { watchedAt: new Date().toISOString() } : {}),
        }),
      });
      setLoggedIds((prev) => ({ ...prev, [titleId]: status }));
      showToast(
        status === "WATCHED"
          ? `Case closed! Logged "${titleName}" as Watched.`
          : `Added "${titleName}" to your Watchlist!`,
      );
    } catch {
      showToast("Could not update your library.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* Noir Case Header */}
      <header className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#161428] via-[#0c101b] to-[#1a1308] p-6 sm:p-8">
        <div className="max-w-2xl space-y-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
            AI Scene Detective
          </span>
          <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
            &ldquo;What Was That Movie?&rdquo;
          </h1>
          <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
            Describe any half-remembered scene, ending twist, quote, or vague vibe. CineBridge AI
            cross-references our catalog &amp; live TMDB to rank the Top 3 Suspects — and asks sharp
            follow-up questions if it misses!
          </p>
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

      {/* Clue Composer */}
      <section className="space-y-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
        <div>
          <label
            htmlFor="detective-clues"
            className="text-xs font-extrabold uppercase tracking-wider text-amber-300"
          >
            Enter Your Clues
          </label>
          <textarea
            id="detective-clues"
            rows={4}
            value={clues}
            onChange={(e) => setClues(e.target.value)}
            placeholder="e.g. There was a sci-fi movie where astronauts visit a water planet where 1 hour equals 7 years on Earth, and a robot makes jokes..."
            className="mt-2 w-full rounded-2xl border border-white/15 bg-[#080b12] p-4 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
        </div>

        {/* Era & Format Filter Chips */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {DECADE_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDecade(d)}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-bold transition ${
                  decade === d
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/10 bg-[#080b12] text-slate-300 hover:text-white"
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#080b12] p-0.5">
            {(
              [
                { id: "ANY", label: "Any" },
                { id: "MOVIE", label: "Movie" },
                { id: "SERIES", label: "Series" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMediaType(opt.id)}
                className={`rounded-lg px-3 py-1 text-[11px] font-bold transition ${
                  mediaType === opt.id
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Try a case:
            </span>
            {EXAMPLE_CASES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setClues(ex.clues);
                  setDecade(ex.decade);
                  void runInvestigation({
                    overrideClues: ex.clues,
                    overrideDecade: ex.decade,
                    isRefinement: false,
                  });
                }}
                className="rounded-full border border-white/10 bg-[#080b12] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-amber-400/45 hover:text-amber-200"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loading || clues.trim().length < 4}
            onClick={() => void runInvestigation({ isRefinement: false })}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-6 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-45"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Investigating Clues…
              </>
            ) : (
              <>
                <ScanSearch className="h-4 w-4" aria-hidden="true" />
                Identify Movie
              </>
            )}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Case Board Results */}
      {result && (
        <section className="space-y-5">
          {/* Detective Assessment Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              {result.detectiveNote}
            </span>
            {ruledOut.length > 0 && (
              <span className="text-[11px] text-amber-300/80">
                Ruled out: {ruledOut.join(", ")}
              </span>
            )}
          </div>

          {/* Top 3 Ranked Suspect Cards */}
          <div className="space-y-4">
            {result.suspects.map((sus, idx) => {
              const poster = optimizePosterUrl(sus.posterUrl, "w342");
              const localStatus = sus.titleId ? loggedIds[sus.titleId] ?? sus.viewerStatus : null;

              return (
                <article
                  key={`${sus.title}-${idx}`}
                  className={`flex flex-col gap-4 rounded-3xl border p-5 transition sm:flex-row ${
                    idx === 0
                      ? "border-amber-400/50 bg-gradient-to-r from-amber-500/10 via-[#0d111b] to-[#0d111b]"
                      : "border-white/10 bg-[#0d111b]"
                  }`}
                >
                  {/* Poster */}
                  <div className="aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-[#080b12] sm:w-32">
                    {poster ? (
                      <img
                        src={poster}
                        alt={sus.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Film className="h-8 w-8" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  {/* Suspect Dossier */}
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                            idx === 0
                              ? "bg-amber-400 text-slate-950"
                              : "border border-white/15 bg-white/5 text-slate-300"
                          }`}
                        >
                          Suspect #{idx + 1}
                        </span>
                        <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-emerald-200">
                          {sus.confidence}% Confidence
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {sus.mediaType === "SERIES" ? "TV Series" : "Movie"}
                          {sus.runtimeMinutes ? ` · ${sus.runtimeMinutes}m` : ""}
                        </span>
                      </div>
                    </div>

                    <div>
                      {sus.titleId ? (
                        <Link
                          href={`/titles/${sus.titleId}`}
                          className="text-xl font-black text-white hover:text-amber-300"
                        >
                          {sus.title}
                          {sus.releaseYear ? ` (${sus.releaseYear})` : ""}
                        </Link>
                      ) : (
                        <h2 className="text-xl font-black text-white">
                          {sus.title}
                          {sus.releaseYear ? ` (${sus.releaseYear})` : ""}
                        </h2>
                      )}
                      {(sus.director || sus.genres.length > 0) && (
                        <p className="mt-0.5 text-xs text-slate-400">
                          {sus.director ? `Dir. ${sus.director}` : ""}
                          {sus.director && sus.genres.length > 0 ? " · " : ""}
                          {sus.genres.join(" / ")}
                        </p>
                      )}
                    </div>

                    <p className="text-xs leading-relaxed text-slate-200">{sus.reasoning}</p>

                    {sus.matchedClues.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {sus.matchedClues.map((clue, cIdx) => (
                          <span
                            key={cIdx}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-200"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            {clue}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* 1-Click Case Closed Actions */}
                    {sus.titleId && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={localStatus === "WATCHED"}
                          onClick={() => void handleQuickLog(sus.titleId!, sus.title, "WATCHED")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {localStatus === "WATCHED" ? "Logged Watched ✓" : "Yes! That's It — Log Watched"}
                        </button>
                        <button
                          type="button"
                          disabled={localStatus === "WATCH_LATER"}
                          onClick={() =>
                            void handleQuickLog(sus.titleId!, sus.title, "WATCH_LATER")
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white hover:border-amber-400/45 disabled:opacity-60"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                          {localStatus === "WATCH_LATER" ? "In Watchlist ✓" : "+ Watchlist"}
                        </button>
                        <Link
                          href={`/titles/${sus.titleId}`}
                          className="rounded-xl border border-white/10 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white"
                        >
                          Open Title Page →
                        </Link>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Not Any of These? Clarifying Question Refinement Box */}
          <div className="rounded-3xl border border-sky-400/30 bg-sky-950/20 p-5">
            <div className="flex items-start gap-2.5">
              <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
              <div className="flex-1 space-y-2.5">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                    Not One of These? Let&apos;s Narrow It Down
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-white">
                    {result.clarifyingQuestion}
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={followUpAnswer}
                    onChange={(e) => setFollowUpAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && followUpAnswer.trim()) {
                        e.preventDefault();
                        void runInvestigation({ isRefinement: true });
                      }
                    }}
                    placeholder="Answer the detective's question or add another detail…"
                    className="flex-1 rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void runInvestigation({ isRefinement: true })}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : followUpAnswer.trim() ? (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {followUpAnswer.trim() ? "Rule Out & Re-Search" : "Try 3 Different Suspects"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
