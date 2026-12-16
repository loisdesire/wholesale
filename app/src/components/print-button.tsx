"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label = "Print invoice" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="btn btn-secondary btn-sm no-print"
    >
      <Printer size={14} strokeWidth={1.8} />
      {label}
    </button>
  );
}
