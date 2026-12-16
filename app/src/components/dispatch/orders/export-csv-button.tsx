"use client";

import { Download } from "lucide-react";

function exportRows(title: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row
        .map(
          (value) =>
            '"' +
            String(value)
              .replace(/^[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = title + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ExportOrdersCsvButton({
  rows,
}: {
  rows: (string | number)[][];
}) {
  return (
    <button
      type="button"
      className="btn"
      onClick={() => exportRows("Orders", rows)}
    >
      <Download size={16} />
      Export CSV
    </button>
  );
}
