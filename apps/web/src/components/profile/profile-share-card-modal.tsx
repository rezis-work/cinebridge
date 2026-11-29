"use client";

import React, { useState } from "react";
import { Check, Copy, Download, Film, Share2, Sparkles, X } from "lucide-react";
import { AvatarDisplay, getInitials, resolveProfileTheme } from "./profile-theme";
import type { PublicProfileShowcaseDto } from "./types";

type CardAspect = "story" | "square";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function ProfileShareCardModal({
  showcase,
  onClose,
}: {
  showcase: PublicProfileShowcaseDto;
  onClose: () => void;
}) {
  const [aspect, setAspect] = useState<CardAspect>("story");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const { profile, tasteFingerprint, allTimeFour, passport } = showcase;
  const theme = resolveProfileTheme(profile.accentTheme);
  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/u/${encodeURIComponent(profile.username)}`
      : `https://cinebridge-delta.vercel.app/u/${encodeURIComponent(profile.username)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const width = 1080;
      const height = aspect === "story" ? 1920 : 1080;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Dark cinema backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, "#0b0f1a");
      bgGrad.addColorStop(0.55, "#111629");
      bgGrad.addColorStop(1, "#090c14");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Theme glow orb
      const radGrad = ctx.createRadialGradient(width * 0.2, height * 0.14, 20, width * 0.2, height * 0.14, 520);
      radGrad.addColorStop(0, `${theme.hex}44`);
      radGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = radGrad;
      ctx.fillRect(0, 0, width, height);

      // Brand header
      ctx.fillStyle = theme.hex;
      ctx.font = "700 28px system-ui, -apple-system, sans-serif";
      ctx.fillText("CINEBRIDGE · CINEPHILE PASSPORT", 76, 98);

      // Avatar badge
      const avY = aspect === "story" ? 170 : 140;
      const avSize = 136;
      const avGrad = ctx.createLinearGradient(76, avY, 76 + avSize, avY + avSize);
      avGrad.addColorStop(0, theme.hex);
      avGrad.addColorStop(1, theme.hexSecondary);
      drawRoundedRect(ctx, 76, avY, avSize, avSize, 32);
      ctx.fillStyle = avGrad;
      ctx.fill();

      ctx.fillStyle = "#090c14";
      ctx.font = "900 52px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(getInitials(profile.displayName, profile.username), 76 + avSize / 2, avY + avSize / 2 + 2);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";

      // Name & username
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 54px system-ui, -apple-system, sans-serif";
      ctx.fillText(profile.displayName.slice(0, 24), 244, avY + 58);

      ctx.fillStyle = theme.hex;
      ctx.font = "600 30px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(`@${profile.username}`, 244, avY + 104);

      // Archetype pill
      const archY = avY + 184;
      drawRoundedRect(ctx, 76, archY, width - 152, 114, 24);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fill();
      ctx.strokeStyle = `${theme.hex}55`;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = theme.hex;
      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.fillText("CINEPHILE ARCHETYPE", 108, archY + 42);
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 36px system-ui, -apple-system, sans-serif";
      ctx.fillText((tasteFingerprint?.archetype ?? "CineBridge Member").slice(0, 36), 108, archY + 88);

      // Stats row
      const statsY = archY + 150;
      const stats = [
        { label: "WATCHED", val: String(tasteFingerprint?.watchedCount ?? profile.watchedCount ?? 0) },
        {
          label: "AVG RATING",
          val: tasteFingerprint?.averageRating ? `${tasteFingerprint.averageRating.toFixed(1)}★` : "—",
        },
        { label: "REVIEWS", val: String(profile.reviewsCount) },
        { label: "THEATERS", val: String(passport?.totalPublicVisits ?? 0) },
      ];
      const boxW = (width - 152 - 36) / 4;
      stats.forEach((s, i) => {
        const bx = 76 + i * (boxW + 12);
        drawRoundedRect(ctx, bx, statsY, boxW, 118, 20);
        ctx.fillStyle = "rgba(255,255,255,0.04)";
        ctx.fill();
        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 20px system-ui, -apple-system, sans-serif";
        ctx.fillText(s.label, bx + 22, statsY + 42);
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 40px system-ui, -apple-system, sans-serif";
        ctx.fillText(s.val, bx + 22, statsY + 92);
      });

      // All-Time 4 list
      const favY = statsY + 160;
      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 24px system-ui, -apple-system, sans-serif";
      ctx.fillText("MY ALL-TIME 4", 76, favY);

      const favs = allTimeFour.slice(0, 4);
      favs.forEach((f, idx) => {
        const fy = favY + 26 + idx * (aspect === "story" ? 96 : 62);
        drawRoundedRect(ctx, 76, fy, width - 152, aspect === "story" ? 78 : 50, 16);
        ctx.fillStyle = "rgba(255,255,255,0.045)";
        ctx.fill();
        ctx.fillStyle = theme.hex;
        ctx.font = "800 28px system-ui, -apple-system, sans-serif";
        ctx.fillText(`0${idx + 1}`, 102, fy + (aspect === "story" ? 48 : 34));
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 28px system-ui, -apple-system, sans-serif";
        const label = `${f.canonicalTitle}${f.releaseYear ? ` (${f.releaseYear})` : ""}`.slice(0, 38);
        ctx.fillText(label, 162, fy + (aspect === "story" ? 48 : 34));
        if (f.rating) {
          ctx.fillStyle = theme.hex;
          ctx.textAlign = "right";
          ctx.fillText(`${f.rating.toFixed(1)}★`, width - 104, fy + (aspect === "story" ? 48 : 34));
          ctx.textAlign = "left";
        }
      });

      // Top Genres (in story layout)
      if (aspect === "story" && tasteFingerprint && tasteFingerprint.topGenres.length > 0) {
        const genY = favY + 460;
        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 24px system-ui, -apple-system, sans-serif";
        ctx.fillText("TASTE DNA · TOP GENRES", 76, genY);

        tasteFingerprint.topGenres.slice(0, 4).forEach((g, idx) => {
          const gy = genY + 42 + idx * 72;
          ctx.fillStyle = "#e2e8f0";
          ctx.font = "600 26px system-ui, -apple-system, sans-serif";
          ctx.fillText(g.name, 76, gy);
          ctx.fillStyle = theme.hex;
          ctx.textAlign = "right";
          ctx.fillText(`${g.pct}%`, width - 76, gy);
          ctx.textAlign = "left";

          drawRoundedRect(ctx, 76, gy + 14, width - 152, 16, 8);
          ctx.fillStyle = "rgba(255,255,255,0.08)";
          ctx.fill();

          const barW = Math.max(24, ((width - 152) * Math.min(100, g.pct)) / 100);
          drawRoundedRect(ctx, 76, gy + 14, barW, 16, 8);
          ctx.fillStyle = theme.hex;
          ctx.fill();
        });
      }

      // Footer
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.font = "600 26px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(shareUrl.replace(/^https?:\/\//, ""), 76, height - 66);

      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `cinebridge-${profile.username}-${aspect}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="relative w-full max-w-lg rounded-3xl border border-white/[0.12] bg-[#0d1018] p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-xl border border-white/10 p-1.5 text-slate-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2">
          <Share2 className={`h-4 w-4 ${theme.accentText}`} />
          <h3 className="text-base font-bold text-white">Share CineBridge Profile Card</h3>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Export a crisp PNG for Instagram Stories, Discord, Telegram, or X.
        </p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setAspect("story")}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              aspect === "story"
                ? `${theme.accentBorder} ${theme.accentBg} ${theme.accentText}`
                : "border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            9:16 Story Card
          </button>
          <button
            type="button"
            onClick={() => setAspect("square")}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              aspect === "square"
                ? `${theme.accentBorder} ${theme.accentBg} ${theme.accentText}`
                : "border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            1:1 Square Poster
          </button>
        </div>

        {/* Live Card Preview */}
        <div
          className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#0b0f1a] via-[#13182a] to-[#090c14] p-5"
          style={{
            backgroundImage: `radial-gradient(circle at 18% 12%, ${theme.bannerGlow}, transparent 55%)`,
          }}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-bold tracking-[0.2em] uppercase ${theme.accentText}`}>
              CineBridge Passport
            </span>
            <Sparkles className={`h-3.5 w-3.5 ${theme.accentText}`} />
          </div>

          <div className="mt-4 flex items-center gap-3.5">
            <AvatarDisplay
              avatarAssetKey={profile.avatarAssetKey}
              displayName={profile.displayName}
              username={profile.username}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-lg font-extrabold text-white">{profile.displayName}</p>
              <p className={`font-mono text-xs ${theme.accentText}`}>@{profile.username}</p>
            </div>
          </div>

          {tasteFingerprint && (
            <div className={`mt-4 rounded-xl border ${theme.accentBorder} bg-white/[0.03] px-3.5 py-2.5`}>
              <p className={`text-[10px] font-bold uppercase tracking-wider ${theme.accentText}`}>
                Cinephile Archetype
              </p>
              <p className="mt-0.5 text-sm font-bold text-white">{tasteFingerprint.archetype}</p>
              <p className="text-[11px] text-slate-400">{tasteFingerprint.archetypeSubline}</p>
            </div>
          )}

          {allTimeFour.length > 0 && (
            <div className="mt-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                All-Time Favorites
              </p>
              <div className="mt-1.5 space-y-1">
                {allTimeFour.slice(0, 4).map((f, i) => (
                  <div
                    key={f.titleId}
                    className="flex items-center justify-between rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-2 truncate text-slate-100">
                      <span className={`font-mono text-[11px] font-bold ${theme.accentText}`}>
                        0{i + 1}
                      </span>
                      <Film className="h-3 w-3 shrink-0 text-slate-500" />
                      <span className="truncate font-medium">{f.canonicalTitle}</span>
                    </span>
                    {f.rating && (
                      <span className={`ml-2 shrink-0 font-mono text-[11px] font-bold ${theme.accentText}`}>
                        {f.rating.toFixed(1)}★
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="mt-4 truncate font-mono text-[10px] text-slate-500">
            {shareUrl.replace(/^https?:\/\//, "")}
          </p>
        </div>

        <div className="mt-4 flex gap-2.5">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPng()}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${theme.primaryButton}`}
          >
            <Download className="h-4 w-4" />
            {downloading ? "Rendering PNG..." : "Download PNG Card"}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-white/30"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy Link"}
          </button>
        </div>
      </div>
    </div>
  );
}
