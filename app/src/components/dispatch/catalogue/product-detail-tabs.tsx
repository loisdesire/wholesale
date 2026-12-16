"use client";

import { useState, type ReactNode } from "react";
import { History } from "lucide-react";

export type MovementRow = {
  id: string;
  reasonLabel: string;
  createdAtLabel: string;
  reference: string | null;
  note: string | null;
  createdByName: string | null;
  physicalDelta: number;
  reservedDelta: number;
  damagedDelta: number;
};

export function ProductDetailTabs({
  detailsSlot,
  adjustSlot,
  movements,
}: {
  detailsSlot: ReactNode;
  adjustSlot: ReactNode;
  movements: MovementRow[];
}) {
  const [tab, setTab] = useState<"Details" | "Adjust stock" | "History">("Details");

  return (
    <section className="card padded productEditor">
      <div className="segments" role="tablist" aria-label="Product sections">
        {(["Details", "Adjust stock", "History"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Details" ? (
        detailsSlot
      ) : tab === "Adjust stock" ? (
        adjustSlot
      ) : movements.length === 0 ? (
        <p className="empty">No movements recorded yet.</p>
      ) : (
        <div>
          {movements.map((m) => {
            const parts: string[] = [];
            if (m.physicalDelta !== 0) parts.push(`${m.physicalDelta > 0 ? "+" : ""}${m.physicalDelta}`);
            if (m.reservedDelta !== 0) parts.push(`res ${m.reservedDelta > 0 ? "+" : ""}${m.reservedDelta}`);
            if (m.damagedDelta !== 0) parts.push(`dmg ${m.damagedDelta > 0 ? "+" : ""}${m.damagedDelta}`);
            const deltaText = parts.join(" · ") || "0";

            const meta = [
              m.createdAtLabel,
              m.reference,
              m.note,
              m.createdByName,
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <div key={m.id} className="simple">
                <History size={17} />
                <strong>
                  {m.reasonLabel}
                  <small>{meta}</small>
                </strong>
                <b className="font-tabular">{deltaText}</b>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
