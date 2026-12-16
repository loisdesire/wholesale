"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import {
  previewImportAction,
  commitImportAction,
  type ImportPreviewState,
  type ImportCommitState,
} from "../actions";
import { formatMoney } from "@/lib/format";

const initialPreview: ImportPreviewState = { error: null };
const initialCommit: ImportCommitState = { error: null };

const TEMPLATE_CSV = [
  "sku,name,colour,size,other_attributes,price,cost,moq,unit,active,opening_stock",
  'ANK-001,Ankara Print Fabric,Blue,6 yards,"{}",15000,11000,5,bundle,true,25',
  'LACE-002,Cord Lace Trim,Gold,5 yards,"{}",22000,16500,2,piece,true,12',
].join("\n");

function downloadTemplate() {
  const blob = new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dispatch-template.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function ImportFlow() {
  const [preview, previewAction, previewPending] = useActionState(previewImportAction, initialPreview);
  const [commit, commitActionFn, commitPending] = useActionState(commitImportAction, initialCommit);
  const [fileName, setFileName] = useState("");

  if (commit.created !== undefined) {
    return (
      <div className="catalogue3">
        <Link href="/catalogue" className="orderBack">
          <ArrowLeft size={16} />
          Catalogue
        </Link>
        <div className="between heading">
          <div>
            <h1>Import complete</h1>
            <p>
              {commit.created} product{commit.created === 1 ? "" : "s"} created, {commit.updated} updated.
            </p>
          </div>
        </div>
        <div className="card padded">
          <Link href="/catalogue" className="btn primary w-fit">
            <Check size={16} />
            Back to catalogue
          </Link>
        </div>
      </div>
    );
  }

  const review = Boolean(preview.rows);
  const rows = preview.rows ?? [];
  const errorCount = rows.filter((r) => r.action === "error").length;
  const createCount = rows.filter((r) => r.action === "create").length;
  const updateCount = rows.filter((r) => r.action === "update").length;
  const canCommit = createCount + updateCount > 0;

  return (
    <div className="catalogue3">
      <Link href="/catalogue" className="orderBack">
        <ArrowLeft size={16} />
        Catalogue
      </Link>

      <div className="between heading">
        <div>
          <h1>{review ? "Review products" : "Import & export"}</h1>
          <p>
            {review
              ? "Only approved changes enter your catalogue."
              : "Transfer product details with a spreadsheet."}
          </p>
        </div>
        <span className="batchStep">Step {review ? 2 : 1} of 2</span>
      </div>

      {!review ? (
        <form action={previewAction} className="importLayout">
          <div className="batchRows">
            <section className="card padded">
              <h2>
                <FileSpreadsheet size={20} />
                Upload a CSV
              </h2>
              <label className="photoDrop">
                <Upload size={22} />
                <strong>{fileName || "Choose a spreadsheet"}</strong>
                <small>CSV only · Up to 250 products</small>
                <input
                  id="file"
                  name="file"
                  aria-label="Choose CSV"
                  type="file"
                  accept=".csv,text/csv"
                  required
                  onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
                />
              </label>
              <p>
                Required columns: sku, name and price. Use whole naira. Matching SKUs update
                existing items without changing available stock.
              </p>
              <div className="tools">
                <button type="button" className="link" onClick={downloadTemplate}>
                  <Download size={16} />
                  Download template
                </button>
              </div>
            </section>
          </div>

          <section className="card padded batchSide">
            <h2>
              <FileSpreadsheet size={20} />
              CSV tools
            </h2>
            <a href="/api/catalogue/export" className="btn">
              <Download size={16} />
              Export catalogue
            </a>
            <button
              type="submit"
              disabled={!fileName || previewPending}
              className="btn primary"
            >
              {previewPending ? "Reading..." : "Review products"} <ArrowRight size={16} />
            </button>
            {preview.error && <p role="alert">{preview.error}</p>}
          </section>
        </form>
      ) : (
        <form action={commitActionFn} className="importLayout">
          <input type="hidden" name="csvText" value={preview.csvText} />
          <div className="batchRows">
            {rows.map((row) => (
              <section key={row.rowNumber} className="card padded">
                <div className="between">
                  <div>
                    <b>{row.name || `Row ${row.rowNumber}`}</b>
                    <small className="block text-text-muted">
                      {row.action === "update"
                        ? `Update ${row.sku}`
                        : row.action === "create"
                          ? `New product · ${row.sku}`
                          : `Row ${row.rowNumber} · ${row.sku}`}
                    </small>
                  </div>
                  <span
                    className={`status ${
                      row.action === "error"
                        ? "Payment"
                        : row.action === "create"
                          ? ""
                          : "Waiting"
                    }`}
                  >
                    {row.action === "error" ? "Error" : row.action === "create" ? "New" : "Update"}
                  </span>
                </div>

                <div className="skuFields">
                  <label>
                    SKU
                    <input type="text" disabled value={row.sku} />
                  </label>
                  <label>
                    Price
                    <input
                      type="text"
                      disabled
                      value={row.priceCents !== undefined ? formatMoney(row.priceCents) : "-"}
                    />
                  </label>
                  {row.moq !== undefined && (
                    <label>
                      Minimum order
                      <input type="text" disabled value={String(row.moq)} />
                    </label>
                  )}
                  {row.openingStock !== undefined && (
                    <label>
                      Opening stock
                      <input type="text" disabled value={String(row.openingStock)} />
                    </label>
                  )}
                </div>

                {row.action === "update" && (
                  <small className="text-text-muted">
                    Existing stock stays unchanged. Adjust it from the product page.
                  </small>
                )}

                {row.errors.length > 0 && <p role="alert">{row.errors.join(" · ")}</p>}
              </section>
            ))}
          </div>

          <section className="card padded batchSide">
            <h2>
              <FileSpreadsheet size={20} />
              Batch summary
            </h2>
            <div className="between">
              <span>New products</span>
              <b>{createCount}</b>
            </div>
            <div className="between">
              <span>Updates</span>
              <b>{updateCount}</b>
            </div>
            <div className="between">
              <span>Needs attention</span>
              <b>{errorCount}</b>
            </div>

            <button
              type="submit"
              disabled={commitPending || !canCommit}
              className="btn primary"
            >
              <Check size={16} />
              {commitPending ? "Importing..." : `Publish ${createCount + updateCount} products`}
            </button>
            <Link href="/catalogue" className="link">
              Discard batch
            </Link>
            {commit.error && <p role="alert">{commit.error}</p>}
          </section>
        </form>
      )}
    </div>
  );
}
