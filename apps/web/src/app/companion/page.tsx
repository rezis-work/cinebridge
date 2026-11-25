"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText,
  FolderPlus,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui";
import { apiRequest, ApiClientError } from "@/lib/api-client";

interface ConsentDto {
  aiEnabled: boolean;
  allowPrivateDiaryContext: boolean;
  spoilerSafeMode: boolean;
}

interface QuotaDto {
  dailyRequestsUsed: number;
  dailyRequestLimit: number;
  remainingRequests: number;
}

interface GroundedRecDto {
  id: string;
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: string;
  score: number;
  explanation: string;
  tradeoffs: string | null;
  matchesUserSubscription: boolean;
}

interface ChatReplyDto {
  conversationId: string;
  intent: string;
  assistantMessage: string;
  uncertaintyLevel: "LOW" | "MEDIUM" | "HIGH";
  clarifyingQuestions: string[];
  recommendations: GroundedRecDto[];
  usedPrivateDiaryContext: boolean;
  spoilerSafeApplied: boolean;
  providerId: string;
  modelName: string;
}

interface OcrDraftDto {
  extractedTitleGuess: string | null;
  matchedCanonicalTitleId: string | null;
  matchedCanonicalTitle: string | null;
  cinemaName: string | null;
  auditorium: string | null;
  seat: string | null;
  format: string;
  visitedAt: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  redactedFields: string[];
  sanitizedTextPreview: string;
  confidence: number;
  requiresUserConfirmation: true;
}

interface CollectionSuggestDto {
  suggestedName: string;
  suggestedDescription: string;
  tags: string[];
  titles: Array<{ id: string; canonicalTitle: string; releaseYear: number | null; reason: string }>;
  requiresUserConfirmation: true;
}

interface RecapDto {
  year: number;
  verifiedWatchedCount: number;
  verifiedCinemaVisitsCount: number | null;
  usedPrivateDiaryContext: boolean;
  topGenres: string[];
  headline: string;
  highlights: string[];
  quiz: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    groundedTitleId: string;
  }>;
}

type CompanionTab = "chat" | "ocr" | "collection" | "recap";

