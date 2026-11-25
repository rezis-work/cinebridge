"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { STATUS_META, WATCH_STATUS_ORDER, type WatchStatus } from "./types";

interface ParsedImportRow {
  id: string;
  titleId?: string;
  title: string;
  releaseYear?: number;
  rating?: number;
  status?: WatchStatus;
  notes?: string;
}

interface ImportApiResult {
  imported: number;
  skipped: number;
  errors: Array<{ index: number; reason: string }>;
}

interface ImportHistoryModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

function snapHalfStar(raw: number): number | undefined {
  if (!Number.isFinite(raw) || raw < 0.5 || raw > 5) return undefined;
  const snapped = Math.round(raw * 2) / 2;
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

function parseRawText(raw: string): ParsedImportRow[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // JSON support (including CineBridge export JSON)
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { entries?: unknown[] }).entries)
          ? (parsed as { entries: unknown[] }).entries
          : [];
      const rows: ParsedImportRow[] = [];
      list.forEach((item, idx) => {
        if (!item || typeof item !== "object") return;
        const obj = item as Record<string, unknown>;
        const title =
          (typeof obj.title === "string" && obj.title.trim()) ||
          (typeof obj.canonicalTitle === "string" && obj.canonicalTitle.trim()) ||
          (typeof obj.name === "string" && obj.name.trim()) ||
          "";
        const titleId = typeof obj.titleId === "string" ? obj.titleId : undefined;
        if (!title && !titleId) return;
        const yearNum =
          typeof obj.releaseYear === "number"
            ? obj.releaseYear
            : typeof obj.year === "number"
              ? obj.year
              : typeof obj.year === "string" && /^\d{4}$/.test(obj.year)
                ? Number(obj.year)
                : undefined;
        const ratingNum =
          typeof obj.rating === "number"
            ? snapHalfStar(obj.rating)
            : typeof obj.rating === "string"
              ? snapHalfStar(Number(obj.rating))
              : undefined;
        const statusRaw = typeof obj.status === "string" ? obj.status : undefined;
        const status =
          statusRaw && WATCH_STATUS_ORDER.includes(statusRaw as WatchStatus)
            ? (statusRaw as WatchStatus)
            : undefined;
        rows.push({
          id: `json-${idx}`,
          titleId,
          title: title || titleId || "Title",
          releaseYear:
            yearNum && yearNum >= 1888 && yearNum <= 2100 ? Math.trunc(yearNum) : undefined,
          rating: ratingNum,
          status,
          notes: typeof obj.notes === "string" ? obj.notes.slice(0, 500) : undefined,
        });
      });
      return rows.slice(0, 200);
    } catch {
      // Fall through to line/CSV parsing
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  // Detect Letterboxd / generic CSV header
  const firstCols = splitCsvLine(lines[0]!).map((c) => c.toLowerCase());
  const nameColIdx = firstCols.findIndex((c) => c === "name" || c === "title");
  if (nameColIdx !== -1 && lines.length > 1) {
    const yearColIdx = firstCols.findIndex((c) => c === "year" || c === "releaseyear");
    const ratingColIdx = firstCols.findIndex((c) => c === "rating" || c === "score");
    const rows: ParsedImportRow[] = [];
    for (let i = 1; i < lines.length && rows.length < 200; i++) {
      const cols = splitCsvLine(lines[i]!);
      const title = cols[nameColIdx]?.trim();
      if (!title) continue;
      const yearRaw = yearColIdx >= 0 ? Number(cols[yearColIdx]) : NaN;
      const ratingRaw = ratingColIdx >= 0 ? Number(cols[ratingColIdx]) : NaN;
      rows.push({
        id: `csv-${i}`,
        title,
        releaseYear:
          Number.isInteger(yearRaw) && yearRaw >= 1888 && yearRaw <= 2100 ? yearRaw : undefined,
        rating: snapHalfStar(ratingRaw),
      });
    }
    return rows;
  }

  // Plain text lines: "Interstellar, 2014, 5" | "Dune (2021) - 4.5" | "The Godfather (1972)" | "Breaking Bad"
  const rows: ParsedImportRow[] = [];
  for (let i = 0; i < lines.length && rows.length < 200; i++) {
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
        } else if (num >= 0.5 && num <= 5 && rating === undefined) {
          rating = snapHalfStar(num);
        }
      }
      rows.push({ id: `line-${i}`, title, releaseYear, rating });
      continue;
    }

    // Match "Title (2021) - 4.5" or "Title (2021)"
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
  return rows;
}

const SAMPLE_LINES = `Interstellar, 2014, 5
Dune (2021) - 4.5
The Dark Knight, 2008, 5
Parasite (2019) - 4.5
Breaking Bad`;

