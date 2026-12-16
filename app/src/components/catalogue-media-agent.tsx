"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ImagePlus, Mic, Sparkles } from "lucide-react";

export function CatalogueMediaAgent() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatus(null);
    const form = e.currentTarget;
    const data = new FormData(form);

    try {
      const res = await fetch("/api/agents/catalogue-ingest", {
        method: "POST",
        body: data,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not process media batch.");
      } else {
        setStatus(
          `Staged ${json.itemCount} product(s) as an Action Card on your Dashboard for 1-click publish!`,
        );
        form.reset();
        router.refresh();
      }
    } catch {
      setError("Network error while uploading batch.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="agentBanner" aria-label="Photo and voice agent">
      <div className="agentBannerTop">
        <div>
          <h2>
            <Sparkles size={20} fill="currentColor" />
            Photo &amp; voice agent
          </h2>
          <p className="agentSub">
            Turn product photos and a voice note into a batch of editable listings.
          </p>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="btn btn-primary agentStartBtn"
          >
            {open ? "Close batch" : "Start a batch"}
            <ArrowRight size={15} />
          </button>
        </div>
        <img src="/camera.webp" alt="" className="cameraArt" />
      </div>

      {open && (
        <form
          onSubmit={onSubmit}
          className="mt-5 flex flex-col gap-3 rounded-[14px] border border-[#dfe3ff] bg-surface/95 p-4 backdrop-blur-xs"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-ink">
              <span className="inline-flex items-center gap-1.5">
                <ImagePlus size={14} className="text-accent" />
                Product photos (max 15)
              </span>
              <input
                type="file"
                name="images"
                accept="image/jpeg,image/png,image/webp"
                multiple
                required
                className="input text-xs"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-ink">
              <span className="inline-flex items-center gap-1.5">
                <Mic size={14} className="text-accent" />
                Optional voice note (.ogg, .mp3, .m4a)
              </span>
              <input
                type="file"
                name="audio"
                accept="audio/*"
                className="input text-xs"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink">
            <span>Quick note (prices, MOQ, stock)</span>
            <textarea
              name="note"
              rows={2}
              placeholder="e.g. First 3 are Ankara wraps at 15000 MOQ 6, rest are denim jackets at 18000 MOQ 5, 20 pcs each"
              className="input text-sm"
            />
          </label>

          {error && <p className="text-xs font-medium text-status-attention-fg">{error}</p>}
          {status && <p className="text-xs font-medium text-status-done-fg">{status}</p>}

          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
              <Sparkles size={13} />
              {busy ? "Analyzing photos..." : "Stage products with AI"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
