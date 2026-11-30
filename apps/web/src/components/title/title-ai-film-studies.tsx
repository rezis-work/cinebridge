"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Brain,
  CheckCircle2,
  Eye,
  Heart,
  HelpCircle,
  Loader2,
  MessageSquare,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";

interface BeforeWatchData {
  mode: "before_watch";
  aiPowered: boolean;
  headline: string;
  summary: string;
  thingsToNotice: string[];
  themes: string[];
  vibeTags: string[];
  bestWayToWatch: string;
}

interface EndingExplainedData {
  mode: "ending_explained";
  aiPowered: boolean;
  headline: string;
  summary: string;
  finalSceneBreakdown: string;
  keySymbols: Array<{ symbol: string; meaning: string }>;
  fanTheories: string[];
  lingeringQuestion: string;
}

interface MadeForYouData {
  mode: "made_for_you";
  personalized: boolean;
  aiPowered: boolean;
  headline: string;
  matchPercent: number;
  verdict: string;
  whyYouWillLoveIt: string[];
  potentialCaveats: string[];
  closestFromYourHistory: string[];
}

interface AskMessage {
  role: "user" | "assistant";
  content: string;
  containsSpoilers?: boolean;
  suggestedFollowUps?: string[];
}

interface TitleAIFilmStudiesProps {
  titleId: string;
  titleName: string;
  isSignedIn: boolean;
}

const STARTER_QUESTIONS = [
  "What does the final scene really mean?",
  "What subtle foreshadowing or hidden details should I look for?",
  "How does the director's visual style reflect the main theme?",
];

