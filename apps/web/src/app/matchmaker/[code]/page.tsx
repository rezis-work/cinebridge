"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  Film,
  Flame,
  Heart,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { MatchCelebrationModal } from "@/components/matchmaker/match-celebration-modal";
import { SwipeDeckCard } from "@/components/matchmaker/swipe-deck-card";
import {
  formatRuntime,
  getStoredGuestToken,
  saveStoredGuestToken,
  type HydratedDeckCardDto,
  type MatchmakerMatchDto,
  type MatchmakerSessionStateDto,
  type SwipeDecision,
} from "@/components/matchmaker/types";
import { AvatarDisplay } from "@/components/profile/profile-theme";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";

export default function MatchmakerRoomPage() {
  const params = useParams();
  const rawCode = String(params?.code ?? "").toUpperCase();
  const { account } = useAuth();

  const [state, setState] = useState<MatchmakerSessionStateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guestToken, setGuestToken] = useState<string | null>(null);

  // Guest join form
  const [joinName, setJoinName] = useState("");
  const [joining, setJoining] = useState(false);

  // Swipe UX state
  const [flyingDir, setFlyingDir] = useState<SwipeDecision | null>(null);
  const [swiping, setSwiping] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showMatchesDrawer, setShowMatchesDrawer] = useState(false);
  const [celebratingMatch, setCelebratingMatch] = useState<MatchmakerMatchDto | null>(null);

  // Track already-seen match IDs so polling automatically pops the celebration modal for NEW matches!
  const seenMatchIdsRef = useRef<Set<string>>(new Set());
  const hasHydratedMatchesRef = useRef(false);

  const buildHeaders = useCallback(
    (token: string | null): Record<string, string> =>
      token ? { "x-matchmaker-guest-token": token } : {},
    [],
  );

  // Hydrate stored guest token on mount
  useEffect(() => {
    if (!rawCode) return;
    setGuestToken(getStoredGuestToken(rawCode));
  }, [rawCode]);

  const fetchSession = useCallback(
    async (silent = false) => {
      if (!rawCode) return;
      if (!silent) setLoading(true);
      try {
        const token = guestToken ?? getStoredGuestToken(rawCode);
        const data = await apiRequest<MatchmakerSessionStateDto>(
          `/v1/matchmaker/sessions/${encodeURIComponent(rawCode)}`,
          { headers: buildHeaders(token) },
        );

        // Detect newly discovered matches from partner's swipes during live polling!
        if (hasHydratedMatchesRef.current) {
          const brandNew = data.matches.find((m) => !seenMatchIdsRef.current.has(m.titleId));
          if (brandNew) {
            seenMatchIdsRef.current.add(brandNew.titleId);
            setCelebratingMatch(brandNew);
          }
        } else {
          for (const m of data.matches) seenMatchIdsRef.current.add(m.titleId);
          hasHydratedMatchesRef.current = true;
        }

        setState(data);
        setError(null);
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : "Could not load Movie Night room");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [rawCode, guestToken, buildHeaders],
  );

  // Initial load + reload when auth/guestToken changes
  useEffect(() => {
    void fetchSession(false);
  }, [fetchSession, account?.user.id]);

  // Lightweight live sync polling (2.5s) while in the room so partner's matches pop instantly!
  useEffect(() => {
    if (!state?.viewerParticipant) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchSession(true);
      }
    }, 2500);
    return () => clearInterval(interval);
  }, [state?.viewerParticipant, fetchSession]);

  const remainingCards = useMemo<HydratedDeckCardDto[]>(() => {
    if (!state) return [];
    return state.deck.filter((card) => card.viewerDecision === null);
  }, [state]);

  const currentCard = remainingCards[0] ?? null;
  const nextCard = remainingCards[1] ?? null;
  const swipedCount = state ? state.deck.length - remainingCards.length : 0;

  const handleJoinRoom = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (joining) return;
    if (!account && !joinName.trim()) return;

    setJoining(true);
    setError(null);
    try {
      const token = guestToken ?? getStoredGuestToken(rawCode);
      const data = await apiRequest<MatchmakerSessionStateDto>(
        `/v1/matchmaker/sessions/${encodeURIComponent(rawCode)}/join`,
        {
          method: "POST",
          headers: buildHeaders(token),
          body: JSON.stringify({
            displayName: !account ? joinName.trim() : undefined,
            guestToken: token ?? undefined,
          }),
        },
      );
      if (data.guestToken) {
        saveStoredGuestToken(rawCode, data.guestToken);
        setGuestToken(data.guestToken);
      }
      for (const m of data.matches) seenMatchIdsRef.current.add(m.titleId);
      hasHydratedMatchesRef.current = true;
      setState(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join room");
    } finally {
      setJoining(false);
    }
  };

  const handleSwipe = useCallback(
    async (decision: SwipeDecision) => {
      if (!currentCard || !state?.viewerParticipant || swiping || flyingDir) return;
      const targetCard = currentCard;
      setFlyingDir(decision);
      setSwiping(true);

      // Let the fly-out animation play cleanly (~220ms) while sending the API request in parallel!
      const token = guestToken ?? getStoredGuestToken(rawCode);
      const apiPromise = apiRequest<{
        vote: { titleId: string; decision: SwipeDecision };
        newMatch: MatchmakerMatchDto | null;
        matches: MatchmakerMatchDto[];
        participants: MatchmakerSessionStateDto["participants"];
      }>(`/v1/matchmaker/sessions/${encodeURIComponent(rawCode)}/swipe`, {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({
          titleId: targetCard.id,
          decision,
          guestToken: token ?? undefined,
        }),
      });

      const animDelay = new Promise<void>((resolve) => setTimeout(resolve, 210));

      try {
        const [res] = await Promise.all([apiPromise, animDelay]);
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            deck: prev.deck.map((c) =>
              c.id === targetCard.id ? { ...c, viewerDecision: decision } : c,
            ),
            matches: res.matches,
            participants: res.participants,
          };
        });

        if (res.newMatch && !seenMatchIdsRef.current.has(res.newMatch.titleId)) {
          seenMatchIdsRef.current.add(res.newMatch.titleId);
          setCelebratingMatch(res.newMatch);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not record swipe");
      } finally {
        setFlyingDir(null);
        setSwiping(false);
      }
    },
    [currentCard, state?.viewerParticipant, swiping, flyingDir, guestToken, rawCode, buildHeaders],
  );

  const handleUndo = useCallback(async () => {
    if (!state?.viewerParticipant || swipedCount === 0 || undoing || swiping) return;
    setUndoing(true);
    try {
      const token = guestToken ?? getStoredGuestToken(rawCode);
      const data = await apiRequest<MatchmakerSessionStateDto>(
        `/v1/matchmaker/sessions/${encodeURIComponent(rawCode)}/undo`,
        {
          method: "POST",
          headers: buildHeaders(token),
          body: JSON.stringify({ guestToken: token ?? undefined }),
        },
      );
      setState(data);
    } finally {
      setUndoing(false);
    }
  }, [state?.viewerParticipant, swipedCount, undoing, swiping, guestToken, rawCode, buildHeaders]);

  // Desktop Keyboard Shortcuts: ← Pass, → Watch, ↑ Super-Like, Z Undo
  useEffect(() => {
    if (!state?.viewerParticipant || celebratingMatch || showMatchesDrawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        void handleSwipe("PASS");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        void handleSwipe("WATCH");
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        void handleSwipe("SUPER_LIKE");
      } else if (e.key.toLowerCase() === "z" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        void handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state?.viewerParticipant, celebratingMatch, showMatchesDrawer, handleSwipe, handleUndo]);

  const handleShareInvite = async () => {
    const shareUrl = `${window.location.origin}/matchmaker/${encodeURIComponent(rawCode)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: state?.session.title ?? "CineBridge Movie Night",
          text: `Join my CineBridge Movie Night swipe room (code: ${rawCode}) and let's pick what to watch!`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 py-10">
        <div className="cb-shimmer h-16 rounded-2xl" />
        <div className="cb-shimmer mx-auto h-[520px] max-w-[380px] rounded-[2rem]" />
      </div>
    );
  }

  if (error && !state) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-white/10 bg-[#0d111b] p-8 text-center">
        <Film className="mx-auto h-10 w-10 text-rose-300" />
        <h1 className="mt-3 text-xl font-extrabold text-white">Room Not Found</h1>
        <p className="mt-1 text-sm text-slate-400">{error}</p>
        <Link
          href="/matchmaker"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Start a New Movie Night
        </Link>
      </div>
    );
  }

  if (!state) return null;

  // ============================================================
  // JOIN GATE (Friend opened a shared link!)
  // ============================================================
  if (!state.viewerParticipant) {
    const host = state.participants.find((p) => p.isHost) ?? state.participants[0];
    return (
      <div className="mx-auto max-w-lg py-6">
        <div className="overflow-hidden rounded-3xl border border-amber-400/30 bg-gradient-to-b from-[#171425] to-[#0c101a] p-6 text-center shadow-2xl sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-200">
            <Flame className="h-3.5 w-3.5 text-amber-300" />
            Movie Night Invite · {state.session.code}
          </span>

          <h1 className="mt-4 text-2xl font-black text-white sm:text-3xl">
            {state.session.title}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {host ? (
              <>
                <strong className="text-white">{host.displayName}</strong> invited you to swipe on{" "}
                <strong className="text-amber-300">{state.deck.length} films</strong>. First mutual
                right-swipe wins tonight!
              </>
            ) : (
              <>Swipe on {state.deck.length} curated films together to pick tonight&apos;s movie!</>
            )}
          </p>

          {account ? (
            <button
              type="button"
              disabled={joining}
              onClick={() => void handleJoinRoom()}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-300 to-teal-400 px-5 py-3.5 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-105 disabled:opacity-60"
            >
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Heart className="h-4 w-4 fill-slate-950" />
              )}
              Join as {account.profile.displayName} &amp; Start Swiping
            </button>
          ) : (
            <form onSubmit={(e) => void handleJoinRoom(e)} className="mt-6 space-y-3 text-left">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Your Name (no account needed!)
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={40}
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Enter your name (e.g. Alex)…"
                  className="w-full rounded-2xl border border-white/15 bg-[#080b12] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60"
                />
              </div>
              <button
                type="submit"
                disabled={joining || !joinName.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-400 via-amber-300 to-orange-400 px-5 py-3.5 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-105 disabled:opacity-50"
              >
                {joining ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Heart className="h-4 w-4 fill-slate-950" />
                )}
                Join &amp; Start Swiping
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ============================================================
  // LIVE SWIPE DECK ROOM
  // ============================================================
  const soloInRoom = state.participants.length < 2;

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-12">
      {/* Top Room Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/[0.09] bg-[#0d111b] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/matchmaker"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition hover:text-white"
            aria-label="Back to Matchmaker lobby"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-extrabold text-white sm:text-base">
                {state.session.title}
              </h1>
              <span className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-400/12 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200">
                {state.session.code}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Card {Math.min(swipedCount + 1, state.deck.length)} of {state.deck.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMatchesDrawer(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
              state.matches.length > 0
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                : "border-white/12 bg-white/[0.04] text-slate-300 hover:text-white"
            }`}
          >
            <Heart
              className={`h-3.5 w-3.5 ${state.matches.length > 0 ? "fill-emerald-300 text-emerald-300" : ""}`}
            />
            {state.matches.length} {state.matches.length === 1 ? "Match" : "Matches"}
          </button>

          <button
            type="button"
            onClick={() => void handleShareInvite()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:brightness-105 active:scale-95"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied!
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                Invite
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Participants Bar + Share Banner if waiting for friend */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/[0.07] bg-[#0a0d16] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {state.participants.map((p) => (
            <div
              key={p.id}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1.5 pr-3 text-xs"
            >
              <AvatarDisplay
                avatarAssetKey={p.avatarKey}
                displayName={p.displayName}
                username={p.username ?? p.displayName}
                size="xs"
                className="!h-5 !w-5 !rounded-full"
              />
              <span className="font-bold text-white">
                {p.displayName}
                {p.isViewer ? " (You)" : ""}
              </span>
              <span className="font-mono text-[10px] text-amber-300">
                {p.swipedCount}/{state.deck.length}
              </span>
            </div>
          ))}
        </div>

        {soloInRoom && (
          <button
            type="button"
            onClick={() => void handleShareInvite()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200"
          >
            <Copy className="h-3.5 w-3.5" />
            Waiting for a friend — tap to copy invite link (you can start swiping now!)
          </button>
        )}
      </div>

      {/* Main Swipe Deck OR End-of-Deck Summary */}
      {currentCard ? (
        <div className="space-y-5">
          {/* Draggable Card Stack */}
          <SwipeDeckCard
            card={currentCard}
            nextCard={nextCard}
            flyingDirection={flyingDir}
            disabled={swiping}
            onSwipe={(d) => void handleSwipe(d)}
          />

          {/* Big Tactile Swipe Action Dock */}
          <div className="mx-auto flex max-w-[380px] items-center justify-center gap-4 pt-1">
            {/* Undo */}
            <button
              type="button"
              disabled={swipedCount === 0 || undoing || swiping}
              onClick={() => void handleUndo()}
              title="Undo last swipe (Z)"
              aria-label="Undo last swipe"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/35 bg-amber-400/10 text-amber-300 shadow-lg transition hover:scale-105 hover:bg-amber-400/20 active:scale-90 disabled:opacity-30"
            >
              {undoing ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <RotateCcw className="h-5 w-5" />
              )}
            </button>

            {/* PASS (Left) */}
            <button
              type="button"
              disabled={swiping}
              onClick={() => void handleSwipe("PASS")}
              title="Pass (←)"
              aria-label="Pass on this film"
              className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-rose-400/50 bg-rose-500/15 text-rose-300 shadow-xl shadow-rose-950/50 transition hover:scale-105 hover:bg-rose-500/25 active:scale-90 disabled:opacity-50"
            >
              <X className="h-8 w-8 stroke-[2.75]" />
            </button>

            {/* SUPER-LIKE (Up) */}
            <button
              type="button"
              disabled={swiping}
              onClick={() => void handleSwipe("SUPER_LIKE")}
              title="Super-Like! Must watch tonight (↑)"
              aria-label="Super-like this film"
              className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-300/60 bg-gradient-to-b from-amber-300/25 to-orange-500/20 text-amber-300 shadow-xl shadow-amber-950/40 transition hover:scale-105 hover:from-amber-300/35 active:scale-90 disabled:opacity-50"
            >
              <Star className="h-6 w-6 fill-amber-300 text-amber-300" />
            </button>

            {/* WATCH (Right) */}
            <button
              type="button"
              disabled={swiping}
              onClick={() => void handleSwipe("WATCH")}
              title="Watch tonight! (→)"
              aria-label="Swipe right to watch this film"
              className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-400/60 bg-emerald-500/20 text-emerald-300 shadow-xl shadow-emerald-950/50 transition hover:scale-105 hover:bg-emerald-500/30 active:scale-90 disabled:opacity-50"
            >
              <Heart className="h-8 w-8 fill-emerald-300 text-emerald-300" />
            </button>
          </div>

          <p className="hidden text-center text-[11px] text-slate-500 sm:block">
            Drag cards or press{" "}
            <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              ←
            </kbd>{" "}
            Pass ·{" "}
            <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              →
            </kbd>{" "}
            Watch ·{" "}
            <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              ↑
            </kbd>{" "}
            Super-Like ·{" "}
            <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              Z
            </kbd>{" "}
            Undo
          </p>
        </div>
      ) : (
        /* End-of-Deck Summary Screen */
        <div className="rounded-3xl border border-white/10 bg-[#0d111b] p-6 text-center shadow-2xl sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-200">
            <Sparkles className="h-3.5 w-3.5" />
            Deck Complete!
          </span>

          <h2 className="mt-3 text-2xl font-black text-white">
            {state.matches.length > 0
              ? `You Found ${state.matches.length} Movie Night ${state.matches.length === 1 ? "Match" : "Matches"}!`
              : soloInRoom
                ? "Your Swipes Are Locked In!"
                : "Waiting on Your Partner's Swipes…"}
          </h2>

          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
            {state.matches.length > 0
              ? "Tap any match below to play the trailer, check runtime, and see where to stream it right now."
              : "Send the invite link — the instant they swipe right on any film you liked, It's a Match! will pop right here."}
          </p>

          {state.matches.length > 0 ? (
            <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
              {state.matches.map((m) => {
                const poster = optimizePosterUrl(m.title.posterUrl, "w342");
                const runtimeStr = formatRuntime(m.title.runtimeMinutes);
                return (
                  <button
                    key={m.titleId}
                    type="button"
                    onClick={() => setCelebratingMatch(m)}
                    className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition hover:scale-[1.01] ${
                      m.isSuperMatch
                        ? "border-amber-400/50 bg-amber-400/10"
                        : "border-emerald-400/35 bg-emerald-500/10"
                    }`}
                  >
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141926]">
                      {poster ? (
                        <img
                          src={poster}
                          alt={m.title.canonicalTitle}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Film className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {m.isSuperMatch && (
                          <Star className="h-3.5 w-3.5 shrink-0 fill-amber-300 text-amber-300" />
                        )}
                        <p className="truncate text-sm font-extrabold text-white">
                          {m.title.canonicalTitle}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-300">
                        {m.title.releaseYear ?? ""}
                        {runtimeStr ? ` · ${runtimeStr}` : ""}
                      </p>
                      <p className="mt-1 text-[11px] font-bold text-amber-300">
                        Trailer &amp; Where to Watch →
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => void handleShareInvite()}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-3 text-xs font-extrabold text-slate-950"
              >
                <Share2 className="h-4 w-4" />
                {copiedLink ? "Invite Link Copied!" : "Share Room Link"}
              </button>
              <Link
                href="/matchmaker"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] px-5 py-3 text-xs font-bold text-white hover:bg-white/[0.1]"
              >
                Start Fresh Deck
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Matches Tray Modal / Drawer */}
      {showMatchesDrawer && (
        <div
          className="fixed inset-0 z-[85] flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Matched films"
        >
          <button
            type="button"
            aria-label="Close matches"
            onClick={() => setShowMatchesDrawer(false)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/15 bg-[#0c101a] p-5 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
                <Heart className="h-4 w-4 fill-emerald-300 text-emerald-300" />
                Matched Tonight ({state.matches.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowMatchesDrawer(false)}
                className="rounded-xl border border-white/10 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {state.matches.length === 0 ? (
              <div className="py-12 text-center">
                <Users className="mx-auto h-9 w-9 text-slate-500" />
                <p className="mt-3 text-sm font-bold text-white">No matches yet</p>
                <p className="mt-1 text-xs text-slate-400">
                  Keep swiping — the moment two people swipe right on the same movie, it appears
                  here!
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {state.matches.map((m) => {
                  const poster = optimizePosterUrl(m.title.posterUrl, "w185");
                  const runtimeStr = formatRuntime(m.title.runtimeMinutes);
                  return (
                    <button
                      key={m.titleId}
                      type="button"
                      onClick={() => {
                        setShowMatchesDrawer(false);
                        setCelebratingMatch(m);
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#080b12] p-3 text-left transition hover:border-amber-400/45"
                    >
                      <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-[#141926]">
                        {poster ? (
                          <img
                            src={poster}
                            alt={m.title.canonicalTitle}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            <Film className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {m.isSuperMatch && (
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                              SUPER
                            </span>
                          )}
                          <p className="truncate text-sm font-bold text-white">
                            {m.title.canonicalTitle}
                          </p>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {m.title.releaseYear ?? ""}
                          {runtimeStr ? ` · ${runtimeStr}` : ""} · Liked by{" "}
                          {m.likedBy.map((p) => p.displayName).join(", ")}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-amber-300">Open →</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* "IT'S A MATCH!" Celebration Modal (Runtime + Official Trailer + Where to Watch) */}
      <MatchCelebrationModal
        match={celebratingMatch}
        onClose={() => setCelebratingMatch(null)}
      />
    </div>
  );
}
