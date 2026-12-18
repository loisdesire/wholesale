"use client";

import { useSyncExternalStore } from "react";
import { TEXT_SIZES, TEXT_SIZE_KEY, type TextSize } from "@/lib/text-size";

function current(): TextSize {
  const t = document.documentElement.dataset.text;
  return t === "large" || t === "larger" ? t : "normal";
}
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Applies a size to <html> and remembers it on this device. */
function choose(next: TextSize) {
  if (next === "normal") delete document.documentElement.dataset.text;
  else document.documentElement.dataset.text = next;
  try {
    localStorage.setItem(TEXT_SIZE_KEY, next);
  } catch {
    // Private mode: the size still applies until the tab closes.
  }
  listeners.forEach((fn) => fn());
}

/** Normal / Large / Larger for the whole app, on this device. */
export function TextSizeControl() {
  // The server can't know this device's choice; read it from <html> once in the browser.
  const size = useSyncExternalStore(subscribe, current, () => "normal" as TextSize);

  return (
    <div className="textSize">
      <span>Text size</span>
      <div className="segments" role="group" aria-label="Text size">
        {TEXT_SIZES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={size === s.id}
            onClick={() => choose(s.id)}
            className={`textSize-${s.id}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <small>Applies on this device.</small>
    </div>
  );
}
