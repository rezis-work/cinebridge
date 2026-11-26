"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Clock,
  Copy,
  Cpu,
  FileText,
  Film,
  FolderPlus,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  Wand2,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AiMessageRenderer } from "@/components/companion/ai-message-renderer";
import { RecapQuizPanel } from "@/components/companion/recap-quiz-panel";
import { RecommendationCard } from "@/components/companion/recommendation-card";
import { TasteDnaStrip } from "@/components/companion/taste-dna-strip";
import type {
  ChatReplyDto,
  ChatTurn,
  CollectionSuggestDto,
  ConsentDto,
  ConversationSummaryDto,
  OcrDraftDto,
  QuotaDto,
  RecapDto,
  RecommendationFeedback,
  TasteDnaDto,
} from "@/components/companion/types";
import { apiRequest, ApiClientError, optimizePosterUrl } from "@/lib/api-client";

type CompanionTab = "chat" | "collection" | "ocr" | "recap";

const MOOD_CHIPS = [
  "Atmospheric Sci-Fi",
  "Mind-Bending Thriller",
  "Cozy Feel-Good",
  "Emotional Drama",
  "Neo-Noir",
  "Hidden Gem",
] as const;

const RUNTIME_OPTIONS: Array<{ label: string; value: number | undefined }> = [
  { label: "Any length", value: undefined },
  { label: "≤ 90m", value: 90 },
  { label: "≤ 120m", value: 120 },
  { label: "≤ 150m", value: 150 },
];

const ERA_OPTIONS = ["", "2020s", "2010s", "2000s", "90s", "Classics"] as const;

const SHELF_PROMPTS = [
  "Rainy midnight neo-noir & neon cities",
  "Mind-bending sci-fi under 2 hours",
  "Heartfelt European & arthouse cinema",
  "Tension-packed psychological thrillers",
] as const;

const SAMPLE_TICKET_TEXT =
  "CAVEA GALLERIA TBILISI\nInterstellar (2014) — IMAX 2D\nDate: 2026-10-18 20:30\nHall 1 • Row G Seat 8\nPrice: 29.50 GEL\nBooking Ref: CB-8849201 • Card **** 4242 • user@example.com";

