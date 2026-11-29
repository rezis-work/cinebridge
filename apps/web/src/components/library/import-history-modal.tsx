"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  FileArchive,
  FileUp,
  Film,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { apiRequest, optimizePosterUrl } from "@/lib/api-client";
import { STATUS_META, WATCH_STATUS_ORDER, type WatchStatus } from "./types";

interface ParsedImportRow {
  id: string;
  title: string;
  releaseYear?: number;
  imdbId?: string;
  rating?: number;
  status?: WatchStatus;
  watchedAt?: string;
  notes?: string;
}

interface SuggestedFavorite {
  id: string;
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
  score: number;
}

interface SmartImportApiResult {
  source: "LETTERBOXD" | "IMDB" | "TRAKT" | "CUSTOM";
  totalSubmitted: number;
  imported: number;
  ratingsSaved: number;
  matchedLocal: number;
  importedFromTmdb: number;
  skipped: number;
  unmatchedTitles: string[];
  suggestedAllTimeFour: SuggestedFavorite[];
}

interface ImportHistoryModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

function snapHalfStar(raw: number, scale10 = false): number | undefined {
  if (!Number.isFinite(raw) || raw <= 0) return undefined;
  const normalized = scale10 || raw > 5 ? raw / 2 : raw;
  const snapped = Math.round(normalized * 2) / 2;
  if (snapped < 0.5 || snapped > 5) return undefined;
  return snapped;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Zero-dependency browser ZIP extractor supporting STORED (0) & DEFLATE (8) entries
 * via native DecompressionStream("deflate-raw"). Reads Letterboxd export ZIPs cleanly.
 */
async function extractCsvsFromZip(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return files;

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let idx = 0; idx < cdEntries; idx++) {
    if (cdOffset + 46 > bytes.length) break;
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;

    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const fileName = decoder
      .decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen))
      .toLowerCase();

    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!fileName.endsWith(".csv") && !fileName.endsWith(".json")) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compSize);

    try {
      if (method === 0) {
        files.set(fileName.split("/").pop() ?? fileName, decoder.decode(compressed));
      } else if (method === 8 && typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("deflate-raw");
        const stream = new Blob([compressed]).stream().pipeThrough(ds);
        const text = await new Response(stream).text();
        files.set(fileName.split("/").pop() ?? fileName, text);
      }
    } catch {
      // Skip unreadable entry
    }
  }

  return files;
}

function parseCsvText(
  raw: string,
  forcedStatus?: WatchStatus,
  idPrefix = "csv",
): { rows: ParsedImportRow[]; detectedSource: "LETTERBOXD" | "IMDB" | "TRAKT" | "CUSTOM" } {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { rows: [], detectedSource: "CUSTOM" };

  const headers = splitCsvLine(lines[0]!).map((c) => c.toLowerCase().replace(/^"|"$/g, ""));
  const isImdb =
    headers.includes("const") ||
    headers.includes("your rating") ||
    headers.includes("imdb rating");
  const isLetterboxd =
    headers.includes("letterboxd uri") ||
    (headers.includes("name") && headers.includes("year"));
  const isTrakt = headers.includes("trakt_id") || headers.includes("watched_at");

  const titleIdx = headers.findIndex((h) =>
    ["name", "title", "original title", "movie", "show"].includes(h),
  );
  if (titleIdx === -1) return { rows: [], detectedSource: "CUSTOM" };

  const yearIdx = headers.findIndex((h) => ["year", "releaseyear", "release_year"].includes(h));
  const ratingIdx = headers.findIndex((h) =>
    ["rating", "your rating", "score", "user_rating"].includes(h),
  );
  const imdbIdx = headers.findIndex((h) => ["const", "imdb_id", "imdbid", "imdb"].includes(h));
  const dateIdx = headers.findIndex((h) =>
    ["watched date", "date rated", "watched_at", "date"].includes(h),
  );

  const rows: ParsedImportRow[] = [];
  for (let i = 1; i < lines.length && rows.length < 250; i++) {
    const cols = splitCsvLine(lines[i]!);
    const title = cols[titleIdx]?.trim();
    if (!title) continue;
    const yearRaw = yearIdx >= 0 ? Number(cols[yearIdx]) : NaN;
    const ratingRaw = ratingIdx >= 0 ? Number(cols[ratingIdx]) : NaN;
    const imdbRaw = imdbIdx >= 0 ? cols[imdbIdx]?.trim() : undefined;
    const dateRaw = dateIdx >= 0 ? cols[dateIdx]?.trim() : undefined;

    rows.push({
      id: `${idPrefix}-${i}`,
      title,
      releaseYear:
        Number.isInteger(yearRaw) && yearRaw >= 1888 && yearRaw <= 2100 ? yearRaw : undefined,
      imdbId: imdbRaw && /^tt\d+$/i.test(imdbRaw) ? imdbRaw : undefined,
      rating: snapHalfStar(ratingRaw, isImdb || isTrakt),
      status: forcedStatus,
      watchedAt: dateRaw && dateRaw.length >= 8 ? dateRaw : undefined,
    });
  }

  return {
    rows,
    detectedSource: isImdb
      ? "IMDB"
      : isTrakt
        ? "TRAKT"
        : isLetterboxd
          ? "LETTERBOXD"
          : "CUSTOM",
  };
}

