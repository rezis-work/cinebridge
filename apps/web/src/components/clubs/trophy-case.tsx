"use client";

import React, { useMemo, useState } from "react";
import { Award, CheckCircle2, Flame, Lock, Sparkles, Trophy } from "lucide-react";
import type { MilestonesDto } from "./types";

interface TrophyCaseProps {
  milestones: MilestonesDto;
  locale: "en" | "ka";
}

export function TrophyCase({ milestones, locale }: TrophyCaseProps) {
  const [filter, setFilter] = useState<"all" | "earned" | "progress">("all");

  const completionPct = Math.round(
    (milestones.earnedCount / Math.max(1, milestones.badges.length)) * 100,
  );

  const closestNext = useMemo(() => {
    const unearned = milestones.badges.filter((b) => !b.earned && b.target > 0);
    if (unearned.length === 0) return null;
    return unearned.sort((a, b) => b.progress / b.target - a.progress / a.target)[0] ?? null;
  }, [milestones.badges]);

  const visibleBadges = useMemo(() => {
    if (filter === "earned") return milestones.badges.filter((b) => b.earned);
    if (filter === "progress") return milestones.badges.filter((b) => !b.earned);
    return milestones.badges;
  }, [filter, milestones.badges]);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-[#0d111b] p-5 sm:p-6">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_80%_at_100%_0%,rgba(245,184,65,0.14),transparent_60%)]"
        aria-hidden="true"
      />

      <div className="relative space-y-5">
        {/* Header + Streak + Completion */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "ka" ? "კინომანის მიღწევები" : "Cinephile Trophy Case"}
            </div>
            <h2 className="mt-0.5 text-xl font-extrabold text-white">
              {locale === "ka" ? "მედლები და სერია" : "Milestones & Active Streak"}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {locale === "ka"
                ? "ბუნებრივი, არასპამური კინო-მიღწევები შენი რეალური ისტორიიდან."
                : "Earned automatically from your verified watch history, cinema diary, and film clubs."}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
            <div className="flex items-center gap-2.5 rounded-2xl border border-orange-400/30 bg-[#080b12] px-4 py-2.5">
              <Flame className="h-5 w-5 text-orange-400" aria-hidden="true" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {locale === "ka" ? "აქტიური თვეები" : "Monthly Streak"}
                </p>
                <p className="text-lg font-extrabold text-white">
                  {milestones.currentMonthlyStreak}{" "}
                  <span className="text-xs font-medium text-slate-400">
                    {locale === "ka" ? "თვე" : "mo"}
                  </span>
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-400/30 bg-[#080b12] px-4 py-2.5">
              <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>{locale === "ka" ? "შესრულებული" : "Unlocked"}</span>
                <span className="text-amber-300">
                  {milestones.earnedCount}/{milestones.badges.length} ({completionPct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-32 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Closest Next Unlock Spotlight */}
        {closestNext && (
          <div className="flex flex-col gap-3 rounded-2xl border border-teal-400/25 bg-[#080b12] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-400/35 bg-teal-500/15 text-teal-300">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-teal-300">
                  {locale === "ka" ? "შემდეგი უახლოესი მედალი" : "Closest Next Unlock"}
                </p>
                <p className="text-sm font-extrabold text-white">
                  {locale === "ka" ? closestNext.nameKa : closestNext.nameEn}
                </p>
                <p className="text-xs text-slate-400">
                  {locale === "ka" ? closestNext.descriptionKa : closestNext.descriptionEn}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <span className="rounded-full border border-teal-400/35 bg-teal-500/15 px-3 py-1 text-xs font-extrabold text-teal-200">
                {closestNext.progress} / {closestNext.target}
              </span>
            </div>
          </div>
        )}

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", locale === "ka" ? "ყველა" : "All Badges", milestones.badges.length],
              ["earned", locale === "ka" ? "მოპოვებული" : "Unlocked", milestones.earnedCount],
              [
                "progress",
                locale === "ka" ? "პროცესში" : "In Progress",
                milestones.badges.length - milestones.earnedCount,
              ],
            ] as const
          ).map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                filter === id
                  ? "bg-amber-400 text-slate-950"
                  : "border border-white/10 bg-[#080b12] text-slate-300 hover:border-amber-400/40"
              }`}
            >
              {label}
              <span className="text-[10px] opacity-75">({count})</span>
            </button>
          ))}
        </div>

        {/* Badge Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleBadges.map((b) => {
            const pct = Math.min(100, Math.round((b.progress / Math.max(1, b.target)) * 100));
            return (
              <div
                key={b.code}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  b.earned
                    ? "border-amber-400/45 bg-[#12100a]"
                    : "border-white/10 bg-[#080b12]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                          b.earned
                            ? "border-amber-400/50 bg-amber-400/20 text-amber-300"
                            : "border-white/10 bg-white/5 text-slate-500"
                        }`}
                      >
                        {b.earned ? (
                          <Award className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="text-xs font-extrabold text-white">
                        {locale === "ka" ? b.nameKa : b.nameEn}
                      </span>
                    </div>
                    {b.earned ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="font-mono text-[11px] font-bold text-slate-400">
                        {b.progress}/{b.target}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {locale === "ka" ? b.descriptionKa : b.descriptionEn}
                  </p>
                </div>

                <div className="mt-3 pt-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all ${
                        b.earned ? "bg-amber-400" : "bg-teal-400"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
