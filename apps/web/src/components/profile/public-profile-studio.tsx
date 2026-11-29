"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Film,
  ImagePlus,
  Palette,
  Pin,
  Save,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { cachedSearchRequest, useDebouncedSearchQuery } from "@/lib/search-utils";
import {
  AVATAR_PRESETS,
  AvatarDisplay,
  BANNER_PRESETS,
  PROFILE_THEMES,
  resolveProfileTheme,
} from "./profile-theme";
import type { ProfileAccentTheme } from "./types";

interface PinnedMovieItem {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
}

interface CatalogSearchResponse {
  items: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  }>;
}

async function compressAvatarFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");

  // Center-crop square
  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  bitmap.close();

  const webp = canvas.toDataURL("image/webp", 0.82);
  if (webp.startsWith("data:image/webp") && webp.length < 130_000) return webp;
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function PublicProfileStudio({
  username,
  displayName,
  initialAvatarAssetKey,
  initialBannerAssetKey,
  initialAccentTheme,
  initialPinnedIds,
  initialShowPassportPublicly,
  librarySuggestions,
  onSaved,
}: {
  username: string;
  displayName: string;
  initialAvatarAssetKey: string | null;
  initialBannerAssetKey: string | null;
  initialAccentTheme: ProfileAccentTheme;
  initialPinnedIds: string[];
  initialShowPassportPublicly: boolean;
  librarySuggestions: PinnedMovieItem[];
  onSaved: () => Promise<void>;
}) {
  const [avatarAssetKey, setAvatarAssetKey] = useState<string | null>(initialAvatarAssetKey);
  const [bannerAssetKey, setBannerAssetKey] = useState<string>(initialBannerAssetKey ?? "auto");
  const [accentTheme, setAccentTheme] = useState<ProfileAccentTheme>(initialAccentTheme);
  const [showPassportPublicly, setShowPassportPublicly] = useState<boolean>(
    initialShowPassportPublicly,
  );
  const [pinnedMovies, setPinnedMovies] = useState<PinnedMovieItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const { debouncedQuery, flushNow: flushPinSearch } = useDebouncedSearchQuery(searchInput, {
    delayMs: 350,
  });
  const [searchResults, setSearchResults] = useState<PinnedMovieItem[]>([]);
  const [searching, setSearching] = useState(false);

  const suggestionsRef = useRef(librarySuggestions);
  suggestionsRef.current = librarySuggestions;
  const pinnedKey = initialPinnedIds.slice(0, 4).join(",");

  // Hydrate initial pinned movie details from librarySuggestions or catalog API
  useEffect(() => {
    let active = true;
    const ids = pinnedKey ? pinnedKey.split(",").filter(Boolean) : [];
    const byId = new Map(suggestionsRef.current.map((m) => [m.id, m]));
    const resolved: PinnedMovieItem[] = [];
    const missing: string[] = [];

    for (const id of ids) {
      const hit = byId.get(id);
      if (hit) resolved.push(hit);
      else missing.push(id);
    }

    if (missing.length === 0) {
      setPinnedMovies(resolved);
      return;
    }

    Promise.all(
      missing.map((id) =>
        apiRequest<{
          id: string;
          canonicalTitle: string;
          releaseYear: number | null;
          posterUrl: string | null;
        }>(`/v1/catalog/titles/${id}`).catch(() => null),
      ),
    ).then((fetched) => {
      if (!active) return;
      const fetchedMap = new Map(
        fetched.filter(Boolean).map((t) => [t!.id, t!]),
      );
      const ordered = ids
        .map((id) => byId.get(id) ?? fetchedMap.get(id))
        .filter((x): x is PinnedMovieItem => Boolean(x));
      setPinnedMovies(ordered);
    });

    return () => {
      active = false;
    };
  }, [pinnedKey]);

  useEffect(() => {
    if (debouncedQuery.length < 2) {
      setSearchResults([]);
      return;
    }
    const ctrl = new AbortController();
    setSearching(true);
    cachedSearchRequest<CatalogSearchResponse>(
      `/v1/catalog/titles?q=${encodeURIComponent(debouncedQuery)}&limit=6`,
      ctrl.signal,
    )
      .then((res) => setSearchResults(res.items ?? []))
      .catch(() => {
        if (!ctrl.signal.aborted) setSearchResults([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setSearching(false);
      });
    return () => ctrl.abort();
  }, [debouncedQuery]);

  const theme = resolveProfileTheme(accentTheme);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setStatusMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarAssetKey(compressed);
    } catch {
      setStatusMsg("Could not read image file. Please choose a JPG, PNG, or WebP photo.");
    } finally {
      setUploadingAvatar(false);
      e.target.value = "";
    }
  };

  const addPinnedMovie = (movie: PinnedMovieItem) => {
    setPinnedMovies((prev) => {
      if (prev.some((m) => m.id === movie.id)) return prev;
      if (prev.length >= 4) return [...prev.slice(0, 3), movie];
      return [...prev, movie];
    });
    setSearchInput("");
    setSearchResults([]);
  };

  const movePinned = (index: number, delta: -1 | 1) => {
    setPinnedMovies((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item!);
      return copy;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiRequest("/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify({
          avatarAssetKey,
          bannerAssetKey,
          accentTheme,
          pinnedFavoriteTitleIds: pinnedMovies.map((m) => m.id),
          showPassportPublicly,
        }),
      });
      await onSaved();
      setStatusMsg("Public profile showcase saved!");
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save profile showcase");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-3xl border border-white/[0.09] bg-[#0d1018] p-6 sm:p-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className={`h-4 w-4 ${theme.accentText}`} />
            <h2 className="text-lg font-extrabold text-white">Public Profile Studio</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Customize your avatar, cinema accent theme, banner backdrop, All-Time 4 wall, and public Cinema Passport.
          </p>
        </div>
        <Link
          href={`/u/${encodeURIComponent(username)}`}
          className={`inline-flex items-center gap-1.5 self-start rounded-xl border ${theme.accentBorder} ${theme.accentBg} px-3.5 py-2 text-xs font-bold ${theme.accentText} hover:brightness-110`}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          View /u/{username}
        </Link>
      </div>

      {/* 1. Avatar Upload + Presets */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.07] bg-[#131826]/70 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Profile Avatar
          </p>
          <div className="mt-3 flex items-center gap-4">
            <AvatarDisplay
              avatarAssetKey={avatarAssetKey}
              displayName={displayName}
              username={username}
              size="lg"
              className="border-2 border-white/10"
            />
            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-white hover:border-amber-400/50">
                <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
                {uploadingAvatar ? "Processing..." : "Upload Photo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleAvatarUpload(e)}
                  className="hidden"
                />
              </label>
              {avatarAssetKey && (
                <button
                  type="button"
                  onClick={() => setAvatarAssetKey(null)}
                  className="ml-2 inline-flex items-center gap-1 rounded-xl border border-white/10 px-2.5 py-2 text-[11px] text-slate-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Reset
                </button>
              )}
              <p className="text-[11px] text-slate-500">
                Or pick a Cinema Preset badge below:
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2">
            {AVATAR_PRESETS.map((preset) => {
              const Icon = preset.icon;
              const selected = avatarAssetKey === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setAvatarAssetKey(preset.id)}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${
                    selected
                      ? `${theme.accentBorder} ${theme.accentBg}`
                      : "border-white/[0.07] bg-white/[0.02] hover:border-white/20"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${preset.bg} text-white`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate text-[10px] font-medium text-slate-300">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Accent Theme + Hero Banner + Passport Toggle */}
        <div className="space-y-4 rounded-2xl border border-white/[0.07] bg-[#131826]/70 p-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Palette className="h-3.5 w-3.5 text-amber-300" />
              Accent Theme
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(Object.keys(PROFILE_THEMES) as ProfileAccentTheme[]).map((key) => {
                const t = PROFILE_THEMES[key];
                const active = accentTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAccentTheme(key)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? `${t.accentBorder} ${t.accentBg} ${t.accentText}`
                        : "border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: t.hex }}
                    />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Hero Banner Backdrop
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {BANNER_PRESETS.map((b) => {
                const active = bannerAssetKey === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBannerAssetKey(b.id)}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                      active
                        ? `${theme.accentBorder} ${theme.accentBg} text-white`
                        : "border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    <span className={`h-4 w-6 shrink-0 rounded bg-gradient-to-r ${b.gradient} border border-white/15`} />
                    <span className="truncate">{b.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0d1018]/70 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <Ticket className={`h-4 w-4 ${theme.accentText}`} />
              <div>
                <p className="text-xs font-bold text-white">Show Cinema Passport Publicly</p>
                <p className="text-[11px] text-slate-400">
                  Displays earned badges, top venue & public ticket stubs (seat/price are always hidden).
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={showPassportPublicly}
              onChange={(e) => setShowPassportPublicly(e.target.checked)}
              className="h-4 w-4 accent-amber-400"
            />
          </label>
        </div>
      </div>

      {/* 3. My All-Time 4 Pinned Poster Wall */}
      <div className="mt-5 rounded-2xl border border-white/[0.07] bg-[#131826]/70 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Pin className={`h-3.5 w-3.5 ${theme.accentText}`} />
              My All-Time 4 Pinned Films ({pinnedMovies.length}/4)
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Your #1 pick automatically powers your dynamic hero banner backdrop when set to Auto.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchInput) {
                  e.preventDefault();
                  setSearchInput("");
                  flushPinSearch("");
                }
              }}
              placeholder="Search catalog to pin..."
              className="w-full rounded-xl border border-white/10 bg-[#0d1018] py-1.5 pl-8 pr-8 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400/50"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear pin search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearchInput("");
                  flushPinSearch("");
                }}
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white active:scale-95"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            {(searchResults.length > 0 || searching) && (
              <div className="absolute right-0 top-full z-20 mt-1.5 w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0d1018] shadow-2xl">
                {searching ? (
                  <p className="p-3 text-xs text-slate-400">Searching...</p>
                ) : (
                  searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addPinnedMovie(item)}
                      className="flex w-full items-center gap-2.5 border-b border-white/[0.05] px-3 py-2 text-left text-xs hover:bg-white/[0.06]"
                    >
                      {item.posterUrl ? (
                        <img
                          src={optimizePosterUrl(item.posterUrl, "w185") ?? item.posterUrl}
                          alt={item.canonicalTitle}
                          loading="lazy"
                          decoding="async"
                          className="h-9 w-6 rounded object-cover"
                        />
                      ) : (
                        <Film className="h-4 w-4 text-slate-500" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-white">{item.canonicalTitle}</p>
                        <p className="text-[10px] text-slate-400">{item.releaseYear ?? ""}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Selected 4 slots */}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => {
            const movie = pinnedMovies[slot];
            if (!movie) {
              return (
                <div
                  key={slot}
                  className="flex h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#0d1018]/40 text-center text-[11px] text-slate-500"
                >
                  <Pin className="mb-1 h-4 w-4 opacity-50" />
                  Slot #{slot + 1}
                  <span className="text-[10px] opacity-75">(Auto-filled if empty)</span>
                </div>
              );
            }
            return (
              <div
                key={movie.id}
                className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d1018] p-2"
              >
                <div className="flex items-start gap-2.5">
                  {movie.posterUrl ? (
                    <img
                      src={optimizePosterUrl(movie.posterUrl, "w185") ?? movie.posterUrl}
                      alt={movie.canonicalTitle}
                      loading="lazy"
                      decoding="async"
                      className="h-20 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-xl bg-white/[0.06]">
                      <Film className="h-5 w-5 text-slate-500" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <span className={`font-mono text-[10px] font-bold ${theme.accentText}`}>
                      #{slot + 1}
                    </span>
                    <p className="line-clamp-2 text-xs font-bold text-white">
                      {movie.canonicalTitle}
                    </p>
                    <p className="text-[10px] text-slate-400">{movie.releaseYear ?? ""}</p>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-1.5">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={slot === 0}
                      onClick={() => movePinned(slot, -1)}
                      className="rounded-lg border border-white/10 p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Move earlier"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={slot === pinnedMovies.length - 1}
                      onClick={() => movePinned(slot, 1)}
                      className="rounded-lg border border-white/10 p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Move later"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPinnedMovies((prev) => prev.filter((m) => m.id !== movie.id))
                    }
                    className="rounded-lg border border-white/10 p-1 text-slate-400 hover:text-rose-300"
                    title="Unpin"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick-pin chips from user's own favorites/watched library */}
        {librarySuggestions.length > 0 && pinnedMovies.length < 4 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400">Quick pin from your library:</span>
            {librarySuggestions
              .filter((s) => !pinnedMovies.some((p) => p.id === s.id))
              .slice(0, 6)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addPinnedMovie(s)}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-400/50 hover:text-white"
                >
                  + {s.canonicalTitle}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Save bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {statusMsg ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <Check className="h-3.5 w-3.5" />
            {statusMsg}
          </span>
        ) : (
          <span className="text-xs text-slate-500">
            Changes update your live /u/{username} showcase and social share card immediately.
          </span>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition ${theme.primaryButton}`}
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving Showcase..." : "Save Public Profile Studio"}
        </button>
      </div>
    </section>
  );
}