export default function CompanionPage() {
  const { account, country } = useAuth();
  const [tab, setTab] = useState<CompanionTab>("chat");
  const [consent, setConsent] = useState<ConsentDto | null>(null);
  const [quota, setQuota] = useState<QuotaDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Chat state
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState("");
  const [mood, setMood] = useState("");
  const [includeDiary, setIncludeDiary] = useState(false);
  const [chatReply, setChatReply] = useState<ChatReplyDto | null>(null);
  const [busy, setBusy] = useState(false);

  // Ticket OCR state
  const [ticketText, setTicketText] = useState("");
  const [ocrDraft, setOcrDraft] = useState<OcrDraftDto | null>(null);

  // Collection assistant state
  const [collectionTheme, setCollectionTheme] = useState("");
  const [collectionSuggest, setCollectionSuggest] = useState<CollectionSuggestDto | null>(null);

  // Recap state
  const [recap, setRecap] = useState<RecapDto | null>(null);

  const loadPrivacyAndQuota = useCallback(async () => {
    if (!account) return;
    try {
      const [c, q] = await Promise.all([
        apiRequest<ConsentDto>("/v1/ai/consent"),
        apiRequest<QuotaDto>("/v1/ai/quota"),
      ]);
      setConsent(c);
      setQuota(q);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load AI settings");
    }
  }, [account]);

  useEffect(() => {
    void loadPrivacyAndQuota();
  }, [loadPrivacyAndQuota]);

  const updateConsent = async (patch: Partial<ConsentDto>) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await apiRequest<ConsentDto>("/v1/ai/consent", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setConsent(updated);
      setNotice("AI privacy preferences updated.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not update consent");
    }
  };

  const handleDeleteAllAIData = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        conversationsDeleted: number;
        recommendationsDeleted: number;
      }>("/v1/ai/data", { method: "DELETE" });
      setChatReply(null);
      setConversationId(undefined);
      setNotice(
        `Deleted ${res.conversationsDeleted} conversation(s) and ${res.recommendationsDeleted} recommendation(s).`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not purge AI history");
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const reply = await apiRequest<ChatReplyDto>("/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          message: message.trim(),
          mood: mood.trim() || undefined,
          countryCode: country,
          includePrivateDiary: includeDiary,
        }),
      });
      setConversationId(reply.conversationId);
      setChatReply(reply);
      setMessage("");
      await loadPrivacyAndQuota();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "AI chat request failed");
    } finally {
      setBusy(false);
    }
  };

  const handleTicketOcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const draft = await apiRequest<OcrDraftDto>("/v1/ai/diary/ocr", {
        method: "POST",
        body: JSON.stringify({ rawTicketText: ticketText }),
      });
      setOcrDraft(draft);
      await loadPrivacyAndQuota();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Ticket extraction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSuggestCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectionTheme.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<CollectionSuggestDto>("/v1/ai/collections/suggest", {
        method: "POST",
        body: JSON.stringify({ themePrompt: collectionTheme.trim(), maxTitles: 5 }),
      });
      setCollectionSuggest(res);
      await loadPrivacyAndQuota();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Collection suggestion failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLoadRecap = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<RecapDto>(
        `/v1/ai/recap?year=2026&includePrivateDiary=${includeDiary ? "true" : "false"}`,
      );
      setRecap(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to generate recap");
    } finally {
      setBusy(false);
    }
  };

  if (!account) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-[#111521] p-6 text-center">
        <Sparkles className="mx-auto h-8 w-8 text-amber-400" aria-hidden="true" />
        <h1 className="mt-3 text-xl font-bold text-white">AI Movie Companion</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to use grounded catalog discovery, Upstash Vector semantic search, PII-redacted
          ticket OCR, and personalized recaps.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-amber-400" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-white">AI Movie Companion</h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            100% grounded in verified CineBridge catalog IDs • Powered by Upstash Vector • Private
            diary stays off unless you opt in.
          </p>
        </div>

        {quota && (
          <div className="rounded-xl border border-slate-800 bg-[#111521] px-3 py-2 text-xs text-slate-300">
            Daily quota:{" "}
            <span className="font-semibold text-amber-400">
              {quota.dailyRequestsUsed} / {quota.dailyRequestLimit}
            </span>{" "}
            requests
          </div>
        )}
      </div>

      {consent && (
        <section className="rounded-2xl border border-slate-800 bg-[#111521] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Privacy &amp; AI Consent Controls
            </div>
            <button
              type="button"
              onClick={() => void handleDeleteAllAIData()}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete All AI History
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-300">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={consent.aiEnabled}
                onChange={(e) => void updateConsent({ aiEnabled: e.target.checked })}
              />
              AI Companion Enabled
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={consent.spoilerSafeMode}
                onChange={(e) => void updateConsent({ spoilerSafeMode: e.target.checked })}
              />
              Spoiler-Safe Mode
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={consent.allowPrivateDiaryContext}
                onChange={(e) =>
                  void updateConsent({ allowPrivateDiaryContext: e.target.checked })
                }
              />
              <Lock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Opt-in: Allow private cinema diary context
            </label>
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["chat", "Discovery & Identification", Sparkles],
            ["ocr", "Ticket OCR Assistant", FileText],
            ["collection", "Collection Assistant", FolderPlus],
            ["recap", "Annual Recap & Quiz", Trophy],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              tab === id
                ? "bg-amber-500 text-slate-950"
                : "border border-slate-800 bg-[#111521] text-slate-300 hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === "chat" && (
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <form onSubmit={(e) => void handleSendChat(e)} className="space-y-3">
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Ask for a mood-based recommendation, identify a movie from a remembered scene, or plan a group movie night..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm text-white placeholder:text-slate-500"
              required
            />
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                placeholder="Optional mood (e.g. atmospheric sci-fi)"
                className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
              {consent?.allowPrivateDiaryContext && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeDiary}
                    onChange={(e) => setIncludeDiary(e.target.checked)}
                  />
                  Include my diary context
                </label>
              )}
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? "Thinking..." : "Ask Companion"}
              </button>
            </div>
          </form>

          {chatReply && (
            <div className="space-y-4 border-t border-slate-800 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="gold">{chatReply.intent}</Badge>
                <Badge variant={chatReply.uncertaintyLevel === "LOW" ? "emerald" : "rose"}>
                  Uncertainty: {chatReply.uncertaintyLevel}
                </Badge>
                <Badge variant="slate">
                  {chatReply.providerId} • {chatReply.modelName}
                </Badge>
              </div>
              <p className="text-sm text-slate-200">{chatReply.assistantMessage}</p>

              {chatReply.clarifyingQuestions.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
                  <p className="font-semibold">To narrow this down:</p>
                  <ul className="mt-1 list-disc pl-4">
                    {chatReply.clarifyingQuestions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {chatReply.recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/titles/${rec.titleId}`}
                        className="font-semibold text-amber-300 hover:underline"
                      >
                        {rec.canonicalTitle} {rec.releaseYear ? `(${rec.releaseYear})` : ""}
                      </Link>
                      {rec.matchesUserSubscription && (
                        <Badge variant="emerald">On Your Sub</Badge>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-slate-300">{rec.explanation}</p>
                    {rec.tradeoffs && (
                      <p className="mt-1 text-xs text-amber-200/80">Tradeoff: {rec.tradeoffs}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "ocr" && (
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <p className="text-xs text-slate-400">
            Paste ticket text or OCR output. QR codes, booking references, payment cards, emails,
            and phones are automatically redacted before processing. Nothing is saved or shared
            without your confirmation.
          </p>
          <form onSubmit={(e) => void handleTicketOcr(e)} className="space-y-3">
            <textarea
              rows={4}
              value={ticketText}
              onChange={(e) => setTicketText(e.target.value)}
              placeholder="Cavea Galleria Tbilisi — Interstellar (2014) IMAX — Hall 2 Seat F12 — 28.00 GEL..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm text-white"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
            >
              {busy ? "Redacting & Extracting..." : "Extract Editable Visit Draft"}
            </button>
          </form>

          {ocrDraft && (
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-200">
              <div className="flex flex-wrap gap-2">
                <Badge variant="emerald">Confirmation Required</Badge>
                {ocrDraft.redactedFields.map((f) => (
                  <Badge key={f} variant="gold">
                    Redacted: {f}
                  </Badge>
                ))}
              </div>
              <p>
                Matched Title:{" "}
                <strong>{ocrDraft.matchedCanonicalTitle ?? ocrDraft.extractedTitleGuess ?? "Unknown"}</strong>
              </p>
              <p>
                Cinema: {ocrDraft.cinemaName ?? "—"} • Format: {ocrDraft.format} • Seat:{" "}
                {ocrDraft.seat ?? "—"}
              </p>
              <Link
                href="/diary/new"
                className="mt-2 inline-block rounded-lg border border-amber-400/50 px-3 py-1.5 font-semibold text-amber-300"
              >
                Review &amp; Save in Cinema Diary →
              </Link>
            </div>
          )}
        </section>
      )}

      {tab === "collection" && (
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <form onSubmit={(e) => void handleSuggestCollection(e)} className="flex gap-2">
            <input
              type="text"
              value={collectionTheme}
              onChange={(e) => setCollectionTheme(e.target.value)}
              placeholder="Describe a shelf theme (e.g. Rainy Tbilisi autumn sci-fi)..."
              className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Suggest Shelf
            </button>
          </form>
          {collectionSuggest && (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <h2 className="font-semibold text-white">{collectionSuggest.suggestedName}</h2>
              <p className="text-xs text-slate-400">{collectionSuggest.suggestedDescription}</p>
              <ul className="space-y-2 text-xs">
                {collectionSuggest.titles.map((t) => (
                  <li key={t.id} className="text-slate-200">
                    <Link href={`/titles/${t.id}`} className="font-semibold text-amber-300">
                      {t.canonicalTitle}
                    </Link>{" "}
                    — {t.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {tab === "recap" && (
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111521] p-5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLoadRecap()}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Generate 2026 Verified Recap &amp; Trivia Quiz
          </button>
          {recap && (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <h2 className="text-lg font-bold text-white">{recap.headline}</h2>
              <ul className="list-disc pl-5 text-xs text-slate-300">
                {recap.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              {recap.quiz.length > 0 && (
                <div className="space-y-2 pt-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                    Grounded Trivia Quiz
                  </h3>
                  {recap.quiz.map((q) => (
                    <div key={q.groundedTitleId} className="rounded-lg border border-slate-800 p-3 text-xs">
                      <p className="font-medium text-white">{q.question}</p>
                      <p className="mt-1 text-slate-400">Options: {q.options.join(" • ")}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
