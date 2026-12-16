"use client";

import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";

const SORT_OPTIONS = ["Featured", "Name", "Lowest stock", "Newest"] as const;

export function CatalogueSortSelect({
  sort,
  baseParams,
}: {
  sort: string;
  baseParams: { q?: string; status?: string; view?: string };
}) {
  const router = useRouter();

  function onChange(value: string) {
    const next = new URLSearchParams();
    if (baseParams.q) next.set("q", baseParams.q);
    if (baseParams.status) next.set("status", baseParams.status);
    if (baseParams.view) next.set("view", baseParams.view);
    if (value !== "Featured") next.set("sort", value);
    const qs = next.toString();
    router.push(qs ? `/catalogue?${qs}` : "/catalogue");
  }

  return (
    <label className="select" title={`Sort: ${sort}`}>
      <SlidersHorizontal size={17} />
      <select
        aria-label="Sort by"
        value={sort}
        onChange={(e) => onChange(e.target.value)}
      >
        {SORT_OPTIONS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}
