"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";

interface AiRecHint {
  titleId: string;
  canonicalTitle: string;
  score: number;
}

interface AiMessageRendererProps {
  content: string;
  recommendations?: AiRecHint[];
}

type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | {
      type: "ordered_list";
      items: Array<{
        rank: number;
        title?: string;
        year?: string;
        matchPct?: number;
        body: string;
      }>;
    }
  | {
      type: "bullet_list";
      items: Array<{
        title?: string;
        year?: string;
        matchPct?: number;
        body: string;
      }>;
    };

/**
 * Normalizes LLM output that collapsed numbered lists onto a single line
 * (e.g., "...your tastes: 1. **Masterplan** (2026) ... 2. **Dune** ...")
 * into clean line-separated Markdown blocks.
 */
function normalizeAiContent(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n").trim();

  // If the response has inline numbered picks like `: 1. **Title**` or `. 2. **Title**`,
  // split them onto dedicated lines so consecutive picks stay in a single ordered list.
  text = text.replace(
    /([:;.!?])\s+(?=\d{1,2}\.\s+(?:\*\*|[A-Z]))/g,
    "$1\n",
  );

  // Also collapse blank lines directly between consecutive numbered list items (`1. ...\n\n2. ...`)
  text = text.replace(/\n{2,}(?=\d{1,2}\.\s+)/g, "\n");

  // Also split inline bullet points if they follow a colon or sentence like `: - **Title**`
  text = text.replace(/([:;.!?])\s+(?=[-•]\s+\*\*)/g, "$1\n");

  return text;
}

/**
 * Parses an individual numbered or bulleted pick item like:
 * `**Masterplan** (2026) - **Score: 0.71** This thrilling action film...`
 * or `**Dune: Part Three** (2026) — Continuing the epic saga...`
 */
