"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const MAX_SEARCH_CACHE_ENTRIES = 120;
const searchCache = new Map<string, CacheEntry<unknown>>();

export function getCachedSearch<T>(key: string): T | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  // Refresh LRU recency
  searchCache.delete(key);
  searchCache.set(key, hit);
  return hit.data as T;
}

export function setCachedSearch<T>(key: string, data: T, ttlMs = 60_000): void {
  if (searchCache.has(key)) {
    searchCache.delete(key);
  }
  searchCache.set(key, { data, expiresAt: Date.now() + ttlMs });
  if (searchCache.size > MAX_SEARCH_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey !== undefined) {
      searchCache.delete(oldestKey);
    }
  }
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "AbortError";
}

/**
 * Fetches a catalog/people search endpoint with:
 * - 60s client-side LRU response caching (instant Backspace / repeat / tab-return)
 * - Real AbortSignal cancellation so stale in-flight requests never overwrite newer results
 */
export async function cachedSearchRequest<T>(
  path: string,
  signal?: AbortSignal,
  ttlMs = 60_000,
): Promise<T> {
  const cached = getCachedSearch<T>(path);
  if (cached !== null) {
    return cached;
  }
  const data = await apiRequest<T>(path, { signal });
  setCachedSearch(path, data, ttlMs);
  return data;
}

export interface UseDebouncedSearchOptions {
  /** Delay in ms after the user stops typing (default: 400ms). */
  delayMs?: number;
  /** Minimum character length before auto-searching while typing (default: 2). Clearing to "" or pressing Enter always runs immediately. */
  minLength?: number;
}

/**
 * Debounces free-text search input so typing does not fire an API call on every keystroke.
 * - Initial value is committed immediately (no mount delay).
 * - Clearing back to "" commits immediately (0ms).
 * - Trailing/leading whitespace differences do not trigger duplicate fetches.
 * - Single-character partial typing waits until `minLength` chars unless `flushNow()` (Enter) is called.
 */
export function useDebouncedSearchQuery(
  rawQuery: string,
  options: UseDebouncedSearchOptions = {},
): {
  debouncedQuery: string;
  isPending: boolean;
  flushNow: (overrideQuery?: string) => string;
} {
  const { delayMs = 400, minLength = 2 } = options;
  const initialTrimmed = rawQuery.trim();
  const [debouncedQuery, setDebouncedQuery] = useState(initialTrimmed);
  const [isPending, setIsPending] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const trimmed = rawQuery.trim();

    // Exact same effective query (e.g., user added/removed trailing space)
    if (trimmed === debouncedQuery) {
      clearTimer();
      setIsPending(false);
      return;
    }

    // Clearing the search box resets immediately with zero wait
    if (trimmed.length === 0) {
      clearTimer();
      setIsPending(false);
      setDebouncedQuery("");
      return;
    }

    // Below minLength (e.g., 1 char):
    // - Typing forward from empty: stay idle so we don't hammer the API on 1 char.
    // - Backspacing down from an active search: reset debouncedQuery cleanly after delayMs
    //   so stale results don't stay frozen on screen (while fast edits like "dune" -> "d" -> "dark" cancel the timer).
    if (trimmed.length < minLength) {
      clearTimer();
      setIsPending(false);
      if (debouncedQuery.length === 0) {
        return;
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setDebouncedQuery("");
      }, delayMs);
      return clearTimer;
    }

    setIsPending(true);
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setDebouncedQuery(trimmed);
      setIsPending(false);
    }, delayMs);

    return clearTimer;
  }, [rawQuery, debouncedQuery, delayMs, minLength, clearTimer]);

  const flushNow = useCallback(
    (overrideQuery?: string) => {
      const target = (overrideQuery ?? rawQuery).trim();
      clearTimer();
      setIsPending(false);
      setDebouncedQuery(target);
      return target;
    },
    [rawQuery, clearTimer],
  );

  return { debouncedQuery, isPending, flushNow };
}
