"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Badge } from "@/components/ui";
import { apiRequest } from "@/lib/api-client";

interface SharedCollectionDto {
  id: string;
  name: string;
  description: string | null;
  type: string;
  visibility: string;
  items: Array<{
    id: string;
    targetType: string;
    titleId: string | null;
    note: string | null;
    title: { id: string; canonicalTitle: string; releaseYear: number | null } | null;
  }>;
}

export default function SharedCollectionPage() {
  const params = useParams<{ token: string }>();
  const [data, setData] = useState<SharedCollectionDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiRequest<SharedCollectionDto>(`/v1/collections/shared/${params.token}`)
      .then((res) => setData(res))
      .catch(() => setError("This shared collection link is invalid or has been revoked."));
  }, [params.token]);

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-8 text-center text-rose-200">
        <h1 className="text-xl font-bold">Share Link Unavailable</h1>
        <p className="mt-2 text-sm">{error}</p>
      </div>
    );
  }

  if (!data) {
    return <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-[#111521] p-6">
        <Badge variant="gold">Shared Collection</Badge>
        <h1 className="mt-2 text-3xl font-bold text-white">{data.name}</h1>
        {data.description && <p className="mt-1 text-sm text-slate-300">{data.description}</p>}
      </div>
      <ol className="space-y-2.5">
        {data.items.map((item, idx) => (
          <li
            key={item.id}
            className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#111521] p-4"
          >
            <span className="font-mono text-xs text-amber-300">{idx + 1}.</span>
            <div>
              {item.titleId ? (
                <Link
                  href={`/titles/${item.titleId}`}
                  className="font-semibold text-white hover:text-amber-300"
                >
                  {item.title?.canonicalTitle ?? "Canonical Title"}
                  {item.title?.releaseYear ? ` (${item.title.releaseYear})` : ""}
                </Link>
              ) : (
                <span className="font-semibold text-white">Cinema Visit Entry</span>
              )}
              {item.note && <p className="text-xs text-slate-400">{item.note}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
