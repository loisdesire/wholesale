"use client";

import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import Papa from "papaparse";

export type ExportableCustomerRow = {
  Customer: string;
  Phone: string;
  Email: string;
  Orders: number;
  Value: number;
  Outstanding: number;
  Refunds: number;
};

export function ExportCustomersButton({ rows }: { rows: ExportableCustomerRow[] }) {
  function handleExport() {
    if (!rows.length) return;
    const csv = Papa.unparse(rows, { escapeFormulae: true });
    const a = document.createElement("a");
    a.download = "customers.csv";
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <button
      type="button"
      className="btn iconBtn"
      disabled={!rows.length}
      onClick={handleExport}
      aria-label="Export CSV"
      title="Export CSV"
    >
      <Download />
    </button>
  );
}

export function CustomerSortSelect({
  sort,
  q,
  filter,
}: {
  sort: "recent" | "value" | "name";
  q?: string;
  filter?: string;
}) {
  const router = useRouter();

  function handleChange(nextSort: string) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (filter) params.set("filter", filter);
    if (nextSort !== "recent") params.set("sort", nextSort);
    const qs = params.toString();
    router.push(qs ? `/customers?${qs}` : "/customers");
  }

  return (
    <select
      aria-label="Sort customers"
      value={sort}
      onChange={(e) => handleChange(e.target.value)}
    >
      <option value="recent">Recent activity</option>
      <option value="value">Order value</option>
      <option value="name">Name</option>
    </select>
  );
}
