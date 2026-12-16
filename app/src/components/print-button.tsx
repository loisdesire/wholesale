"use client";

import { FileText } from "lucide-react";

export function PrintButton({ label = "Invoice" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="btn no-print"
    >
      <FileText size={16} />
      {label}
    </button>
  );
}
