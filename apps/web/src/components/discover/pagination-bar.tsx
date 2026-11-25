"use client";

import React, { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
  loading?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

function buildPageWindow(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export function PaginationBar({
  page,
  totalPages,
  totalCount,
  pageSize,
  loading = false,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const [jumpValue, setJumpValue] = useState("");

  if (totalCount === 0) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);
  const windowPages = buildPageWindow(page, totalPages);

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(jumpValue, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= totalPages) {
      onPageChange(parsed);
      setJumpValue("");
    }
  };

  return (
    <nav
      aria-label="Catalog pagination"
      className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0d1018]/90 px-4 py-4 backdrop-blur-md sm:flex-row sm:px-5"
    >
      {/* Range & Page Size */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
        <span>
          Showing{" "}
          <strong className="font-semibold text-white">
            {from.toLocaleString()}–{to.toLocaleString()}
          </strong>{" "}
          of <strong className="font-semibold text-amber-300">{totalCount.toLocaleString()}</strong>{" "}
          titles
        </span>

        <span className="hidden text-slate-700 sm:inline">•</span>

        <label className="inline-flex items-center gap-1.5">
          <span>Per page</span>
          <select
            aria-label="Titles per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-lg border border-white/10 bg-[#141926] px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-amber-400/40"
          >
            <option value={20}>20</option>
            <option value={24}>24</option>
            <option value={36}>36</option>
            <option value={48}>48</option>
          </select>
        </label>
      </div>

      {/* Page Number Buttons */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => onPageChange(1)}
            aria-label="First page"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#141926] px-3 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <div className="flex items-center gap-1">
            {windowPages.map((entry, idx) =>
              entry === "ellipsis" ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="flex h-9 w-7 items-center justify-center text-xs text-slate-500"
                >
                  …
                </span>
              ) : (
                <button
                  key={entry}
                  type="button"
                  disabled={loading}
                  aria-current={entry === page ? "page" : undefined}
                  onClick={() => onPageChange(entry)}
                  className={`flex h-9 min-w-9 items-center justify-center rounded-xl px-2.5 text-xs font-semibold transition ${
                    entry === page
                      ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow-md shadow-amber-500/25"
                      : "border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/45 hover:text-white"
                  }`}
                >
                  {entry}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            disabled={loading || page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#141926] px-3 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={loading || page >= totalPages}
            onClick={() => onPageChange(totalPages)}
            aria-label="Last page"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>

          {/* Direct Page Jump */}
          {totalPages > 5 && (
            <form onSubmit={handleJump} className="ml-1 hidden items-center gap-1.5 md:flex">
              <label htmlFor="jump-page-input" className="sr-only">
                Jump to page
              </label>
              <input
                id="jump-page-input"
                type="number"
                min={1}
                max={totalPages}
                value={jumpValue}
                onChange={(e) => setJumpValue(e.target.value)}
                placeholder={`1–${totalPages}`}
                className="h-9 w-16 rounded-xl border border-white/10 bg-[#141926] px-2 text-center text-xs text-slate-200 placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="h-9 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/45 hover:text-amber-200"
              >
                Go
              </button>
            </form>
          )}
        </div>
      )}
    </nav>
  );
}
