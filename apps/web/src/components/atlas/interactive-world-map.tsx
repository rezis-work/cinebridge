"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Flame,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Tag,
} from "lucide-react";
import { optimizePosterUrl } from "@/lib/api-client";
import worldMapData from "@/lib/world-map-paths.json";

export interface MapCountryShape {
  code: string;
  name: string;
  d: string;
  cx: number;
  cy: number;
}

export interface MapPin {
  code: string;
  name: string;
  cx: number;
  cy: number;
}

export interface AtlasCountryStat {
  code: string;
  continent: string | null;
  watchedCount: number;
  catalogCount: number;
  avgRating: number | null;
  sampleTitles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    userRating: number | null;
  }>;
}

export type MapLens = "watched" | "rating" | "catalog";

export const MAP_COUNTRIES = worldMapData.countries as MapCountryShape[];
export const MAP_PINS = worldMapData.pins as MapPin[];
export const MAP_WIDTH = worldMapData.width;
export const MAP_HEIGHT = worldMapData.height;

export const COUNTRY_NAMES: Record<string, string> = Object.fromEntries([
  ...MAP_COUNTRIES.map((c) => [c.code, c.name]),
  ...MAP_PINS.map((p) => [p.code, p.name]),
]);

export const COUNTRY_CENTROIDS: Record<string, { cx: number; cy: number }> = Object.fromEntries([
  ...MAP_COUNTRIES.map((c) => [c.code, { cx: c.cx, cy: c.cy }]),
  ...MAP_PINS.map((p) => [p.code, { cx: p.cx, cy: p.cy }]),
]);

export function codeToFlag(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "🌍";
  const a = 0x1f1e6 + upper.charCodeAt(0) - 65;
  const b = 0x1f1e6 + upper.charCodeAt(1) - 65;
  return String.fromCodePoint(a, b);
}

export function getCountryName(code: string): string {
  return COUNTRY_NAMES[code.toUpperCase()] ?? code.toUpperCase();
}

export const CONTINENT_CAMERA_PRESETS: Record<
  string,
  { label: string; zoom: number; cx: number; cy: number }
