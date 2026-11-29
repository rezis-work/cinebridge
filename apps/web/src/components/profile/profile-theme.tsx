"use client";

import React from "react";
import {
  Clapperboard,
  Crown,
  Film,
  Flame,
  Moon,
  Popcorn,
  Sparkles,
  Tv,
} from "lucide-react";
import type { ProfileAccentTheme } from "./types";

export interface ProfileThemeConfig {
  id: ProfileAccentTheme;
  label: string;
  hex: string;
  hexSecondary: string;
  primaryButton: string;
  accentText: string;
  accentBorder: string;
  accentBg: string;
  bannerGlow: string;
  barGradient: string;
}

export const PROFILE_THEMES: Record<ProfileAccentTheme, ProfileThemeConfig> = {
  amber: {
    id: "amber",
    label: "Amber Gold",
    hex: "#f5b841",
    hexSecondary: "#fb923c",
    primaryButton: "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 hover:brightness-105",
    accentText: "text-amber-300",
    accentBorder: "border-amber-400/35",
    accentBg: "bg-amber-400/12",
    bannerGlow: "rgba(245, 184, 65, 0.28)",
    barGradient: "from-amber-400 to-orange-400",
  },
  rose: {
    id: "rose",
    label: "Cinema Rose",
    hex: "#fb7185",
    hexSecondary: "#f43f5e",
    primaryButton: "bg-gradient-to-r from-rose-400 to-pink-500 text-slate-950 hover:brightness-105",
    accentText: "text-rose-300",
    accentBorder: "border-rose-400/35",
    accentBg: "bg-rose-400/12",
    bannerGlow: "rgba(251, 113, 133, 0.28)",
    barGradient: "from-rose-400 to-pink-500",
  },
  emerald: {
    id: "emerald",
    label: "Emerald Reel",
    hex: "#34d399",
    hexSecondary: "#14b8a6",
    primaryButton: "bg-gradient-to-r from-emerald-300 to-teal-400 text-slate-950 hover:brightness-105",
    accentText: "text-emerald-300",
    accentBorder: "border-emerald-400/35",
    accentBg: "bg-emerald-400/12",
    bannerGlow: "rgba(52, 211, 153, 0.26)",
    barGradient: "from-emerald-400 to-teal-400",
  },
  sky: {
    id: "sky",
    label: "Midnight Sky",
    hex: "#38bdf8",
    hexSecondary: "#6366f1",
    primaryButton: "bg-gradient-to-r from-sky-300 to-blue-400 text-slate-950 hover:brightness-105",
    accentText: "text-sky-300",
    accentBorder: "border-sky-400/35",
    accentBg: "bg-sky-400/12",
    bannerGlow: "rgba(56, 189, 248, 0.26)",
    barGradient: "from-sky-400 to-indigo-400",
  },
  violet: {
    id: "violet",
    label: "Neon Violet",
    hex: "#a78bfa",
    hexSecondary: "#c084fc",
    primaryButton: "bg-gradient-to-r from-violet-300 to-fuchsia-400 text-slate-950 hover:brightness-105",
    accentText: "text-violet-300",
    accentBorder: "border-violet-400/35",
    accentBg: "bg-violet-400/12",
    bannerGlow: "rgba(167, 139, 250, 0.28)",
    barGradient: "from-violet-400 to-fuchsia-400",
  },
};

export function resolveProfileTheme(theme?: string | null): ProfileThemeConfig {
  if (theme && theme in PROFILE_THEMES) {
    return PROFILE_THEMES[theme as ProfileAccentTheme];
  }
  return PROFILE_THEMES.amber;
}