function formatTraceStep(step: string): string {
  if (step.startsWith("rag:")) return `RAG ${step.replace("rag:", "")}`;
  if (step === "taste_vector_blended") return "Taste Vector Blended";
  if (step === "analyze_taste") return "Taste DNA";
  if (step === "langgraph_score_and_select") return "LangGraph Rank";
  if (step.startsWith("grounding_verified")) return "100% Grounded";
  if (step === "rescue_rank" || step === "self_correct_rescue_rank") return "Grounding Rescue";
  if (step === "local_fallback_rank") return "Taste Ranker";
  return step.replace(/_/g, " ");
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export default function CompanionPage() {
  const { account, country } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<CompanionTab>("chat");

  // Core state
  const [consent, setConsent] = useState<ConsentDto | null>(null);
  const [quota, setQuota] = useState<QuotaDto | null>(null);
  const [taste, setTaste] = useState<TasteDnaDto | null>(null);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());

  // UI chrome
  const [showPrivacyDrawer, setShowPrivacyDrawer] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Chat state
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [message, setMessage] = useState("");
  const [mood, setMood] = useState("");
  const [maxRuntime, setMaxRuntime] = useState<number | undefined>(undefined);
  const [era, setEra] = useState("");
  const [excludeWatched, setExcludeWatched] = useState(true);
  const [includeDiary, setIncludeDiary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // Collection assistant state
  const [collectionTheme, setCollectionTheme] = useState("");
  const [collectionSuggest, setCollectionSuggest] = useState<CollectionSuggestDto | null>(null);
  const [creatingShelf, setCreatingShelf] = useState(false);
  const [createdCollectionId, setCreatedCollectionId] = useState<string | null>(null);

  // Ticket OCR state
  const [ticketText, setTicketText] = useState("");
  const [ocrDraft, setOcrDraft] = useState<OcrDraftDto | null>(null);

  // Recap & Quiz state
  const [recapYear, setRecapYear] = useState(2026);
  const [recap, setRecap] = useState<RecapDto | null>(null);

  const loadBootstrap = useCallback(async () => {
    if (!account) return;
    try {
      const [c, q, t, convRes, wlRes] = await Promise.all([
        apiRequest<ConsentDto>("/v1/ai/consent"),
        apiRequest<QuotaDto>("/v1/ai/quota"),
        apiRequest<TasteDnaDto>("/v1/ai/taste-profile"),
        apiRequest<{ items: ConversationSummaryDto[] }>("/v1/ai/conversations"),
        apiRequest<{ items: Array<{ titleId: string }> }>(
          "/v1/me/watch-history?status=WATCH_LATER&limit=100",
        ).catch(() => ({ items: [] })),
      ]);
      setConsent(c);
      setQuota(q);
      setTaste(t);
      setConversations(convRes.items ?? []);
      setWatchlistIds(new Set((wlRes.items ?? []).map((i) => i.titleId)));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load AI Companion");
    }
  }, [account]);

  const refreshQuotaAndThreads = useCallback(async () => {
    if (!account) return;
    try {
      const [q, convRes] = await Promise.all([
        apiRequest<QuotaDto>("/v1/ai/quota"),
        apiRequest<{ items: ConversationSummaryDto[] }>("/v1/ai/conversations"),
      ]);
      setQuota(q);
      setConversations(convRes.items ?? []);
    } catch {
      // non-fatal refresh
    }
  }, [account]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const updateConsent = async (patch: Partial<ConsentDto>) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await apiRequest<ConsentDto>("/v1/ai/consent", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setConsent(updated);
      if (!updated.allowPrivateDiaryContext) {
        setIncludeDiary(false);
      }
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
      setTurns([]);
      setConversationId(undefined);
      setConversations([]);
      setConfirmPurge(false);
      setNotice(
        `Deleted ${res.conversationsDeleted} conversation(s) and ${res.recommendationsDeleted} saved recommendation(s).`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not purge AI history");
    }
  };

  const handleSelectConversation = async (id: string) => {
    setLoadingThread(true);
    setError(null);
    setShowMobileHistory(false);
    try {
      const conv = await apiRequest<ConversationSummaryDto>(`/v1/ai/conversations/${id}`);
      setConversationId(conv.id);
      const hydrated: ChatTurn[] = (conv.messages ?? []).map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        intent: m.role === "ASSISTANT" ? conv.intent : undefined,
        createdAt: m.createdAt,
      }));
      setTurns(hydrated);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not open conversation");
    } finally {
      setLoadingThread(false);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/v1/ai/conversations/${id}`, { method: "DELETE" });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) {
        setConversationId(undefined);
        setTurns([]);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not delete conversation");
    }
  };

  const handleNewChat = () => {
    setConversationId(undefined);
    setTurns([]);
    setError(null);
    setShowMobileHistory(false);
    chatInputRef.current?.focus();
  };

  const sendChatMessage = async (
    text: string,
    overrides?: {
      mood?: string;
      maxRuntimeMinutes?: number;
      era?: string;
      startFresh?: boolean;
    },
  ) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    setTab("chat");
    setBusy(true);
    setError(null);
    setNotice(null);

    const activeConvId = overrides?.startFresh ? undefined : conversationId;
    if (overrides?.startFresh) {
      setConversationId(undefined);
      setTurns([]);
    }

    const optimisticUserTurn: ChatTurn = {
      id: `local-user-${Date.now()}`,
      role: "USER",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setTurns((prev) => [...prev, optimisticUserTurn]);
    setMessage("");

    try {
      const reply = await apiRequest<ChatReplyDto>("/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          conversationId: activeConvId,
          message: trimmed,
          mood: (overrides?.mood ?? mood).trim() || undefined,
          maxRuntimeMinutes: overrides?.maxRuntimeMinutes ?? maxRuntime,
          era: (overrides?.era ?? era).trim() || undefined,
          countryCode: country,
          includePrivateDiary: Boolean(consent?.allowPrivateDiaryContext && includeDiary),
          excludeWatched,
        }),
      });

      setConversationId(reply.conversationId);
      const assistantTurn: ChatTurn = {
        id: `assistant-${Date.now()}`,
        role: "ASSISTANT",
        content: reply.assistantMessage,
        intent: reply.intent,
        uncertaintyLevel: reply.uncertaintyLevel,
        clarifyingQuestions: reply.clarifyingQuestions,
        recommendations: reply.recommendations,
        pipelineTrace: reply.pipelineTrace,
        providerId: reply.providerId,
        modelName: reply.modelName,
        excludeWatchedApplied: reply.excludeWatchedApplied,
        usedPrivateDiaryContext: reply.usedPrivateDiaryContext,
        createdAt: new Date().toISOString(),
      };
      setTurns((prev) => [...prev, assistantTurn]);
      await refreshQuotaAndThreads();
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 80);
    } catch (err) {
      setTurns((prev) => prev.filter((t) => t.id !== optimisticUserTurn.id));
      setMessage(trimmed);
      setError(err instanceof ApiClientError ? err.message : "AI chat request failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitChatForm = (e: React.FormEvent) => {
    e.preventDefault();
    void sendChatMessage(message);
  };

  const handleSurpriseMe = () => {
    const topGenreNames = (taste?.topGenres ?? []).slice(0, 2).map((g) => g.name);
    const anchor = taste?.lovedAnchors[0]?.title;
    const prompt =
      topGenreNames.length > 0
        ? `Surprise me tonight with 3 unforgettable picks tailored to my love of ${topGenreNames.join(
            " & ",
          )}${anchor ? ` (especially vibes like ${anchor})` : ""}. Give me something fresh I haven't watched yet!`
        : "Surprise me tonight with 3 critically acclaimed, unforgettable films across different moods.";
    void sendChatMessage(prompt, { startFresh: turns.length === 0 });
  };

  const handleRecommendationFeedback = async (
    recId: string,
    feedback: RecommendationFeedback,
    reason?: string,
  ) => {
    setError(null);
    // Optimistically update the recommendation card state across the active thread
    setTurns((prev) =>
      prev.map((turn) =>
        turn.recommendations
          ? {
              ...turn,
              recommendations: turn.recommendations.map((rec) =>
                rec.id === recId
                  ? { ...rec, feedback, feedbackReason: feedback === "NONE" ? null : (reason ?? null) }
                  : rec,
              ),
            }
          : turn,
      ),
    );
    try {
      const res = await apiRequest<{ tasteProfile?: TasteDnaDto }>(
        `/v1/ai/recommendations/${recId}/feedback`,
        {
          method: "POST",
          body: JSON.stringify({ feedback, ...(reason ? { reason } : {}) }),
        },
      );
      if (res.tasteProfile) {
        setTaste(res.tasteProfile);
      }
      if (feedback === "LIKED") {
        setNotice("Saved! Your Taste Vector will lean closer to this vibe.");
      } else if (feedback === "DISMISSED") {
        setNotice("Got it — CineBridge AI won't suggest this again and tuned your Taste DNA.");
      } else if (feedback === "ALREADY_SEEN") {
        setNotice("Marked already seen — skipped in future unseen recommendations.");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not record feedback");
    }
  };

  const handleAddToWatchlist = async (titleId: string, titleName: string, recId?: string) => {
    setError(null);
    try {
      await apiRequest(`/v1/me/watch-history/${titleId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "WATCH_LATER" }),
      });
      setWatchlistIds((prev) => new Set(prev).add(titleId));
      setNotice(`Added "${titleName}" to your Watchlist.`);
      if (recId) {
        // Silently record ACCEPTED signal so AI learns this recommendation landed
        void handleRecommendationFeedback(recId, "ACCEPTED");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not add to watchlist");
    }
  };

  const handleMoreLikeThis = (titleName: string) => {
    void sendChatMessage(
      `Recommend 3 more films similar in tone and craft to "${titleName}" that fit my Taste DNA.`,
    );
  };

  const handleSuggestCollection = async (e?: React.FormEvent, customTheme?: string) => {
    e?.preventDefault();
    const theme = (customTheme ?? collectionTheme).trim();
    if (!theme || busy) return;
    if (customTheme) setCollectionTheme(customTheme);
    setBusy(true);
    setError(null);
    setNotice(null);
    setCreatedCollectionId(null);
    try {
      const res = await apiRequest<CollectionSuggestDto>("/v1/ai/collections/suggest", {
        method: "POST",
        body: JSON.stringify({ themePrompt: theme, maxTitles: 8 }),
      });
      setCollectionSuggest(res);
      await refreshQuotaAndThreads();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Collection suggestion failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSuggestedCollection = async () => {
    if (!collectionSuggest || creatingShelf) return;
    setCreatingShelf(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiRequest<{ id: string; name: string }>("/v1/collections", {
        method: "POST",
        body: JSON.stringify({
          name: collectionSuggest.suggestedName.slice(0, 120),
          description: collectionSuggest.suggestedDescription.slice(0, 2000),
          type: "MANUAL",
          theme: "cinema-gold",
          tags: collectionSuggest.tags.slice(0, 10),
        }),
      });

      for (const t of collectionSuggest.titles) {
        await apiRequest(`/v1/collections/${created.id}/items`, {
          method: "POST",
          body: JSON.stringify({
            targetType: "TITLE",
            titleId: t.id,
            note: t.reason,
          }),
        }).catch(() => undefined);
      }

      setCreatedCollectionId(created.id);
      setNotice(
        `Created "${created.name}" with ${collectionSuggest.titles.length} curated film(s)!`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create collection");
    } finally {
      setCreatingShelf(false);
    }
  };

  const handleTicketOcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketText.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const draft = await apiRequest<OcrDraftDto>("/v1/ai/diary/ocr", {
        method: "POST",
        body: JSON.stringify({ rawTicketText: ticketText }),
      });
      setOcrDraft(draft);
      await refreshQuotaAndThreads();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Ticket extraction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLoadRecap = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<RecapDto>(
        `/v1/ai/recap?year=${recapYear}&includePrivateDiary=${
          consent?.allowPrivateDiaryContext && includeDiary ? "true" : "false"
        }`,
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
      <div className="mx-auto max-w-2xl rounded-3xl border border-amber-400/20 bg-[#0d111b] p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
          <Sparkles className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-white">AI Movie Companion</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to unlock your personal Taste DNA, LangGraph + Vector RAG concierge, 1-click AI
          Shelf Curator, PII-redacted Ticket OCR, and interactive Cinema Wrapped trivia.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300"
        >
          Sign in to Continue
        </Link>
      </div>
    );
  }

  const quotaPct = quota
    ? Math.min(100, Math.round((quota.dailyRequestsUsed / Math.max(1, quota.dailyRequestLimit)) * 100))
    : 0;

  const topGenresLabel = (taste?.topGenres ?? [])
    .slice(0, 2)
    .map((g) => g.name)
    .join(" & ");

  const starterCards = [
    {
      title: topGenresLabel ? `Match my ${topGenresLabel} taste` : "Match my personal taste",
      desc: "Deep personalized picks grounded in your ratings, favorites & signature genres.",
      action: () =>
        void sendChatMessage(
          topGenresLabel
            ? `Recommend 3 standout movies blending ${topGenresLabel} that match my Taste DNA.`
            : "Recommend 3 standout movies based on my watch history and highest-rated favorites.",
        ),
    },
    {
      title: "Tight & gripping under 2 hours",
      desc: "Zero filler — fast-paced films ≤ 120 minutes for tonight.",
      action: () => {
        setMaxRuntime(120);
        void sendChatMessage(
          "Give me 3 gripping, zero-filler movies under 2 hours that fit my Taste DNA.",
          { maxRuntimeMinutes: 120 },
        );
      },
    },
    {
      title: "Identify a movie from a scene",
      desc: "Describe a foggy memory, quote, or plot beat and I'll track it down.",
      action: () => {
        setMessage("Help me identify a movie I remember where ");
        chatInputRef.current?.focus();
      },
    },
    {
      title: "Plan a group movie night",
      desc: "Crowd-pleasing picks balancing thrill, atmosphere & heart for everyone.",
      action: () =>
        void sendChatMessage(
          "Plan a group movie night! Give me 3 crowd-pleasing picks that blend smart thrills with great storytelling so everyone enjoys it.",
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-8">
      {/* Hero Header */}
      <header className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            LangGraph Concierge • 100% Grounded Catalog RAG
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            AI Movie Companion
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            Knows your watched history, favorite genres &amp; 5★ anchors — never invents fake titles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {quota && (
            <div className="min-w-[165px] rounded-2xl border border-white/10 bg-[#080b12] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Daily Quota</span>
                <span className="font-extrabold text-amber-300">
                  {quota.dailyRequestsUsed}/{quota.dailyRequestLimit}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setShowPrivacyDrawer((v) => !v);
              setConfirmPurge(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
              showPrivacyDrawer
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : "border-white/10 bg-[#080b12] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            Privacy &amp; Data
          </button>
        </div>
      </header>

      {/* Collapsible Privacy & Data Controls */}
      {showPrivacyDrawer && consent && (
        <section className="rounded-2xl border border-white/10 bg-[#0d111b] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              AI Consent &amp; Data Sovereignty
            </div>
            <div className="flex items-center gap-2">
              {confirmPurge ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAllAIData()}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Confirm Purge All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmPurge(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete All AI History
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-4 border-t border-white/10 pt-3 text-xs text-slate-300">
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

      {/* Feature 1: Live Taste DNA Strip */}
      <TasteDnaStrip
        taste={taste}
        consent={consent}
        excludeWatched={excludeWatched}
        includeDiary={includeDiary}
        busy={busy}
        onToggleExcludeWatched={setExcludeWatched}
        onToggleIncludeDiary={setIncludeDiary}
        onUpdateConsent={updateConsent}
        onSurpriseMe={handleSurpriseMe}
      />

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs font-medium text-emerald-200">
          <span>{notice}</span>
          {createdCollectionId && (
            <Link
              href={`/collections/${createdCollectionId}`}
              className="font-extrabold text-amber-300 underline"
            >
              Open Collection →
            </Link>
          )}
        </div>
      )}

      {/* Mode Tabs */}
      <nav aria-label="AI Companion modes" className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["chat", "Cinema Concierge", Sparkles],
            ["collection", "AI Shelf Curator", FolderPlus],
            ["ocr", "Ticket OCR", FileText],
            ["recap", "Wrapped & Quiz", Trophy],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition ${
              tab === id
                ? "bg-amber-400 text-slate-950"
                : "border border-white/10 bg-[#0d111b] text-slate-300 hover:border-amber-400/35 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      {/* ================================================================
          TAB 1: MULTI-TURN CINEMA CONCIERGE + PAST CONVERSATIONS SIDEBAR
         ================================================================ */}
      {tab === "chat" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Past Conversations Sidebar */}
          <aside className="rounded-3xl border border-white/10 bg-[#0d111b] p-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                New Chat
              </button>
              <button
                type="button"
                onClick={() => setShowMobileHistory((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b12] px-2.5 py-2 text-xs font-semibold text-slate-300 lg:hidden"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                {conversations.length}
              </button>
            </div>

            <div className={`${showMobileHistory ? "block" : "hidden"} mt-4 space-y-1.5 lg:block`}>
              <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Recent Threads ({conversations.length})
              </p>

              {conversations.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 bg-[#080b12] p-3 text-xs text-slate-500">
                  Your past AI chats will appear here so you can jump back in anytime.
                </p>
              ) : (
                <ul className="max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5">
                  {conversations.map((c) => {
                    const active = c.id === conversationId;
                    return (
                      <li
                        key={c.id}
                        className={`group flex items-center gap-1 rounded-xl border p-2 transition ${
                          active
                            ? "border-amber-400/50 bg-amber-500/10"
                            : "border-white/5 bg-[#080b12] hover:border-white/20"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectConversation(c.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-bold text-white">{c.title}</p>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            {c.intent.replace(/_/g, " ")} · {formatShortDate(c.updatedAt)}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete conversation ${c.title}`}
                          onClick={() => void handleDeleteConversation(c.id)}
                          className="rounded-lg p-1.5 text-slate-500 opacity-75 transition hover:bg-rose-950/60 hover:text-rose-300 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>

          {/* Main Multi-Turn Chat Studio */}
          <section className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#0d111b] p-4 sm:p-5">
            {/* Messages / Starter Cards */}
            <div className="min-h-[340px] space-y-5 pb-5">
              {loadingThread ? (
                <div className="flex items-center justify-center py-16 text-xs text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
                  Loading conversation...
                </div>
              ) : turns.length === 0 ? (
                <div className="space-y-4 py-2">
                  <div className="rounded-2xl border border-white/10 bg-[#080b12] p-4">
                    <p className="text-sm font-bold text-white">
                      What are you in the mood to watch tonight?
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Ask naturally — e.g. a mood, a remembered scene, a director vibe, or tap a
                      quick starter below.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {starterCards.map((card) => (
                      <button
                        key={card.title}
                        type="button"
                        disabled={busy || !consent?.aiEnabled}
                        onClick={card.action}
                        className="cb-card flex flex-col items-start rounded-2xl border border-white/10 bg-[#080b12] p-4 text-left transition hover:border-amber-400/50 disabled:opacity-50"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {card.title}
                        </span>
                        <span className="mt-1 text-xs text-slate-400">{card.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {turns.map((turn) =>
                    turn.role === "USER" ? (
                      <div key={turn.id} className="flex justify-end">
                        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm border border-amber-400/35 bg-gradient-to-br from-amber-500/20 to-amber-500/10 px-4 py-3 text-sm leading-relaxed text-amber-50 shadow-sm">
                          {turn.content}
                        </div>
                      </div>
                    ) : (
                      <div key={turn.id} className="space-y-3.5">
                        <article className="overflow-hidden rounded-2xl rounded-bl-sm border border-white/[0.1] bg-[#080b12] shadow-lg shadow-black/30">
                          {/* Concierge Header Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-amber-400/40 bg-gradient-to-br from-amber-400/25 to-violet-500/20 text-amber-300">
                                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <span className="text-xs font-extrabold tracking-tight text-white">
                                CineBridge Concierge
                              </span>
                              {turn.intent && (
                                <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">
                                  {turn.intent.replace(/_/g, " ")}
                                </span>
                              )}
                              {turn.excludeWatchedApplied && (
                                <span className="rounded-full border border-teal-400/35 bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-200">
                                  Unseen Only
                                </span>
                              )}
                              {turn.usedPrivateDiaryContext && (
                                <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                                  Diary Context
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {turn.pipelineTrace && turn.pipelineTrace.length > 0 && (
                                <span
                                  title={turn.pipelineTrace.map(formatTraceStep).join(" → ")}
                                  className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-flex"
                                >
                                  <Cpu className="h-3 w-3 text-violet-300" aria-hidden="true" />
                                  {turn.pipelineTrace.length} steps verified
                                </span>
                              )}
                              <button
                                type="button"
                                aria-label="Copy response"
                                onClick={() => {
                                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                                    void navigator.clipboard.writeText(turn.content);
                                    setCopiedTurnId(turn.id);
                                    window.setTimeout(() => {
                                      setCopiedTurnId((prev) => (prev === turn.id ? null : prev));
                                    }, 1800);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-semibold text-slate-400 transition hover:border-amber-400/40 hover:text-amber-200"
                              >
                                {copiedTurnId === turn.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Rich Structured Editorial Body */}
                          <div className="p-4 sm:p-5">
                            <AiMessageRenderer
                              content={turn.content}
                              recommendations={turn.recommendations}
                            />

                            {/* Clickable Clarifying Question Quick Replies */}
                            {turn.clarifyingQuestions && turn.clarifyingQuestions.length > 0 && (
                              <div className="mt-4 space-y-2 border-t border-white/10 pt-3.5">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                                  Refine with 1 tap:
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {turn.clarifyingQuestions.map((q) => (
                                    <button
                                      key={q}
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setMessage(q);
                                        chatInputRef.current?.focus();
                                      }}
                                      className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-left text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/20"
                                    >
                                      {q}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </article>

                        {/* Feature 3: Rich Poster Recommendation Cards */}
                        {turn.recommendations && turn.recommendations.length > 0 && (
                          <div className="space-y-2.5 pl-1">
                            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              <Film className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                              <span>
                                Grounded Catalog Picks · {turn.recommendations.length}{" "}
                                {turn.recommendations.length === 1 ? "Title" : "Titles"}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                              {turn.recommendations.map((rec) => (
                                <RecommendationCard
                                  key={rec.id}
                                  rec={rec}
                                  inWatchlist={watchlistIds.has(rec.titleId)}
                                  onAddToWatchlist={handleAddToWatchlist}
                                  onMoreLikeThis={handleMoreLikeThis}
                                  onFeedback={handleRecommendationFeedback}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ),
                  )}

                  {busy && (
                    <div className="flex items-center gap-3 rounded-2xl border border-violet-400/30 bg-[#080b12] px-4 py-3.5 text-xs text-violet-200">
                      <Loader2 className="h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
                      <span>
                        <strong>LangGraph Concierge</strong>: Reading Taste DNA → Vector RAG Search
                        → Verifying Grounded Catalog IDs…
                      </span>
                    </div>
                  )}
                  <div ref={threadEndRef} />
                </div>
              )}
            </div>

            {/* Composer + Quick Mood / Runtime / Era Pills */}
            <form
              onSubmit={handleSubmitChatForm}
              className="space-y-3 border-t border-white/10 pt-4"
            >
              {/* Quick Mood Pills */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {MOOD_CHIPS.map((m) => {
                  const active = mood === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMood(active ? "" : m)}
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "border-amber-400 bg-amber-400 text-slate-950"
                          : "border-white/10 bg-[#080b12] text-slate-300 hover:border-amber-400/40"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>

              {/* Runtime & Era Controls */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b12] p-1">
                  <Clock className="ml-1.5 h-3 w-3 text-amber-300" aria-hidden="true" />
                  {RUNTIME_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setMaxRuntime(opt.value)}
                      className={`rounded-lg px-2 py-0.5 font-semibold transition ${
                        maxRuntime === opt.value
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b12] p-1">
                  {ERA_OPTIONS.map((eOpt) => (
                    <button
                      key={eOpt || "any"}
                      type="button"
                      onClick={() => setEra(eOpt)}
                      className={`rounded-lg px-2 py-0.5 font-semibold transition ${
                        era === eOpt
                          ? "bg-teal-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {eOpt || "Any era"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Textarea + Submit */}
              <div className="flex items-end gap-2">
                <textarea
                  ref={chatInputRef}
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendChatMessage(message);
                    }
                  }}
                  placeholder={
                    consent?.aiEnabled
                      ? "Ask for personalized picks, identify a film from a scene, or follow up on recommendations..."
                      : "Enable AI Companion in Privacy & Data above to start chatting..."
                  }
                  disabled={!consent?.aiEnabled}
                  className="min-h-[54px] flex-1 resize-none rounded-2xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={busy || !message.trim() || !consent?.aiEnabled}
                  className="inline-flex h-[54px] shrink-0 items-center gap-1.5 rounded-2xl bg-amber-400 px-5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Ask</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ================================================================
          TAB 2: AI SHELF CURATOR WITH 1-CLICK "CREATE THIS COLLECTION"
         ================================================================ */}
      {tab === "collection" && (
        <section className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              One-Click AI Shelf Builder
            </div>
            <h2 className="mt-0.5 text-xl font-extrabold text-white">AI Shelf Curator</h2>
            <p className="mt-1 text-xs text-slate-400">
              Describe any vibe, mood, or theme — CineBridge curates matching catalog titles with
              reasons and saves them straight to your Collections in 1 click.
            </p>
          </div>

          <form onSubmit={(e) => void handleSuggestCollection(e)} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={collectionTheme}
                onChange={(e) => setCollectionTheme(e.target.value)}
                placeholder="e.g. Rainy Tbilisi autumn neo-noir, Mind-bending sci-fi under 2h..."
                className="flex-1 rounded-2xl border border-white/15 bg-[#080b12] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                required
              />
              <button
                type="submit"
                disabled={busy || !consent?.aiEnabled}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                Curate Shelf
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SHELF_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSuggestCollection(undefined, p)}
                  className="rounded-full border border-white/10 bg-[#080b12] px-3 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
                >
                  {p}
                </button>
              ))}
            </div>
          </form>

          {collectionSuggest && (
            <div className="space-y-4 rounded-2xl border border-amber-400/25 bg-[#080b12] p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <h3 className="text-lg font-extrabold text-white">
                    {collectionSuggest.suggestedName}
                  </h3>
                  <p className="text-xs text-slate-400">{collectionSuggest.suggestedDescription}</p>
                  {collectionSuggest.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {collectionSuggest.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {createdCollectionId ? (
                  <button
                    type="button"
                    onClick={() => router.push(`/collections/${createdCollectionId}`)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-extrabold text-slate-950"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Open Saved Collection →
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={creatingShelf}
                    onClick={() => void handleCreateSuggestedCollection()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                  >
                    {creatingShelf ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <FolderPlus className="h-4 w-4" aria-hidden="true" />
                    )}
                    Create This Collection ({collectionSuggest.titles.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {collectionSuggest.titles.map((t) => {
                  const poster = optimizePosterUrl(t.posterUrl, "w342");
                  return (
                    <Link
                      key={t.id}
                      href={`/titles/${t.id}`}
                      className="cb-card flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d111b] transition hover:border-amber-400/50"
                    >
                      <div className="relative aspect-[2/3] w-full bg-[#141926]">
                        {poster ? (
                          <img
                            src={poster}
                            alt={t.canonicalTitle}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            <Film className="h-8 w-8" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 p-3">
                        <p className="line-clamp-1 text-xs font-extrabold text-white">
                          {t.canonicalTitle}
                        </p>
                        {t.releaseYear && (
                          <p className="text-[10px] text-slate-400">{t.releaseYear}</p>
                        )}
                        <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-slate-300">
                          {t.reason}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================
          TAB 3: PRIVACY-FIRST TICKET OCR ASSISTANT
         ================================================================ */}
      {tab === "ocr" && (
        <section className="space-y-5 rounded-3xl border border-white/10 bg-[#0d111b] p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-300">
                <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                PII-Redacted Cinema Ticket Parser
              </div>
              <h2 className="mt-0.5 text-xl font-extrabold text-white">Ticket OCR Assistant</h2>
              <p className="mt-1 text-xs text-slate-400">
                Paste any booking SMS or email confirmation. Emails, phones, cards &amp; QR codes
                are automatically scrubbed before extraction.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTicketText(SAMPLE_TICKET_TEXT)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <Wand2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Load Sample Ticket
            </button>
          </div>

          <form onSubmit={(e) => void handleTicketOcr(e)} className="space-y-3">
            <textarea
              rows={5}
              value={ticketText}
              onChange={(e) => setTicketText(e.target.value)}
              placeholder="Paste cinema ticket confirmation, SMS, or OCR text here..."
              className="w-full rounded-2xl border border-white/15 bg-[#080b12] p-4 font-mono text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              required
            />
            <button
              type="submit"
              disabled={busy || !consent?.aiEnabled}
              className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              {busy ? "Redacting & Extracting..." : "Redact PII & Extract Visit Draft"}
            </button>
          </form>

          {ocrDraft && (
            <div className="space-y-4 rounded-2xl border border-teal-400/30 bg-[#080b12] p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                  Confidence: {Math.round(ocrDraft.confidence * 100)}%
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                  Confirmation Required
                </span>
                {ocrDraft.redactedFields.map((f) => (
                  <span
                    key={f}
                    className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200"
                  >
                    Redacted: {f}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3">
                  <p className="text-[10px] uppercase text-slate-500">Matched Film</p>
                  <p className="mt-1 font-extrabold text-white">
                    {ocrDraft.matchedCanonicalTitle ?? ocrDraft.extractedTitleGuess ?? "Unknown"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3">
                  <p className="text-[10px] uppercase text-slate-500">Cinema</p>
                  <p className="mt-1 font-bold text-slate-200">{ocrDraft.cinemaName ?? "—"}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3">
                  <p className="text-[10px] uppercase text-slate-500">Format</p>
                  <p className="mt-1 font-bold text-amber-300">{ocrDraft.format}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3">
                  <p className="text-[10px] uppercase text-slate-500">Hall / Seat</p>
                  <p className="mt-1 font-bold text-slate-200">
                    {[ocrDraft.auditorium, ocrDraft.seat].filter(Boolean).join(" • ") || "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3">
                  <p className="text-[10px] uppercase text-slate-500">Date</p>
                  <p className="mt-1 font-bold text-slate-200">{ocrDraft.visitedAt ?? "—"}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0d111b] p-3">
                  <p className="text-[10px] uppercase text-slate-500">Ticket Price</p>
                  <p className="mt-1 font-bold text-slate-200">
                    {ocrDraft.ticketPriceMinor != null
                      ? `${(ocrDraft.ticketPriceMinor / 100).toFixed(2)} ${ocrDraft.currencyCode ?? ""}`
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={
                    ocrDraft.matchedCanonicalTitleId
                      ? `/diary/new?titleId=${ocrDraft.matchedCanonicalTitleId}`
                      : "/diary/new"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                >
                  <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                  Open in Log Cinema Visit Studio →
                </Link>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================
          TAB 4: VERIFIED CINEMA WRAPPED & PLAYABLE INTERACTIVE QUIZ
         ================================================================ */}
      {tab === "recap" && (
        <RecapQuizPanel
          recap={recap}
          year={recapYear}
          busy={busy}
          onChangeYear={setRecapYear}
          onGenerate={handleLoadRecap}
        />
      )}
    </div>
  );
}