function parseStructuredPick(rawItem: string): {
  title?: string;
  year?: string;
  matchPct?: number;
  body: string;
  trailingSignoff?: string;
} {
  let working = rawItem.trim();
  let title: string | undefined;
  let year: string | undefined;
  let matchPct: number | undefined;

  // Extract leading bold title: **Movie Title** (2026)?
  const leadBold = working.match(/^\*\*([^*]+)\*\*\s*(?:\((\d{4}(?:[–-]\d{4})?)\))?\s*/);
  if (leadBold) {
    title = leadBold[1].trim();
    year = leadBold[2];
    working = working.slice(leadBold[0].length);
  } else {
    // Plain "Movie Title (2026) — ..." pattern
    const leadPlain = working.match(/^([A-Z][^(\n:—–-]{1,65}?)\s*\((\d{4})\)\s*/);
    if (leadPlain) {
      title = leadPlain[1].trim();
      year = leadPlain[2];
      working = working.slice(leadPlain[0].length);
    }
  }

  // Strip & convert raw internal vector score like `- **Score: 0.71**`, `(Score: 0.71)`, `— Match: 82%`
  const scoreMatch = working.match(
    /^(?:[-–—:]\s*)?(?:\*\*)?(?:Score|Match|Fit)\s*:\s*([0-9]+(?:\.[0-9]+)?)(%?)(?:\*\*)?\s*(?:[-–—:.]\s*)?/i,
  );
  if (scoreMatch) {
    const val = Number.parseFloat(scoreMatch[1]);
    if (Number.isFinite(val)) {
      matchPct = scoreMatch[2] === "%" || val > 1 ? Math.round(val) : Math.round(val * 100);
    }
    working = working.slice(scoreMatch[0].length);
  }

  // Strip any leftover inline "(Score: 0.71)" anywhere inside the body
  working = working.replace(
    /\s*(?:[-–—]\s*)?\(?\**(?:Score|Vector Score)\s*:\s*([0-9]+(?:\.[0-9]+)?)\**\)?/gi,
    (_m, num: string) => {
      if (matchPct === undefined) {
        const val = Number.parseFloat(num);
        if (Number.isFinite(val)) {
          matchPct = val > 1 ? Math.round(val) : Math.round(val * 100);
        }
      }
      return "";
    },
  );

  // Strip leading separator like "— " or "- " or ": "
  working = working.replace(/^(?:—|–|-|:)\s*/, "").trim();

  return { title, year, matchPct, body: working };
}

/**
 * If the final numbered item had a generic closing paragraph stuck on the same line
 * (e.g. "...of *Resident Evil*. These selections should provide... Enjoy your movie night!"),
 * gently peel off that closing sign-off into its own paragraph.
 */
function splitTrailingSignoff(text: string): { main: string; signoff?: string } {
  const match = text.match(
    /\s+((?:These (?:selections|picks|films|movies|recommendations)|Overall,|Hope you|Enjoy your|Let me know|Happy watching|Feel free to)[\s\S]+)$/,
  );
  if (!match || match.index === undefined || match.index < 25) {
    return { main: text };
  }
  return {
    main: text.slice(0, match.index).trim(),
    signoff: match[1].trim(),
  };
}

function parseBlocks(raw: string): Block[] {
  const normalized = normalizeAiContent(raw);
  const lines = normalized.split("\n");
  const blocks: Block[] = [];

  let paragraphBuffer: string[] = [];
  let orderedBuffer: Array<{ rank: number; raw: string }> = [];
  let bulletBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const text = paragraphBuffer.join(" ").trim();
    if (text) blocks.push({ type: "paragraph", text });
    paragraphBuffer = [];
  };

  const flushOrdered = () => {
    if (orderedBuffer.length === 0) return;
    let trailingClosing: string | undefined;
    const items = orderedBuffer.map((entry, idx) => {
      let rawText = entry.raw;
      if (idx === orderedBuffer.length - 1) {
        const split = splitTrailingSignoff(rawText);
        rawText = split.main;
        trailingClosing = split.signoff;
      }
      const parsed = parseStructuredPick(rawText);
      return {
        rank: entry.rank,
        title: parsed.title,
        year: parsed.year,
        matchPct: parsed.matchPct,
        body: parsed.body,
      };
    });
    blocks.push({ type: "ordered_list", items });
    orderedBuffer = [];
    if (trailingClosing) {
      blocks.push({ type: "paragraph", text: trailingClosing });
    }
  };

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    const items = bulletBuffer.map((rawText) => {
      const parsed = parseStructuredPick(rawText);
      return {
        title: parsed.title,
        year: parsed.year,
        matchPct: parsed.matchPct,
        body: parsed.body,
      };
    });
    blocks.push({ type: "bullet_list", items });
    bulletBuffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushOrdered();
      flushBullets();
      continue;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushOrdered();
      flushBullets();
      blocks.push({ type: "heading", text: headingMatch[1].replace(/\*\*/g, "").trim() });
      continue;
    }

    const orderedMatch = line.match(/^(\d{1,2})\.\s+(.+)$/);
    if (orderedMatch) {
      flushParagraph();
      flushBullets();
      orderedBuffer.push({
        rank: Number.parseInt(orderedMatch[1], 10),
        raw: orderedMatch[2].trim(),
      });
      continue;
    }

    const bulletMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      flushOrdered();
      bulletBuffer.push(bulletMatch[1].trim());
      continue;
    }

    // Continuation line for an active list item if indented or short follow-up
    if (orderedBuffer.length > 0 && !/^(?:These |Overall,|Enjoy |Let me know|Happy watching)/i.test(line)) {
      orderedBuffer[orderedBuffer.length - 1].raw += ` ${line}`;
      continue;
    }
    if (bulletBuffer.length > 0 && !/^(?:These |Overall,|Enjoy |Let me know|Happy watching)/i.test(line)) {
      bulletBuffer[bulletBuffer.length - 1] += ` ${line}`;
      continue;
    }

    flushOrdered();
    flushBullets();
    paragraphBuffer.push(line);
  }

  flushParagraph();
  flushOrdered();
  flushBullets();

  return blocks;
}

/**
 * Renders inline markdown (**bold**, *italic*, `code`) safely as React elements,
 * linking matched catalog titles directly to `/titles/:id`.
 */