function parseRawText(raw: string): {
  rows: ParsedImportRow[];
  detectedSource: "LETTERBOXD" | "IMDB" | "TRAKT" | "CUSTOM";
} {
  const trimmed = raw.trim();
  if (!trimmed) return { rows: [], detectedSource: "CUSTOM" };

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === "object" &&
            Array.isArray((parsed as { entries?: unknown[] }).entries)
          ? (parsed as { entries: unknown[] }).entries
          : [];
      const rows: ParsedImportRow[] = [];
      let looksLikeTrakt = false;

      list.forEach((item, idx) => {
        if (!item || typeof item !== "object") return;
        const obj = item as Record<string, unknown>;
        const nestedMedia =
          (obj.movie as Record<string, unknown> | undefined) ??
          (obj.show as Record<string, unknown> | undefined);
        if (nestedMedia) looksLikeTrakt = true;
        const target = nestedMedia ?? obj;

        const title =
          (typeof target.title === "string" && target.title.trim()) ||
          (typeof target.canonicalTitle === "string" && target.canonicalTitle.trim()) ||
          (typeof target.name === "string" && target.name.trim()) ||
          "";
        if (!title) return;

        const ids = target.ids as Record<string, unknown> | undefined;
        const imdbId =
          typeof ids?.imdb === "string"
            ? ids.imdb
            : typeof obj.imdbId === "string"
              ? obj.imdbId
              : undefined;

        const yearNum =
          typeof target.year === "number"
            ? target.year
            : typeof target.releaseYear === "number"
              ? target.releaseYear
              : typeof target.year === "string" && /^\d{4}$/.test(target.year)
                ? Number(target.year)
                : undefined;

        const rawRating =
          typeof obj.rating === "number"
            ? obj.rating
            : typeof obj.rating === "string"
              ? Number(obj.rating)
              : NaN;

        const statusRaw = typeof obj.status === "string" ? obj.status : undefined;
        const status =
          statusRaw && WATCH_STATUS_ORDER.includes(statusRaw as WatchStatus)
            ? (statusRaw as WatchStatus)
            : undefined;

        rows.push({
          id: `json-${idx}`,
          title,
          releaseYear:
            yearNum && yearNum >= 1888 && yearNum <= 2100 ? Math.trunc(yearNum) : undefined,
          imdbId: imdbId && /^tt\d+$/i.test(imdbId) ? imdbId : undefined,
          rating: snapHalfStar(rawRating, looksLikeTrakt),
          status,
          watchedAt:
            typeof obj.watched_at === "string"
              ? obj.watched_at
              : typeof obj.watchedAt === "string"
                ? obj.watchedAt
                : undefined,
          notes: typeof obj.notes === "string" ? obj.notes.slice(0, 500) : undefined,
        });
      });

      return {
        rows: rows.slice(0, 250),
        detectedSource: looksLikeTrakt ? "TRAKT" : "CUSTOM",
      };
    } catch {
      // Fall through to CSV/text parsing
    }
  }

  const csvParsed = parseCsvText(trimmed);
  if (csvParsed.rows.length > 0) return csvParsed;

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: ParsedImportRow[] = [];
  for (let i = 0; i < lines.length && rows.length < 250; i++) {
    const line = lines[i]!;
    if (line.includes(",")) {
      const parts = splitCsvLine(line);
      const title = parts[0]?.trim();
      if (!title) continue;
      let releaseYear: number | undefined;
      let rating: number | undefined;
      for (const extra of parts.slice(1)) {
        const clean = extra.replace(/[★*]/g, "").replace(/\/5$/i, "").trim();
        const num = Number(clean);
        if (!Number.isFinite(num)) continue;
        if (Number.isInteger(num) && num >= 1888 && num <= 2100 && releaseYear === undefined) {
          releaseYear = num;
        } else if (num >= 0.5 && num <= 10 && rating === undefined) {
          rating = snapHalfStar(num);
        }
      }
      rows.push({ id: `line-${i}`, title, releaseYear, rating });
      continue;
    }

    const parenMatch = line.match(
      /^(.+?)\s*\((\d{4})\)(?:\s*[-–—|:]\s*(\d(?:\.\d)?)\s*(?:★|\*|\/5)?)?$/i,
    );
    if (parenMatch) {
      const title = parenMatch[1]!.trim();
      const year = Number(parenMatch[2]);
      const rating = parenMatch[3] ? snapHalfStar(Number(parenMatch[3])) : undefined;
      if (title) {
        rows.push({
          id: `line-${i}`,
          title,
          releaseYear: year >= 1888 && year <= 2100 ? year : undefined,
          rating,
        });
        continue;
      }
    }

    rows.push({ id: `line-${i}`, title: line });
  }
  return { rows, detectedSource: "CUSTOM" };
}