export function ImportHistoryModal({ open, onClose, onImported }: ImportHistoryModalProps) {
  const [rawInput, setRawInput] = useState("");
  const [defaultStatus, setDefaultStatus] = useState<WatchStatus>("WATCHED");
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ImportApiResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const parsedRows = useMemo(() => {
    const all = parseRawText(rawInput);
    return all.filter((r) => !excludedIds.has(r.id));
  }, [rawInput, excludedIds]);

  if (!open) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setRawInput(text);
      setExcludedIds(new Set());
      setResult(null);
      setErrorMsg(null);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleSubmit = async () => {
    if (parsedRows.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const payload = {
        entries: parsedRows.map((row) => ({
          ...(row.titleId ? { titleId: row.titleId } : { title: row.title }),
          ...(row.releaseYear ? { releaseYear: row.releaseYear } : {}),
          status: row.status ?? defaultStatus,
          ...(row.rating !== undefined ? { rating: row.rating } : {}),
          ...(row.notes ? { notes: row.notes } : {}),
        })),
      };
      const res = await apiRequest<ImportApiResult>("/v1/me/watch-history/import", {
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

  const resetAll = () => {
    setRawInput("");
    setExcludedIds(new Set());
    setResult(null);
    setErrorMsg(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d111b] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Bulk Library Importer
            </div>
            <h2 id="import-modal-title" className="mt-1 text-lg font-bold text-white">
              Import Watch History or Watchlist
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Paste titles line-by-line, or upload a Letterboxd CSV or CineBridge JSON export (up
              to 200 titles per batch).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close importer"
            className="rounded-lg border border-white/10 bg-[#141926] p-1.5 text-slate-400 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,.json,text/csv,text/plain,application/json"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
              >
                <FileUp className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Upload CSV / JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawInput(SAMPLE_LINES);
                  setExcludedIds(new Set());
                  setResult(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/25 hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Try sample
              </button>
              {rawInput && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="text-xs font-medium text-slate-400 hover:text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="import-default-status" className="text-xs text-slate-400">
                Import as:
              </label>
              <select
                id="import-default-status"
                value={defaultStatus}
                onChange={(e) => setDefaultStatus(e.target.value as WatchStatus)}
                className="rounded-lg border border-white/15 bg-[#141926] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                {WATCH_STATUS_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Textarea */}
          <div>
            <textarea
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                setExcludedIds(new Set());
                setResult(null);
              }}
              rows={5}
              placeholder={`Paste titles, one per line:\nInterstellar, 2014, 5\nDune (2021) - 4.5\nSpirited Away, 2001\nBreaking Bad`}
              className="w-full rounded-xl border border-white/10 bg-[#080b12] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60"
            />
          </div>

          {/* Error banner */}
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Result summary */}
          {result && (
            <div className="space-y-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Imported {result.imported} {result.imported === 1 ? "title" : "titles"}
                  {result.skipped > 0 ? ` · ${result.skipped} unmatched in catalog` : ""}
                </span>
              </div>
              {result.errors.length > 0 && (
                <ul className="max-h-24 space-y-1 overflow-y-auto pl-6 text-[11px] text-amber-200/90 list-disc">
                  {result.errors.slice(0, 12).map((err) => {
                    const row = parsedRows[err.index];
                    return (
                      <li key={err.index}>
                        <span className="font-semibold text-white">
                          {row?.title ?? `Row #${err.index + 1}`}
                        </span>
                        : {err.reason}
                      </li>
                    );
                  })}
                  {result.errors.length > 12 && (
                    <li>…and {result.errors.length - 12} more</li>
                  )}
                </ul>
              )}
            </div>
          )}

          {/* Live Parsed Preview */}
          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Preview ({parsedRows.length} {parsedRows.length === 1 ? "title" : "titles"} ready)
                </span>
                <span className="text-[11px] text-slate-400">
                  Matched automatically against CineBridge catalog
                </span>
              </div>

              <div className="max-h-52 overflow-y-auto rounded-xl border border-white/10 bg-[#080b12]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-white/10 bg-[#111623] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Title</th>
                      <th className="px-2 py-2">Year</th>
                      <th className="px-2 py-2">Rating</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {parsedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-white/[0.03]">
                        <td className="max-w-[220px] truncate px-3 py-2 font-medium text-white">
                          {row.title}
                        </td>
                        <td className="px-2 py-2 text-slate-400">{row.releaseYear ?? "—"}</td>
                        <td className="px-2 py-2 text-amber-300">
                          {row.rating !== undefined ? `★ ${row.rating}` : "—"}
                        </td>
                        <td className="px-2 py-2 text-slate-300">
                          {STATUS_META[row.status ?? defaultStatus].shortLabel}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setExcludedIds((prev) => new Set(prev).add(row.id))
                            }
                            aria-label={`Remove ${row.title}`}
                            className="rounded p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-[#090c14] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            {result ? "Done" : "Cancel"}
          </button>
          <button
            type="button"
            disabled={submitting || parsedRows.length === 0}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Importing…
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Import {parsedRows.length > 0 ? `${parsedRows.length} Titles` : ""}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
