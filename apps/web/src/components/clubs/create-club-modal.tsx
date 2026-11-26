"use client";

import React, { useState } from "react";
import { Globe, Loader2, Lock, Users, X } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { CLUB_GENRE_OPTIONS, type ClubDto } from "./types";

interface CreateClubModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (club: ClubDto) => void;
}

export function CreateClubModal({ open, onClose, onCreated }: CreateClubModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [genres, setGenres] = useState<string[]>(["Arthouse", "Sci-Fi"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleGenre = (genre: string) => {
    setGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((g) => g !== genre)
        : prev.length < 8
          ? [...prev, genre]
          : prev,
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiRequest<ClubDto>("/v1/clubs", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          visibility,
          focusGenres: genres.length > 0 ? genres : ["Cinema"],
        }),
      });
      setName("");
      setDescription("");
      setGenres(["Arthouse", "Sci-Fi"]);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create club");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Start a Film Club"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#0d111b] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-white">Start a Film Club</h2>
              <p className="text-[11px] text-slate-400">
                Host scheduled watch-along threads &amp; group movie nights.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Club Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Tbilisi Midnight Sci-Fi Society"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              required
              minLength={2}
              maxLength={100}
            />
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Club Manifesto / Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What kind of cinema do you watch? Weekly Friday discussions, IMAX premieres, director deep-dives..."
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080b12] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              maxLength={1000}
            />
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Visibility
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVisibility("PUBLIC")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left text-xs font-bold transition ${
                  visibility === "PUBLIC"
                    ? "border-amber-400 bg-amber-500/15 text-amber-200"
                    : "border-white/10 bg-[#080b12] text-slate-300"
                }`}
              >
                <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p>Public Club</p>
                  <p className="text-[10px] font-normal opacity-75">Anyone can discover &amp; join</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setVisibility("PRIVATE")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left text-xs font-bold transition ${
                  visibility === "PRIVATE"
                    ? "border-violet-400 bg-violet-500/15 text-violet-200"
                    : "border-white/10 bg-[#080b12] text-slate-300"
                }`}
              >
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p>Private Club</p>
                  <p className="text-[10px] font-normal opacity-75">Members-only lounge</p>
                </div>
              </button>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Focus Genres ({genres.length}/8)
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CLUB_GENRE_OPTIONS.map((g) => {
                const active = genres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleGenre(g)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                      active
                        ? "border-amber-400 bg-amber-400 text-slate-950"
                        : "border-white/10 bg-[#080b12] text-slate-300 hover:border-amber-400/45"
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || name.trim().length < 2}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Create Film Club
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