const SAMPLE_LETTERBOXD = `Date,Name,Year,Letterboxd URI,Rating
2026-01-14,Interstellar,2014,https://boxd.it/4VZ8,5
2026-02-02,Dune: Part Two,2024,https://boxd.it/x9b0,5
2026-02-19,Parasite,2019,https://boxd.it/hG62,4.5
2026-03-08,Arrival,2016,https://boxd.it/aMUk,4.5
2026-03-21,Blade Runner 2049,2017,https://boxd.it/b516,5`;

export function ImportHistoryModal({ open, onClose, onImported }: ImportHistoryModalProps) {
  const [rawInput, setRawInput] = useState("");
  const [zipRows, setZipRows] = useState<ParsedImportRow[] | null>(null);
  const [zipSummary, setZipSummary] = useState<string | null>(null);
  const [sourceHint, setSourceHint] = useState<"LETTERBOXD" | "IMDB" | "TRAKT" | "CUSTOM">(
    "LETTERBOXD",
  );
  const [defaultStatus, setDefaultStatus] = useState<WatchStatus>("WATCHED");
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pinningFour, setPinningFour] = useState(false);
  const [pinnedSuccess, setPinnedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<SmartImportApiResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const parsedData = useMemo(() => {
    if (zipRows) {
      return {
        rows: zipRows.filter((r) => !excludedIds.has(r.id)),
        detectedSource: sourceHint,
      };
    }
    const parsed = parseRawText(rawInput);
    return {
      rows: parsed.rows.filter((r) => !excludedIds.has(r.id)),
      detectedSource: parsed.detectedSource,
    };
  }, [rawInput, zipRows, excludedIds, sourceHint]);

  if (!open) return null;

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setResult(null);
    setPinnedSuccess(false);
    setExcludedIds(new Set());

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".zip")) {
      try {
        const buf = await file.arrayBuffer();
        const csvMap = await extractCsvsFromZip(buf);
        const merged = new Map<string, ParsedImportRow>();
        const foundNames: string[] = [];

        const mergeRows = (rows: ParsedImportRow[]) => {
          for (const row of rows) {
            const key = `${row.title.toLowerCase()}::${row.releaseYear ?? ""}`;
            const cur = merged.get(key);
            if (!cur) {
              merged.set(key, row);
            } else {
              merged.set(key, {
                ...cur,
                status:
                  cur.status === "WATCHED" || row.status === "WATCHED"
                    ? "WATCHED"
                    : row.status ?? cur.status,
                rating: row.rating ?? cur.rating,
                watchedAt: row.watchedAt ?? cur.watchedAt,
                imdbId: row.imdbId ?? cur.imdbId,
              });
            }
          }
        };

        const watchedCsv = csvMap.get("watched.csv");
        if (watchedCsv) {
          foundNames.push("watched.csv");
          mergeRows(parseCsvText(watchedCsv, "WATCHED", "zip-watched").rows);
        }
        const diaryCsv = csvMap.get("diary.csv");
        if (diaryCsv) {
          foundNames.push("diary.csv");
          mergeRows(parseCsvText(diaryCsv, "WATCHED", "zip-diary").rows);
        }
        const ratingsCsv = csvMap.get("ratings.csv");
        if (ratingsCsv) {
          foundNames.push("ratings.csv");
          mergeRows(parseCsvText(ratingsCsv, "WATCHED", "zip-ratings").rows);
        }
        const watchlistCsv = csvMap.get("watchlist.csv");
        if (watchlistCsv) {
          foundNames.push("watchlist.csv");
          mergeRows(parseCsvText(watchlistCsv, "WATCH_LATER", "zip-watchlist").rows);
        }

        if (merged.size === 0) {
          for (const [name, content] of csvMap.entries()) {
            const parsed = parseCsvText(content, undefined, `zip-${name}`);
            if (parsed.rows.length > 0) {
              foundNames.push(name);
              mergeRows(parsed.rows);
            }
          }
        }

        const list = Array.from(merged.values()).slice(0, 250);
        if (list.length === 0) {
          setErrorMsg(
            "No supported CSV files (watched.csv, ratings.csv, watchlist.csv) were found inside this ZIP.",
          );
          return;
        }
        setZipRows(list);
        setRawInput("");
        setSourceHint("LETTERBOXD");
        setZipSummary(
          `Extracted ${list.length} titles from ${file.name} (${foundNames.join(", ")})`,
        );
      } catch {
        setErrorMsg("Could not read ZIP file. Try uploading ratings.csv or watched.csv directly.");
      }
      return;
    }

    const text = await file.text();
    setZipRows(null);
    setZipSummary(null);
    setRawInput(text);
    if (lowerName.includes("watchlist")) {
      setDefaultStatus("WATCH_LATER");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleSubmit = async () => {
    if (parsedData.rows.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    setResult(null);
    setPinnedSuccess(false);
    try {
      const payload = {
        source: parsedData.detectedSource,
        entries: parsedData.rows.map((row) => ({
          title: row.title,
          ...(row.releaseYear ? { releaseYear: row.releaseYear } : {}),
          ...(row.imdbId ? { imdbId: row.imdbId } : {}),
          status: row.status ?? defaultStatus,
          ...(row.rating !== undefined ? { rating: row.rating } : {}),
          ...(row.watchedAt ? { watchedAt: row.watchedAt } : {}),
          ...(row.notes ? { notes: row.notes } : {}),
        })),
      };
      const res = await apiRequest<SmartImportApiResult>("/v1/me/watch-history/smart-import", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setResult(res);
      if (res.imported > 0) {
        await onImported();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import history.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinAllTimeFour = async () => {
    if (!result || result.suggestedAllTimeFour.length === 0) return;
    setPinningFour(true);
    try {
      await apiRequest("/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify({
          pinnedFavoriteTitleIds: result.suggestedAllTimeFour.slice(0, 4).map((t) => t.id),
        }),
      });
      setPinnedSuccess(true);
    } catch {
      // Non-fatal
    } finally {
      setPinningFour(false);
    }
  };

  const resetAll = () => {
    setRawInput("");
    setZipRows(null);
    setZipSummary(null);
    setExcludedIds(new Set());
    setResult(null);
    setPinnedSuccess(false);
    setErrorMsg(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0d111b] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              1-Click Letterboxd · IMDb · Trakt Importer
            </div>
            <h2 id="import-modal-title" className="mt-1 text-lg font-extrabold text-white">
              Import Your Cinema History in Seconds
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Drop a Letterboxd <code className="text-amber-300">.zip</code> export, IMDb{" "}
              <code className="text-amber-300">ratings.csv</code>, or Trakt CSV/JSON. Missing titles
              auto-match live against TMDB!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close importer"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "Letterboxd ZIP / CSV", tone: "border-emerald-400/35 bg-emerald-500/10 text-emerald-200" },
              { label: "IMDb Ratings CSV (10★→5★)", tone: "border-amber-400/35 bg-amber-500/10 text-amber-200" },
              { label: "Trakt JSON / CSV", tone: "border-rose-400/35 bg-rose-500/10 text-rose-200" },
              { label: "Auto TMDB Matching", tone: "border-sky-400/35 bg-sky-500/10 text-sky-200" },
            ].map((pill) => (
              <span
                key={pill.label}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${pill.tone}`}
              >
                {pill.label}
              </span>
            ))}
          </div>

          {/* Drag-and-drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition ${
              dragging
                ? "border-amber-400 bg-amber-400/10"
                : "border-white/15 bg-[#080b12] hover:border-amber-400/45"
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".zip,.csv,.json,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
              {zipSummary ? (
                <FileArchive className="h-5 w-5" aria-hidden="true" />
              ) : (
                <FileUp className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-white">
              {zipSummary ?? "Drag & drop Letterboxd .zip, IMDb .csv, or Trakt .json here"}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Automatically merges watched.csv, ratings.csv, diary.csv &amp; watchlist.csv · Up to
              250 titles per batch
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setZipRows(null);
                  setZipSummary(null);
                  setRawInput(SAMPLE_LETTERBOXD);
                  setExcludedIds(new Set());
                  setResult(null);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Load Letterboxd Sample
              </button>
              {(rawInput || zipRows) && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-white"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="import-default-status" className="text-[11px] font-semibold text-slate-400">
                Default shelf:
              </label>
              <select
                id="import-default-status"
                value={defaultStatus}
                onChange={(e) => setDefaultStatus(e.target.value as WatchStatus)}
                className="rounded-xl border border-white/15 bg-[#121725] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                {WATCH_STATUS_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!zipRows && (
            <textarea
              rows={4}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                setExcludedIds(new Set());
                setResult(null);
              }}
              placeholder="Or paste CSV rows / movie list directly (e.g. Interstellar, 2014, 5)"
              className="w-full rounded-2xl border border-white/15 bg-[#080b12] p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
            />
          )}

          {parsedData.rows.length > 0 && !result && (
            <div className="rounded-2xl border border-white/10 bg-[#080b12] p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-bold text-white">
                  Ready to import{" "}
                  <span className="text-amber-300">{parsedData.rows.length}</span> titles
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                  Detected: {parsedData.detectedSource}
                </span>
              </div>
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {parsedData.rows.slice(0, 40).map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#121725] px-3 py-1.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="truncate font-semibold text-white">{row.title}</span>
                      {row.releaseYear && (
                        <span className="ml-1.5 text-slate-400">({row.releaseYear})</span>
                      )}
                      {row.imdbId && (
                        <span className="ml-1.5 font-mono text-[10px] text-amber-300/80">
                          {row.imdbId}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {row.rating !== undefined && (
                        <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          ★ {row.rating}
                        </span>
                      )}
                      <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {STATUS_META[row.status ?? defaultStatus].label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExcludedIds((prev) => new Set(prev).add(row.id))
                        }
                        aria-label={`Remove ${row.title}`}
                        className="text-slate-500 hover:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
                {parsedData.rows.length > 40 && (
                  <p className="pt-1 text-center text-[11px] text-slate-500">
                    + {parsedData.rows.length - 40} more titles queued
                  </p>
                )}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {result && (
            <div className="space-y-3 rounded-2xl border border-emerald-400/35 bg-emerald-950/25 p-4">
              <div className="flex items-center gap-2 text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-extrabold text-white">
                    Imported {result.imported} titles &amp; {result.ratingsSaved} star ratings!
                  </p>
                  <p className="text-[11px] text-emerald-200/80">
                    {result.matchedLocal} matched locally · {result.importedFromTmdb} auto-fetched
                    from TMDB
                    {result.skipped > 0 ? ` · ${result.skipped} unmatched` : ""}
                  </p>
                </div>
              </div>

              {result.suggestedAllTimeFour.length > 0 && (
                <div className="rounded-2xl border border-amber-400/25 bg-[#0a0e18] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                      <Crown className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      Suggested All-Time 4 from Your Top Ratings
                    </div>
                    <button
                      type="button"
                      disabled={pinningFour || pinnedSuccess}
                      onClick={() => void handlePinAllTimeFour()}
                      className="rounded-xl bg-amber-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
                    >
                      {pinnedSuccess
                        ? "Pinned to Passport ✓"
                        : pinningFour
                          ? "Pinning…"
                          : "Pin All 4 to Profile"}
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-4 gap-2">
                    {result.suggestedAllTimeFour.map((item) => {
                      const poster = optimizePosterUrl(item.posterUrl, "w185");
                      return (
                        <div
                          key={item.id}
                          className="overflow-hidden rounded-xl border border-white/10 bg-[#121725]"
                        >
                          <div className="aspect-[2/3] w-full bg-[#080b12]">
                            {poster ? (
                              <img
                                src={poster}
                                alt={item.canonicalTitle}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-600">
                                <Film className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                          </div>
                          <div className="p-1.5">
                            <p className="truncate text-[10px] font-bold text-white">
                              {item.canonicalTitle}
                            </p>
                            <p className="text-[10px] font-bold text-amber-300">★ {item.score}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/wrapped"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-2 text-xs font-extrabold text-slate-950"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  View My CineBridge Wrapped →
                </Link>
                <Link
                  href="/companion"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white hover:border-amber-400/40"
                >
                  <Wand2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  Ask AI Concierge
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-3.5">
          <p className="text-[11px] text-slate-400">
            Updates your Taste Fingerprint, Wrapped &amp; AI Concierge memory immediately.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white"
            >
              {result ? "Done" : "Cancel"}
            </button>
            {!result && (
              <button
                type="button"
                disabled={submitting || parsedData.rows.length === 0}
                onClick={() => void handleSubmit()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Matching &amp; Importing…
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Import {parsedData.rows.length} Titles
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