> = {
  ALL: { label: "World", zoom: 1, cx: 500, cy: 260 },
  EUROPE: { label: "Europe", zoom: 2.9, cx: 535, cy: 140 },
  ASIA: { label: "Asia", zoom: 2.2, cx: 745, cy: 205 },
  NORTH_AMERICA: { label: "N. America", zoom: 2.1, cx: 215, cy: 160 },
  SOUTH_AMERICA: { label: "S. America", zoom: 2.4, cx: 315, cy: 365 },
  AFRICA: { label: "Africa", zoom: 2.2, cx: 535, cy: 300 },
  OCEANIA: { label: "Oceania", zoom: 2.8, cx: 850, cy: 385 },
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

export function getLensCountryFill(
  lens: MapLens,
  watchedCount: number,
  avgRating: number | null,
  catalogCount: number,
  isCatalogMode: boolean,
  selected: boolean,
  hovered: boolean,
): string {
  if (selected) return "#fef08a";

  const effectiveLens: MapLens = isCatalogMode && lens !== "catalog" ? "catalog" : lens;

  if (effectiveLens === "rating") {
    if (watchedCount > 0 && avgRating !== null) {
      if (avgRating >= 4.5) return hovered ? "#34d399" : "#10b981";
      if (avgRating >= 4.0) return hovered ? "#fcd34d" : "#f59e0b";
      if (avgRating >= 3.0) return hovered ? "#38bdf8" : "#0284c7";
      return hovered ? "#fb7185" : "#e11d48";
    }
    if (watchedCount > 0) return hovered ? "#d97706" : "#92400e";
    if (catalogCount > 0) return hovered ? "#334155" : "#1a2335";
    return hovered ? "#1e293b" : "#101521";
  }

  if (effectiveLens === "catalog") {
    if (catalogCount >= 20) return hovered ? "#38bdf8" : "#0ea5e9";
    if (catalogCount >= 8) return hovered ? "#818cf8" : "#6366f1";
    if (catalogCount >= 3) return hovered ? "#a78bfa" : "#7c3aed";
    if (catalogCount >= 1) return hovered ? "#c084fc" : "#4c1d95";
    return hovered ? "#1e293b" : "#101521";
  }

  // Watched Heatmap
  if (watchedCount >= 10) return hovered ? "#fcd34d" : "#fbbf24";
  if (watchedCount >= 3) return hovered ? "#f59e0b" : "#d97706";
  if (watchedCount >= 1) return hovered ? "#ea580c" : "#9a3412";
  if (catalogCount > 0) return hovered ? "#334155" : "#1b2436";
  return hovered ? "#1e293b" : "#101521";
}

function clampPan(tx: number, ty: number, zoom: number): { tx: number; ty: number } {
  if (zoom <= 1.001) return { tx: 0, ty: 0 };
  const minTx = MAP_WIDTH - MAP_WIDTH * zoom;
  const minTy = MAP_HEIGHT - MAP_HEIGHT * zoom;
  return {
    tx: Math.min(0, Math.max(minTx, tx)),
    ty: Math.min(0, Math.max(minTy, ty)),
  };
}

function centerCameraOn(cx: number, cy: number, zoom: number) {
  const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const rawTx = MAP_WIDTH / 2 - cx * clampedZoom;
  const rawTy = MAP_HEIGHT / 2 - cy * clampedZoom;
  const clamped = clampPan(rawTx, rawTy, clampedZoom);
  return { zoom: clampedZoom, tx: clamped.tx, ty: clamped.ty };
}

interface InteractiveWorldMapProps {
  loading: boolean;
  isCatalogMode: boolean;
  watchedByCode: Map<string, AtlasCountryStat>;
  catalogCounts: Record<string, number>;
  selectedCode: string | null;
  topCountryCode: string | null;
  activeContinent: string;
  onSelectContinent: (continent: string) => void;
  onSelectCountry: (code: string) => void;
  lens: MapLens;
  onLensChange: (lens: MapLens) => void;
}

export function InteractiveWorldMap({
  loading,
  isCatalogMode,
  watchedByCode,
  catalogCounts,
  selectedCode,
  topCountryCode,
  activeContinent,
  onSelectContinent,
  onSelectCountry,
  lens,
  onLensChange,
}: InteractiveWorldMapProps) {
  const [camera, setCamera] = useState({ zoom: 1, tx: 0, ty: 0 });
  const [isAnimating, setIsAnimating] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [showFlightArc, setShowFlightArc] = useState(true);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [countrySearch, setCountrySearch] = useState("");
  const [flightOriginCode, setFlightOriginCode] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startTx: number;
    startTy: number;
    moved: boolean;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    startTx: 0,
    startTy: 0,
    moved: false,
  });
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const prevSelectedRef = useRef<string | null>(null);

  // Smoothly fly camera when a new country is selected
  useEffect(() => {
    if (!selectedCode) return;
    if (prevSelectedRef.current && prevSelectedRef.current !== selectedCode) {
      setFlightOriginCode(prevSelectedRef.current);
    } else if (!prevSelectedRef.current && topCountryCode && topCountryCode !== selectedCode) {
      setFlightOriginCode(topCountryCode);
    }
    prevSelectedRef.current = selectedCode;

    const pt = COUNTRY_CENTROIDS[selectedCode];
    if (pt) {
      setIsAnimating(true);
      setCamera((prev) => centerCameraOn(pt.cx, pt.cy, Math.max(prev.zoom, 2.7)));
    }
  }, [selectedCode, topCountryCode]);

  // Smoothly fly camera when continent filter changes (from pills OR progress cards below map)
  const prevContinentRef = useRef<string>(activeContinent);
  useEffect(() => {
    if (prevContinentRef.current === activeContinent) return;
    prevContinentRef.current = activeContinent;
    const preset = CONTINENT_CAMERA_PRESETS[activeContinent] ?? CONTINENT_CAMERA_PRESETS.ALL!;
    setIsAnimating(true);
    setCamera(centerCameraOn(preset.cx, preset.cy, preset.zoom));
  }, [activeContinent]);

  const flyToContinent = useCallback(
    (contKey: string) => {
      onSelectContinent(contKey);
      const preset = CONTINENT_CAMERA_PRESETS[contKey] ?? CONTINENT_CAMERA_PRESETS.ALL!;
      setIsAnimating(true);
      setCamera(centerCameraOn(preset.cx, preset.cy, preset.zoom));
    },
    [onSelectContinent],
  );

  // Close fullscreen on Escape
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  // Zoom centered around the viewport center (for + / - buttons)
  const zoomByFactor = useCallback((factor: number) => {
    setIsAnimating(true);
    setCamera((prev) => {
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * factor));
      if (nextZoom <= 1.02) return { zoom: 1, tx: 0, ty: 0 };
      const centerX = (MAP_WIDTH / 2 - prev.tx) / prev.zoom;
      const centerY = (MAP_HEIGHT / 2 - prev.ty) / prev.zoom;
      return centerCameraOn(centerX, centerY, nextZoom);
    });
  }, []);

  const resetView = useCallback(() => {
    setIsAnimating(true);
    setCamera({ zoom: 1, tx: 0, ty: 0 });
    onSelectContinent("ALL");
  }, [onSelectContinent]);

  // Non-passive wheel listener for buttery cursor-centered zoom without page scroll fight
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (!svgRef.current) return;
      e.preventDefault();
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const svgX = ((e.clientX - rect.left) / rect.width) * MAP_WIDTH;
      const svgY = ((e.clientY - rect.top) / rect.height) * MAP_HEIGHT;
      const factor = e.deltaY < 0 ? 1.18 : 0.85;

      setIsAnimating(false);
      setCamera((prev) => {
        const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * factor));
        if (nextZoom <= 1.02) return { zoom: 1, tx: 0, ty: 0 };
        const worldX = (svgX - prev.tx) / prev.zoom;
        const worldY = (svgY - prev.ty) / prev.zoom;
        const rawTx = svgX - worldX * nextZoom;
        const rawTy = svgY - worldY * nextZoom;
        const clamped = clampPan(rawTx, rawTy, nextZoom);
        return { zoom: nextZoom, tx: clamped.tx, ty: clamped.ty };
      });
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  // Pointer drag-to-pan handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startTx: camera.tx,
      startTy: camera.ty,
      moved: false,
    };
    setIsDragging(true);
    setIsAnimating(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      setCursorPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    if (!dragRef.current.active || !svgRef.current) return;
    const dxPx = e.clientX - dragRef.current.startClientX;
    const dyPx = e.clientY - dragRef.current.startClientY;
    if (Math.hypot(dxPx, dyPx) > 5) {
      dragRef.current.moved = true;
    }
    if (camera.zoom <= 1.01) return;

    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = MAP_WIDTH / Math.max(1, rect.width);
    const scaleY = MAP_HEIGHT / Math.max(1, rect.height);
    const next = clampPan(
      dragRef.current.startTx + dxPx * scaleX,
      dragRef.current.startTy + dyPx * scaleY,
      camera.zoom,
    );
    setCamera((prev) => ({ ...prev, tx: next.tx, ty: next.ty }));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    setIsDragging(false);
  };

  // Mobile 2-finger pinch-to-zoom
  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2) {
      pinchRef.current = null;
      return;
    }
    const t0 = e.touches[0]!;
    const t1 = e.touches[1]!;
    const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    if (!pinchRef.current) {
      pinchRef.current = { dist, startZoom: camera.zoom };
      return;
    }
    const ratio = dist / Math.max(10, pinchRef.current.dist);
    setIsAnimating(false);
    setCamera((prev) => {
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinchRef.current!.startZoom * ratio));
      const centerX = (MAP_WIDTH / 2 - prev.tx) / prev.zoom;
      const centerY = (MAP_HEIGHT / 2 - prev.ty) / prev.zoom;
      return centerCameraOn(centerX, centerY, nextZoom);
    });
  };

  const handleCountryClick = (code: string) => {
    if (dragRef.current.moved) return;
    onSelectCountry(code);
  };

  const quickSearchMatches = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return [];
    const all = [
      ...MAP_COUNTRIES.map((c) => ({ code: c.code, name: c.name })),
      ...MAP_PINS.map((p) => ({ code: p.code, name: p.name })),
    ];
    return all
      .filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q)
      .slice(0, 6);
  }, [countrySearch]);

  const hoveredInfo = useMemo(() => {
    if (!hoveredCode) return null;
    const stat = watchedByCode.get(hoveredCode);
    return {
      code: hoveredCode,
      name: getCountryName(hoveredCode),
      flag: codeToFlag(hoveredCode),
      watched: stat?.watchedCount ?? 0,
      avgRating: stat?.avgRating ?? null,
      catalog: catalogCounts[hoveredCode] ?? 0,
      topFilm: stat?.sampleTitles[0] ?? null,
    };
  }, [hoveredCode, watchedByCode, catalogCounts]);

  // Curved quadratic flight arc between previous/home country and selected country
  const flightArcPath = useMemo(() => {
    if (!showFlightArc || !selectedCode || !flightOriginCode || selectedCode === flightOriginCode) {
      return null;
    }
    const from = COUNTRY_CENTROIDS[flightOriginCode];
    const to = COUNTRY_CENTROIDS[selectedCode];
    if (!from || !to) return null;
    const midX = (from.cx + to.cx) / 2;
    const dist = Math.hypot(to.cx - from.cx, to.cy - from.cy);
    const arcLift = Math.min(110, Math.max(24, dist * 0.28));
    const midY = Math.min(from.cy, to.cy) - arcLift;
    return {
      d: `M ${from.cx} ${from.cy} Q ${midX} ${midY} ${to.cx} ${to.cy}`,
      from,
      to,
    };
  }, [showFlightArc, selectedCode, flightOriginCode]);

  const selectedPoint = selectedCode ? COUNTRY_CENTROIDS[selectedCode] : null;
  const effectiveLens: MapLens = isCatalogMode && lens !== "catalog" ? "catalog" : lens;
  const labelsVisible = showLabels || camera.zoom >= 2.25;

  return (
    <div
      className={
        fullscreen
          ? "fixed inset-0 z-50 flex flex-col bg-[#060912] p-3 sm:p-5"
          : "overflow-hidden rounded-3xl border border-white/10 bg-[#090d17] p-4 sm:p-5"
      }
    >
      {/* Top Map Toolbar: Search + Lens Switcher */}
      <div className="mb-3 flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Country Search */}
          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={countrySearch}
              onChange={(e) => setCountrySearch(e.target.value)}
              placeholder="Fly to country (e.g. Georgia)…"
              className="w-full rounded-xl border border-white/10 bg-[#0d1220] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            {quickSearchMatches.length > 0 && (
              <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-white/15 bg-[#0e1424] p-1 shadow-2xl">
                {quickSearchMatches.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      setCountrySearch("");
                      onSelectCountry(c.code);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-amber-400/20 hover:text-amber-100"
                  >
                    <span>
                      {codeToFlag(c.code)} {c.name}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{c.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3 Map Lenses */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0d1220] p-0.5">
            {(
              [
                { id: "watched", label: "Watched", icon: Flame, disabled: isCatalogMode },
                { id: "rating", label: "Ratings", icon: Star, disabled: isCatalogMode },
                { id: "catalog", label: "Catalog", icon: Film, disabled: false },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = effectiveLens === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => onLensChange(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-35 ${
                    active
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Continent Quick-Fly Pills */}
        <div className="flex flex-wrap items-center gap-1">
          {Object.entries(CONTINENT_CAMERA_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              type="button"
              onClick={() => flyToContinent(key)}
              className={`rounded-lg px-2 py-1 text-[10px] font-extrabold transition ${
                activeContinent === key
                  ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/45"
                  : "bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive SVG Viewport */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          handlePointerUp();
          setHoveredCode(null);
          setCursorPos(null);
        }}
        onTouchMove={handleTouchMove}
        onTouchEnd={() => {
          pinchRef.current = null;
        }}
        onDoubleClick={() => zoomByFactor(1.6)}
        className={`relative select-none overflow-hidden rounded-2xl border border-white/[0.08] bg-[#060a14] ${
          fullscreen ? "flex-1" : "aspect-[1000/520] w-full"
        } ${camera.zoom > 1.01 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default"}`}
        style={{ touchAction: "none" }}
      >
        {loading ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
            Rendering Natural Earth Cinema Atlas…
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            className="h-full w-full"
            role="img"
            aria-label="Interactive Zoomable World Cinema Map"
          >
            <defs>
              <radialGradient id="atlasOceanGlow" cx="50%" cy="42%" r="65%">
                <stop offset="0%" stopColor="#121c33" />
                <stop offset="60%" stopColor="#090e1c" />
                <stop offset="100%" stopColor="#050811" />
              </radialGradient>
              <filter id="atlasGoldGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="2.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Ambient Deep-Ocean Background */}
            <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#atlasOceanGlow)" />

            {/* Camera Transform Group */}
            <g
              style={{
                transform: `translate(${camera.tx}px, ${camera.ty}px) scale(${camera.zoom})`,
                transformOrigin: "0 0",
                transition: isAnimating
                  ? "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)"
                  : "none",
              }}
            >
              {/* Crisp Graticule Lines */}
              {[130, 260, 390].map((y) => (
                <line
                  key={`lat-${y}`}
                  x1="0"
                  y1={y}
                  x2={MAP_WIDTH}
                  y2={y}
                  stroke="rgba(148,163,184,0.06)"
                  strokeWidth={0.7 / camera.zoom}
                  strokeDasharray="4 6"
                />
              ))}
              {[200, 400, 600, 800].map((x) => (
                <line
                  key={`lon-${x}`}
                  x1={x}
                  y1="0"
                  x2={x}
                  y2={MAP_HEIGHT}
                  stroke="rgba(148,163,184,0.05)"
                  strokeWidth={0.7 / camera.zoom}
                  strokeDasharray="4 6"
                />
              ))}

              {/* 174 Country Polygons */}
              {MAP_COUNTRIES.map((c) => {
                const stat = watchedByCode.get(c.code);
                const watched = stat?.watchedCount ?? 0;
                const avgRating = stat?.avgRating ?? null;
                const catalog = catalogCounts[c.code] ?? 0;
                const isSelected = selectedCode === c.code;
                const isHovered = hoveredCode === c.code;
                const fill = getLensCountryFill(
                  effectiveLens,
                  watched,
                  avgRating,
                  catalog,
                  isCatalogMode,
                  isSelected,
                  isHovered,
                );
                return (
                  <path
                    key={c.code}
                    d={c.d}
                    fill={fill}
                    stroke={
                      isSelected
                        ? "#ffffff"
                        : isHovered
                          ? "#fde68a"
                          : "rgba(255,255,255,0.16)"
                    }
                    strokeWidth={(isSelected ? 1.8 : isHovered ? 1.2 : 0.5) / camera.zoom}
                    filter={isSelected ? "url(#atlasGoldGlow)" : undefined}
                    className="cursor-pointer transition-colors duration-150"
                    onMouseEnter={() => setHoveredCode(c.code)}
                    onMouseLeave={() => setHoveredCode(null)}
                    onClick={() => handleCountryClick(c.code)}
                  />
                );
              })}

              {/* City-State Cinema Hotspots (Hong Kong, Singapore, Malta) */}
              {MAP_PINS.map((pin) => {
                const stat = watchedByCode.get(pin.code);
                const watched = stat?.watchedCount ?? 0;
                const catalog = catalogCounts[pin.code] ?? 0;
                const isSelected = selectedCode === pin.code;
                const isHovered = hoveredCode === pin.code;
                return (
                  <circle
                    key={pin.code}
                    cx={pin.cx}
                    cy={pin.cy}
                    r={(isSelected || isHovered ? 6 : 4) / Math.sqrt(camera.zoom)}
                    fill={getLensCountryFill(
                      effectiveLens,
                      watched,
                      stat?.avgRating ?? null,
                      catalog,
                      isCatalogMode,
                      isSelected,
                      isHovered,
                    )}
                    stroke="#fef08a"
                    strokeWidth={1.1 / camera.zoom}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredCode(pin.code)}
                    onMouseLeave={() => setHoveredCode(null)}
                    onClick={() => handleCountryClick(pin.code)}
                  />
                );
              })}

              {/* Animated Passport Flight Arc */}
              {flightArcPath && (
                <g className="pointer-events-none">
                  <path
                    d={flightArcPath.d}
                    fill="none"
                    stroke="#fbbf24"
                    strokeOpacity={0.75}
                    strokeWidth={2 / camera.zoom}
                    strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`}
                  />
                  <circle
                    cx={flightArcPath.from.cx}
                    cy={flightArcPath.from.cy}
                    r={3.5 / Math.sqrt(camera.zoom)}
                    fill="#fbbf24"
                  />
                </g>
              )}

              {/* Pulsing Beacon Ring on Selected Country */}
              {selectedPoint && (
                <g className="pointer-events-none">
                  <circle
                    cx={selectedPoint.cx}
                    cy={selectedPoint.cy}
                    r={10 / Math.sqrt(camera.zoom)}
                    fill="none"
                    stroke="#fef08a"
                    strokeWidth={1.5 / camera.zoom}
                    strokeOpacity={0.7}
                  >
                    <animate
                      attributeName="r"
                      from={4 / Math.sqrt(camera.zoom)}
                      to={16 / Math.sqrt(camera.zoom)}
                      dur="1.8s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="stroke-opacity"
                      from="0.9"
                      to="0"
                      dur="1.8s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle
                    cx={selectedPoint.cx}
                    cy={selectedPoint.cy}
                    r={3.5 / Math.sqrt(camera.zoom)}
                    fill="#ffffff"
                    stroke="#f59e0b"
                    strokeWidth={1.4 / camera.zoom}
                  />
                </g>
              )}

              {/* Zoom-Adaptive Country Labels */}
              {labelsVisible &&
                MAP_COUNTRIES.filter((c) => {
                  const watched = watchedByCode.get(c.code)?.watchedCount ?? 0;
                  const catalog = catalogCounts[c.code] ?? 0;
                  return watched > 0 || catalog >= 3 || selectedCode === c.code;
                }).map((c) => (
                  <text
                    key={`lbl-${c.code}`}
                    x={c.cx}
                    y={c.cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={9 / Math.pow(camera.zoom, 0.72)}
                    fontWeight={700}
                    fill={selectedCode === c.code ? "#ffffff" : "rgba(248,250,252,0.88)"}
                    stroke="rgba(6,10,20,0.85)"
                    strokeWidth={2 / camera.zoom}
                    paintOrder="stroke"
                    className="pointer-events-none select-none"
                  >
                    {c.name}
                  </text>
                ))}
            </g>
          </svg>
        )}

        {/* Floating Zoom & Map Controls HUD (Top Right) */}
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5 rounded-2xl border border-white/15 bg-[#090d18]/90 p-1.5 shadow-xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => zoomByFactor(1.45)}
            disabled={camera.zoom >= MAX_ZOOM - 0.05}
            aria-label="Zoom in"
            title="Zoom in (+)"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-200 transition hover:bg-amber-400 hover:text-slate-950 disabled:opacity-35"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="text-center font-mono text-[10px] font-extrabold text-amber-300">
            {camera.zoom.toFixed(1)}×
          </div>
          <button
            type="button"
            onClick={() => zoomByFactor(0.68)}
            disabled={camera.zoom <= MIN_ZOOM + 0.05}
            aria-label="Zoom out"
            title="Zoom out (-)"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-200 transition hover:bg-amber-400 hover:text-slate-950 disabled:opacity-35"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="my-0.5 h-px bg-white/10" />
          <button
            type="button"
            onClick={resetView}
            aria-label="Reset zoom"
            title="Reset to full world"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            aria-label="Toggle country labels"
            title="Toggle country labels"
            className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
              labelsVisible
                ? "bg-amber-400/20 text-amber-300"
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowFlightArc((v) => !v)}
            aria-label="Toggle flight path arc"
            title="Toggle passport flight path"
            className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
              showFlightArc
                ? "bg-amber-400/20 text-amber-300"
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            aria-label={fullscreen ? "Exit fullscreen map" : "Fullscreen map"}
            title={fullscreen ? "Exit fullscreen (Esc)" : "Fullscreen Cinema Map"}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Cursor-Following Floating Glass Tooltip Card */}
        {hoveredInfo && cursorPos && !isDragging && (
          <div
            className="pointer-events-none absolute z-30 hidden w-56 rounded-2xl border border-amber-400/35 bg-[#0b101e]/95 p-3 shadow-2xl backdrop-blur-md sm:block"
            style={{
              left: Math.min(
                Math.max(12, cursorPos.x + 16),
                (stageRef.current?.clientWidth ?? 600) - 240,
              ),
              top: Math.max(12, cursorPos.y - 18),
            }}
          >
            <div className="flex items-center gap-2.5">
              {hoveredInfo.topFilm?.posterUrl && (
                <img
                  src={optimizePosterUrl(hoveredInfo.topFilm.posterUrl, "w185") ?? ""}
                  alt={hoveredInfo.topFilm.canonicalTitle}
                  className="h-11 w-7 shrink-0 rounded-md object-cover ring-1 ring-white/15"
                />
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-white">
                  {hoveredInfo.flag} {hoveredInfo.name}
                </p>
                <p className="mt-0.5 text-[11px] font-bold text-amber-300">
                  {!isCatalogMode
                    ? hoveredInfo.watched > 0
                      ? `${hoveredInfo.watched} watched${hoveredInfo.avgRating ? ` · ★${hoveredInfo.avgRating}` : ""}`
                      : "Unexplored nation"
                    : `${hoveredInfo.catalog} catalog films`}
                </p>
                <p className="text-[10px] text-slate-400">
                  {hoveredInfo.catalog > 0
                    ? `${hoveredInfo.catalog} films in catalog · Click to inspect`
                    : "Click to view dossier"}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Legend + Interactive Hints Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        {effectiveLens === "rating" ? (
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#10b981]" />
              4.5★+ Loved
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#f59e0b]" />
              4.0–4.4★ Great
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#0284c7]" />
              3.0–3.9★ Solid
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#e11d48]" />
              &lt;3.0★ Mixed
            </span>
          </div>
        ) : effectiveLens === "catalog" ? (
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#4c1d95]" />
              1–2 films
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#7c3aed]" />
              3–7 films
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#6366f1]" />
              8–19 films
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#0ea5e9]" />
              20+ films
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1b2436] ring-1 ring-white/15" />
              Unexplored
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#9a3412]" />
              1–2 films
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#d97706]" />
              3–9 films
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#fbbf24]" />
              10+ films
            </span>
          </div>
        )}

        <span className="text-[10px] text-slate-500">
          Scroll / pinch to zoom · Drag to pan · Double-click to zoom in · Click country for dossier
        </span>
      </div>
    </div>
  );
}