export const BANNER_PRESETS = [
  { id: "auto", label: "Auto (#1 Favorite Backdrop)", gradient: "from-[#1a1524] via-[#13192c] to-[#1a130b]" },
  { id: "preset:midnight", label: "Midnight Velvet", gradient: "from-[#0f172a] via-[#1e1b4b] to-[#172554]" },
  { id: "preset:crimson", label: "Velvet Theater", gradient: "from-[#2a0a18] via-[#1c0f1d] to-[#0f172a]" },
  { id: "preset:emerald", label: "Emerald Noir", gradient: "from-[#06221c] via-[#0d1f26] to-[#0c1220]" },
  { id: "preset:cobalt", label: "IMAX Horizon", gradient: "from-[#0c1933] via-[#112240] to-[#1f1333]" },
  { id: "preset:noir", label: "Classic 35mm Noir", gradient: "from-[#18181b] via-[#27272a] to-[#09090b]" },
] as const;

export function getBannerGradientClass(bannerAssetKey?: string | null): string {
  const found = BANNER_PRESETS.find((b) => b.id === bannerAssetKey);
  return found?.gradient ?? BANNER_PRESETS[0].gradient;
}

export const AVATAR_PRESETS = [
  { id: "preset:imax", label: "IMAX Purist", bg: "from-amber-400 via-orange-500 to-rose-500", icon: Film },
  { id: "preset:clapper", label: "Director Cut", bg: "from-sky-400 via-indigo-500 to-violet-600", icon: Clapperboard },
  { id: "preset:scifi", label: "Cosmic", bg: "from-violet-400 via-fuchsia-500 to-indigo-600", icon: Sparkles },
  { id: "preset:noir", label: "Midnight Noir", bg: "from-slate-600 via-zinc-700 to-slate-900", icon: Moon },
  { id: "preset:oscar", label: "Cinephile Crown", bg: "from-yellow-300 via-amber-400 to-amber-600", icon: Crown },
  { id: "preset:popcorn", label: "Matinee Fan", bg: "from-rose-400 via-red-500 to-amber-500", icon: Popcorn },
  { id: "preset:series", label: "Series Binger", bg: "from-emerald-400 via-teal-500 to-cyan-600", icon: Tv },
  { id: "preset:hype", label: "Cult Classic", bg: "from-orange-400 via-rose-500 to-purple-600", icon: Flame },
] as const;

export function getInitials(displayName: string, username: string): string {
  const src = displayName.trim() || username.trim() || "CB";
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export function AvatarDisplay({
  avatarAssetKey,
  displayName,
  username,
  size = "md",
  className = "",
}: {
  avatarAssetKey?: string | null;
  displayName: string;
  username: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizeClass =
    size === "xs"
      ? "h-6 w-6 rounded-lg text-[10px]"
      : size === "sm"
        ? "h-9 w-9 rounded-xl text-xs"
        : size === "md"
          ? "h-12 w-12 rounded-2xl text-sm"
          : size === "lg"
            ? "h-20 w-20 rounded-3xl text-xl"
            : "h-24 w-24 sm:h-28 sm:w-28 rounded-3xl text-2xl sm:text-3xl";

  const iconSize =
    size === "xs"
      ? "h-3.5 w-3.5"
      : size === "sm"
        ? "h-4 w-4"
        : size === "md"
          ? "h-5 w-5"
          : size === "lg"
            ? "h-8 w-8"
            : "h-11 w-11";

  const isImage =
    Boolean(avatarAssetKey) &&
    (avatarAssetKey!.startsWith("data:image/") ||
      avatarAssetKey!.startsWith("https://") ||
      avatarAssetKey!.startsWith("http://"));

  if (isImage) {
    return (
      <div className={`relative overflow-hidden bg-[#131826] ${sizeClass} ${className}`}>
        <img
          src={avatarAssetKey!}
          alt={displayName || username}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const preset = AVATAR_PRESETS.find((p) => p.id === avatarAssetKey);
  if (preset) {
    const Icon = preset.icon;
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br ${preset.bg} text-white shadow-lg ${sizeClass} ${className}`}
      >
        <Icon className={iconSize} />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 font-black text-slate-950 shadow-lg ${sizeClass} ${className}`}
    >
      {getInitials(displayName, username)}
    </div>
  );
}