function renderInline(
  text: string,
  titleLookup: Map<string, AiRecHint>,
): React.ReactNode[] {
  // Strip any stray raw "Score: 0.xx" from plain prose too
  const cleaned = text.replace(
    /\s*(?:[-–—]\s*)?\(?\**(?:Score|Vector Score)\s*:\s*0\.\d+\**\)?/gi,
    "",
  );

  const tokens = cleaned.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (!token) return null;

    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      const inner = token.slice(2, -2);
      const matchedRec = titleLookup.get(inner.toLowerCase());
      if (matchedRec) {
        return (
          <Link
            key={idx}
            href={`/titles/${matchedRec.titleId}`}
            className="inline-flex items-baseline gap-0.5 font-bold text-amber-200 underline decoration-amber-400/40 underline-offset-2 transition hover:text-amber-100 hover:decoration-amber-300"
          >
            {inner}
          </Link>
        );
      }
      return (
        <strong key={idx} className="font-semibold text-white">
          {inner}
        </strong>
      );
    }

    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      const inner = token.slice(1, -1);
      const matchedRec = titleLookup.get(inner.toLowerCase());
      if (matchedRec) {
        return (
          <Link
            key={idx}
            href={`/titles/${matchedRec.titleId}`}
            className="italic text-amber-200/95 underline decoration-amber-400/30 underline-offset-2 transition hover:text-amber-100"
          >
            {inner}
          </Link>
        );
      }
      return (
        <em key={idx} className="italic text-amber-100/90">
          {inner}
        </em>
      );
    }

    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-amber-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export function AiMessageRenderer({ content, recommendations }: AiMessageRendererProps) {
  const titleLookup = useMemo(() => {
    const map = new Map<string, AiRecHint>();
    for (const rec of recommendations ?? []) {
      map.set(rec.canonicalTitle.trim().toLowerCase(), rec);
    }
    return map;
  }, [recommendations]);

  const blocks = useMemo(() => parseBlocks(content), [content]);

  return (
    <div className="space-y-3.5 text-[14px] leading-[1.68] text-slate-200">
      {blocks.map((block, bIdx) => {
        if (block.type === "heading") {
          return (
            <h4
              key={bIdx}
              className="flex items-center gap-1.5 pt-1 text-xs font-extrabold uppercase tracking-wider text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              {block.text}
            </h4>
          );
        }

        if (block.type === "paragraph") {
          const isClosing = bIdx === blocks.length - 1 && blocks.length > 1;
          return (
            <p
              key={bIdx}
              className={
                isClosing
                  ? "border-t border-white/[0.07] pt-3 text-[13.5px] leading-relaxed text-slate-300"
                  : "text-[14px] leading-[1.7] text-slate-100"
              }
            >
              {renderInline(block.text, titleLookup)}
            </p>
          );
        }

        if (block.type === "ordered_list") {
          return (
            <ol key={bIdx} className="space-y-2.5">
              {block.items.map((item, iIdx) => {
                const matchedRec = item.title
                  ? titleLookup.get(item.title.toLowerCase())
                  : undefined;
                const displayMatch =
                  matchedRec !== undefined
                    ? Math.max(55, Math.min(99, Math.round(matchedRec.score * 100)))
                    : item.matchPct !== undefined
                      ? Math.max(55, Math.min(99, item.matchPct))
                      : undefined;

                return (
                  <li
                    key={iIdx}
                    className="rounded-2xl border border-white/[0.08] bg-[#0e1320] p-3.5 transition hover:border-amber-400/30"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-400/15 font-mono text-xs font-extrabold text-amber-300">
                        {item.rank}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        {item.title && (
                          <div className="flex flex-wrap items-center gap-2">
                            {matchedRec ? (
                              <Link
                                href={`/titles/${matchedRec.titleId}`}
                                className="group inline-flex items-center gap-1 text-[15px] font-extrabold text-white transition hover:text-amber-300"
                              >
                                {item.title}
                                <ArrowUpRight
                                  className="h-3.5 w-3.5 text-amber-400/70 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-300"
                                  aria-hidden="true"
                                />
                              </Link>
                            ) : (
                              <span className="text-[15px] font-extrabold text-white">
                                {item.title}
                              </span>
                            )}

                            {item.year && (
                              <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-300">
                                {item.year}
                              </span>
                            )}

                            {displayMatch !== undefined && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                                {displayMatch}% Match
                              </span>
                            )}
                          </div>
                        )}

                        {item.body && (
                          <p className="text-[13.5px] leading-relaxed text-slate-300">
                            {renderInline(item.body, titleLookup)}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          );
        }

        return (
          <ul key={bIdx} className="space-y-2">
            {block.items.map((item, iIdx) => {
              const matchedRec = item.title
                ? titleLookup.get(item.title.toLowerCase())
                : undefined;
              return (
                <li
                  key={iIdx}
                  className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-[#0d121d] px-3.5 py-2.5"
                >
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-slate-200">
                    {item.title && (
                      <>
                        {matchedRec ? (
                          <Link
                            href={`/titles/${matchedRec.titleId}`}
                            className="font-bold text-amber-200 underline decoration-amber-400/35 underline-offset-2 transition hover:text-amber-100"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          <strong className="font-bold text-white">{item.title}</strong>
                        )}
                        {item.year && (
                          <span className="ml-1.5 font-mono text-xs text-slate-400">
                            ({item.year})
                          </span>
                        )}
                        {item.body ? <span className="mx-1.5 text-slate-500">—</span> : null}
                      </>
                    )}
                    {item.body && renderInline(item.body, titleLookup)}
                  </div>
                </li>
              );
            })}
          </ul>
        );
      })}
    </div>
  );
}