export function TitleAIFilmStudies({
  titleId,
  titleName,
  isSignedIn,
}: TitleAIFilmStudiesProps) {
  const [activeTab, setActiveTab] = useState<
    "before_watch" | "ending_explained" | "made_for_you" | "ask"
  >("before_watch");

  const [beforeWatch, setBeforeWatch] = useState<BeforeWatchData | null>(null);
  const [endingData, setEndingData] = useState<EndingExplainedData | null>(null);
  const [endingUnlocked, setEndingUnlocked] = useState(false);
  const [madeForYou, setMadeForYou] = useState<MadeForYouData | null>(null);
  const [loadingTab, setLoadingTab] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Ask follow-up state
  const [askInput, setAskInput] = useState("");
  const [askMessages, setAskMessages] = useState<AskMessage[]>([]);
  const [asking, setAsking] = useState(false);

  const fetchTabData = async (tab: "before_watch" | "ending_explained" | "made_for_you") => {
    setErrorMsg(null);
    if (tab === "before_watch" && beforeWatch) return;
    if (tab === "ending_explained" && endingData) return;
    if (tab === "made_for_you" && madeForYou) return;

    setLoadingTab(tab);
    try {
      const res = await apiRequest<BeforeWatchData | EndingExplainedData | MadeForYouData>(
        `/v1/ai/titles/${titleId}/study`,
        {
          method: "POST",
          body: JSON.stringify({ mode: tab }),
        },
      );
      if (res.mode === "before_watch") setBeforeWatch(res);
      else if (res.mode === "ending_explained") setEndingData(res);
      else if (res.mode === "made_for_you") setMadeForYou(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not generate AI Film Studies guide.");
    } finally {
      setLoadingTab(null);
    }
  };

  const handleSelectTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
    if (tab === "before_watch" || tab === "made_for_you") {
      void fetchTabData(tab);
    } else if (tab === "ending_explained" && endingUnlocked) {
      void fetchTabData("ending_explained");
    }
  };

  const handleAskQuestion = async (rawQ?: string) => {
    const q = (rawQ ?? askInput).trim();
    if (!q || asking) return;
    setAsking(true);
    setErrorMsg(null);
    const nextHistory = [...askMessages, { role: "user" as const, content: q }];
    setAskMessages(nextHistory);
    setAskInput("");
    try {
      const res = await apiRequest<{
        answer: string;
        containsSpoilers: boolean;
        suggestedFollowUps: string[];
      }>(`/v1/ai/titles/${titleId}/study`, {
        method: "POST",
        body: JSON.stringify({
          mode: "ask",
          question: q,
          history: askMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      setAskMessages([
        ...nextHistory,
        {
          role: "assistant",
          content: res.answer,
          containsSpoilers: res.containsSpoilers,
          suggestedFollowUps: res.suggestedFollowUps,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not answer that question right now.");
    } finally {
      setAsking(false);
    }
  };

  return (
    <section
      aria-labelledby="ai-film-studies-heading"
      className="overflow-hidden rounded-3xl border border-amber-400/20 bg-gradient-to-br from-[#141226] via-[#0d1018] to-[#161109] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
            <Brain className="h-3 w-3" aria-hidden="true" />
            AI Film Studies Companion
          </span>
          <h2 id="ai-film-studies-heading" className="mt-1.5 text-lg font-extrabold text-white">
            Deep Dive Into {titleName}
          </h2>
        </div>

        {/* 4 Interactive Mode Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1">
          {(
            [
              { id: "before_watch", label: "Before You Watch", icon: Sparkles },
              { id: "ending_explained", label: "Ending Explained", icon: ShieldAlert },
              { id: "made_for_you", label: "Made For You?", icon: Target },
              { id: "ask", label: "Ask a Scene", icon: MessageSquare },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                  active
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: BEFORE YOU WATCH */}
      {activeTab === "before_watch" && (
        <div className="mt-5">
          {loadingTab === "before_watch" ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-300">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Curating your spoiler-free pre-watch guide…
            </div>
          ) : beforeWatch ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-200">
                    100% Spoiler-Free
                  </span>
                  {beforeWatch.vibeTags.map((v) => (
                    <span
                      key={v}
                      className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-slate-300"
                    >
                      {v}
                    </span>
                  ))}
                </div>
                <h3 className="mt-2 text-base font-extrabold text-white">{beforeWatch.headline}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{beforeWatch.summary}</p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    Things To Notice While Watching
                  </p>
                  <ul className="mt-2.5 space-y-2 text-xs text-slate-200">
                    {beforeWatch.thingsToNotice.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                      Core Themes
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {beforeWatch.themes.map((th) => (
                        <span
                          key={th}
                          className="rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-200"
                        >
                          {th}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="border-t border-white/[0.08] pt-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                      Best Way To Watch
                    </p>
                    <p className="mt-1 text-xs text-slate-300">{beforeWatch.bestWayToWatch}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/25 py-8 text-center">
              <Sparkles className="h-7 w-7 text-amber-300" aria-hidden="true" />
              <p className="mt-2 text-xs font-bold text-white">
                Get a spoiler-free Film Studies briefing before pressing play
              </p>
              <p className="mt-0.5 max-w-md text-[11px] text-slate-400">
                Visual motifs, core themes, and optimal viewing tips tailored for {titleName}.
              </p>
              <button
                type="button"
                onClick={() => void fetchTabData("before_watch")}
                className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Generate Pre-Watch Guide
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ENDING EXPLAINED (BEHIND SPOILER SHIELD!) */}
      {activeTab === "ending_explained" && (
        <div className="mt-5">
          {!endingUnlocked ? (
            <div className="rounded-2xl border border-rose-400/35 bg-rose-950/20 p-6 text-center">
              <ShieldAlert className="mx-auto h-9 w-9 text-rose-300" aria-hidden="true" />
              <h3 className="mt-2.5 text-base font-extrabold text-white">
                Spoiler Shield Active — Ending &amp; Twist Breakdown
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-300">
                This section breaks down the climax, final shot symbolism, and major fan theories
                for <strong>{titleName}</strong>. Only unlock if you&apos;ve finished watching!
              </p>
              <button
                type="button"
                onClick={() => {
                  setEndingUnlocked(true);
                  void fetchTabData("ending_explained");
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-rose-400"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                I&apos;ve Seen It — Explain the Ending
              </button>
            </div>
          ) : loadingTab === "ending_explained" ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-300">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Writing your Ending Explained essay…
            </div>
          ) : endingData ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-rose-400/30 bg-black/35 p-4">
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Spoilers Revealed
                </span>
                <h3 className="mt-2 text-base font-extrabold text-white">{endingData.headline}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{endingData.summary}</p>
                <div className="mt-3 rounded-xl border border-white/10 bg-[#080b12] p-3.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    Final Scene Breakdown
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200">
                    {endingData.finalSceneBreakdown}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {endingData.keySymbols.length > 0 && (
                  <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-violet-300">
                      Hidden Symbols &amp; Motifs
                    </p>
                    <div className="mt-2.5 space-y-2.5">
                      {endingData.keySymbols.map((s, idx) => (
                        <div key={idx} className="text-xs">
                          <p className="font-extrabold text-white">{s.symbol}</p>
                          <p className="mt-0.5 text-slate-400">{s.meaning}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4">
                  {endingData.fanTheories.length > 0 && (
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        Interpretations &amp; Fan Theories
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                        {endingData.fanTheories.map((ft, idx) => (
                          <li key={idx}>• {ft}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="border-t border-white/[0.08] pt-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-teal-300">
                      Lingering Question
                    </p>
                    <p className="mt-1 text-xs italic text-slate-200">
                      &ldquo;{endingData.lingeringQuestion}&rdquo;
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 3: MADE FOR YOU? */}
      {activeTab === "made_for_you" && (
        <div className="mt-5">
          {loadingTab === "made_for_you" ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-300">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
              Comparing {titleName} against your watch history &amp; 5★ favorites…
            </div>
          ) : madeForYou ? (
            <div className="space-y-4">
              <div className="flex flex-col items-start gap-4 rounded-2xl border border-amber-400/30 bg-black/35 p-4 sm:flex-row sm:items-center">
                <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-amber-400 bg-amber-400/15">
                  <span className="text-2xl font-black text-amber-300">
                    {Math.round(madeForYou.matchPercent)}%
                  </span>
                  <span className="text-[9px] font-bold uppercase text-amber-100">Taste Fit</span>
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-extrabold text-white">{madeForYou.headline}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {madeForYou.verdict}
                  </p>
                  {!isSignedIn && (
                    <Link
                      href="/login"
                      className="mt-2 inline-block text-[11px] font-extrabold text-amber-300 hover:underline"
                    >
                      Sign in for personalized Taste Match scoring →
                    </Link>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
                  <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    <Heart className="h-3 w-3" aria-hidden="true" />
                    Why You&apos;ll Likely Love It
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
                    {madeForYou.whyYouWillLoveIt.map((w, idx) => (
                      <li key={idx}>• {w}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                      Things To Keep In Mind
                    </p>
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                      {madeForYou.potentialCaveats.map((c, idx) => (
                        <li key={idx}>• {c}</li>
                      ))}
                    </ul>
                  </div>
                  {madeForYou.closestFromYourHistory.length > 0 && (
                    <div className="border-t border-white/[0.08] pt-3">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                        Closest In Your Library
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {madeForYou.closestFromYourHistory.map((h) => (
                          <span
                            key={h}
                            className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-bold text-slate-200"
                          >
                            {h}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 4: ASK ABOUT A SCENE OR CHARACTER */}
      {activeTab === "ask" && (
        <div className="mt-5 space-y-3">
          {askMessages.length === 0 && (
            <div className="flex flex-wrap gap-1.5">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleAskQuestion(q)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#080b12] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                >
                  <HelpCircle className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  {q}
                </button>
              ))}
            </div>
          )}

          {askMessages.length > 0 && (
            <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
              {askMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "ml-8 border border-amber-400/30 bg-amber-500/10 text-amber-100"
                      : "mr-4 border border-white/10 bg-[#080b12] text-slate-200"
                  }`}
                >
                  <p className="whitespace-pre-line">{m.content}</p>
                  {m.suggestedFollowUps && m.suggestedFollowUps.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.suggestedFollowUps.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => void handleAskQuestion(f)}
                          className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-400/45"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={askInput}
              onChange={(e) => setAskInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAskQuestion();
                }
              }}
              placeholder={`Ask about any scene, ending, or character in ${titleName}…`}
              className="flex-1 rounded-2xl border border-white/15 bg-[#080b12] px-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={asking || !askInput.trim()}
              onClick={() => void handleAskQuestion()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-45"
            >
              {asking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Ask
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
