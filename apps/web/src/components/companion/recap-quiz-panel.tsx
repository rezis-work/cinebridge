"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Film,
  Loader2,
  RotateCcw,
  Sparkles,
  Ticket,
  Trophy,
  XCircle,
} from "lucide-react";
import type { RecapDto } from "./types";

interface RecapQuizPanelProps {
  recap: RecapDto | null;
  year: number;
  busy: boolean;
  onChangeYear: (year: number) => void;
  onGenerate: () => Promise<void>;
}

export function RecapQuizPanel({
  recap,
  year,
  busy,
  onChangeYear,
  onGenerate,
}: RecapQuizPanelProps) {
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const answeredCount = Object.keys(answers).length;
  const totalQuestions = recap?.quiz.length ?? 0;
  const score = recap
    ? recap.quiz.reduce(
        (acc, q, idx) => acc + (answers[idx] === q.correctIndex ? 1 : 0),
        0,
      )
    : 0;

  return (
    <section className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            Verified Cinema Wrapped
          </div>
          <h2 className="mt-0.5 text-xl font-extrabold text-white">
            Annual Recap &amp; Interactive Trivia Quiz
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            100% grounded in your verified watch history &amp; cinema visits — zero invented stats.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Recap year"
            value={year}
            onChange={(e) => {
              onChangeYear(Number(e.target.value));
              setAnswers({});
            }}
            className="rounded-xl border border-white/15 bg-[#080b12] px-3 py-2 text-xs font-bold text-white"
          >
            <option value={2026}>2026</option>
            <option value={2025}>2025</option>
            <option value={2024}>2024</option>
          </select>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setAnswers({});
              void onGenerate();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Generate {year} Wrapped
          </button>
        </div>
      </div>

      {!recap ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#080b12] py-12 text-center">
          <Trophy className="mx-auto h-9 w-9 text-amber-300/70" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-white">Ready to unwrap your {year} in film</p>
          <p className="mt-1 text-xs text-slate-400">
            Click Generate above to build your verified highlights &amp; playable personal quiz.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Visual Wrapped Card */}
          <div className="relative overflow-hidden rounded-2xl border border-amber-400/30 bg-[#080b12] p-5 sm:p-6">
            <div
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.18),transparent_60%)]"
              aria-hidden="true"
            />
            <div className="relative space-y-4">
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                {recap.headline}
              </h3>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3.5">
                  <div className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    Verified Watched
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-white">
                    {recap.verifiedWatchedCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3.5">
                  <div className="inline-flex items-center gap-1 text-[11px] text-teal-300">
                    <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                    Cinema Visits
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-white">
                    {recap.verifiedCinemaVisitsCount ?? "Private"}
                  </div>
                </div>
                <div className="col-span-2 rounded-xl border border-white/10 bg-[#0d111b] p-3.5 sm:col-span-1">
                  <div className="text-[11px] text-slate-400">Top Genres</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {recap.topGenres.length > 0 ? (
                      recap.topGenres.slice(0, 3).map((g) => (
                        <span
                          key={g}
                          className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                        >
                          {g}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </div>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-slate-300">
                {recap.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Interactive Playable Trivia Quiz */}
          {totalQuestions > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
                  Playable Personal Film Quiz
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full border border-white/10 bg-[#080b12] px-3 py-1 font-bold text-white">
                    Score: <span className="text-amber-300">{score}</span> / {totalQuestions}
                  </span>
                  {answeredCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setAnswers({})}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141926] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {recap.quiz.map((q, qIdx) => {
                  const chosen = answers[qIdx];
                  const hasAnswered = chosen !== undefined;
                  return (
                    <div
                      key={`${q.groundedTitleId}-${qIdx}`}
                      className="space-y-2.5 rounded-2xl border border-white/10 bg-[#080b12] p-4"
                    >
                      <p className="text-sm font-bold text-white">
                        <span className="mr-1.5 font-mono text-amber-300">Q{qIdx + 1}.</span>
                        {q.question}
                      </p>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {q.options.map((opt, oIdx) => {
                          const isCorrect = oIdx === q.correctIndex;
                          const isChosen = chosen === oIdx;
                          let style =
                            "border-white/10 bg-[#111623] text-slate-200 hover:border-amber-400/50";
                          if (hasAnswered) {
                            if (isCorrect) {
                              style = "border-emerald-400 bg-emerald-500/20 text-emerald-100";
                            } else if (isChosen && !isCorrect) {
                              style = "border-rose-400 bg-rose-500/20 text-rose-100";
                            } else {
                              style = "border-white/5 bg-[#0d111b] text-slate-500";
                            }
                          }
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={hasAnswered}
                              onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${style}`}
                            >
                              <span>{opt}</span>
                              {hasAnswered && isCorrect && (
                                <CheckCircle2
                                  className="h-4 w-4 shrink-0 text-emerald-300"
                                  aria-hidden="true"
                                />
                              )}
                              {hasAnswered && isChosen && !isCorrect && (
                                <XCircle
                                  className="h-4 w-4 shrink-0 text-rose-300"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {answeredCount === totalQuestions && (
                <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-4 text-center text-xs font-bold text-emerald-100">
                  Quiz Complete! You scored {score} out of {totalQuestions}{" "}
                  {score === totalQuestions ? "— Pure Cinephile! 🎬" : "— Great memory!"}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
