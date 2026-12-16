"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Camera,
  Check,
  ImagePlus,
  Mic,
  Sparkles,
  X,
} from "lucide-react";
import "../catalogue.css";

type PhotoItem = {
  file: File;
  url: string;
};

type IngestResult = {
  actionCardId: string;
  itemCount: number;
  transcript: string | null;
};

function photoOK(f: File | undefined): f is File {
  return Boolean(
    f &&
      ["image/jpeg", "image/png", "image/webp"].includes(f.type) &&
      f.size <= 5 * 1024 * 1024,
  );
}

export default function CatalogueBatchPage() {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<IngestResult | null>(null);

  useEffect(() => {
    return () => {
      for (const p of photos) URL.revokeObjectURL(p.url);
    };
  }, [photos]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  function addPhotos(fileList: File[]) {
    if (!fileList.length) return;
    if (fileList.length + photos.length > 15 || !fileList.every(photoOK)) {
      setError("Choose up to 15 JPG, PNG or WebP images, each 5 MB or smaller.");
      return;
    }
    setError("");
    setResult(null);
    setPhotos((prev) => [
      ...prev,
      ...fileList.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((_, i) => i !== index);
    });
  }

  function setAudio(f: File | undefined) {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      setError("Voice note exceeds 10 MB limit.");
      return;
    }
    setError("");
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioFile(f);
    setAudioUrl(URL.createObjectURL(f));
  }

  function clearAudio() {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioFile(null);
    setAudioUrl(null);
  }

  function resetBatch() {
    for (const p of photos) URL.revokeObjectURL(p.url);
    setPhotos([]);
    clearAudio();
    setNote("");
    setError("");
    setResult(null);
  }

  async function submitBatch() {
    if (!photos.length || busy) return;
    setBusy(true);
    setError("");

    const data = new FormData();
    for (const p of photos) {
      data.append("images", p.file);
    }
    if (audioFile) {
      data.append("audio", audioFile);
    }
    if (note.trim()) {
      data.append("note", note.trim());
    }

    try {
      const res = await fetch("/api/agents/catalogue-ingest", {
        method: "POST",
        body: data,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not process media batch.");
      } else {
        setResult(json as IngestResult);
      }
    } catch {
      setError("Network error while uploading batch.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="catalogue3">
      <Link href="/catalogue" className="orderBack">
        <ArrowLeft size={16} />
        Catalogue
      </Link>

      <div className="between heading">
        <div>
          <h1>Photo &amp; voice agent</h1>
          <p>
            {result
              ? "Your draft listings are staged for approval."
              : "Prepare up to 15 listings in one batch."}
          </p>
        </div>
        <span className="batchStep">Step {result ? 2 : 1} of 2</span>
      </div>

      <div className="importLayout">
        <div className="batchRows">
          <section className="card padded">
            <div className="between">
              <h2>
                <Camera size={20} />
                Product photos
              </h2>
              <small>{photos.length} / 15</small>
            </div>
            <label
              className="photoDrop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addPhotos([...e.dataTransfer.files]);
              }}
            >
              <ImagePlus size={22} />
              <strong>Drop photos here or click to browse</strong>
              <small>One item per photo · JPG, PNG or WebP (max 5 MB)</small>
              <input
                type="file"
                aria-label="Choose photos"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  addPhotos([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </label>
            <div className="photoStrip">
              {photos.map((p, i) => (
                <div key={i}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
                  <img className="goods" src={p.url} alt={p.file.name} />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label="Remove photo"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="card padded">
            <h2>
              <AudioLines size={20} />
              Voice or text note
            </h2>
            <p>
              Attach a voice note or type pricing, MOQ, and stock details. Audio is transcribed
              automatically.
            </p>
            <div className="voiceLine">
              <label className="btn">
                <Mic size={16} />
                Attach voice note
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => {
                    setAudio(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {audioUrl && (
                <>
                  <audio controls src={audioUrl} />
                  <button
                    type="button"
                    onClick={clearAudio}
                    aria-label="Remove voice note"
                    className="btn btn-sm"
                  >
                    <X size={16} />
                  </button>
                </>
              )}
            </div>
            <textarea
              className="input"
              rows={3}
              aria-label="Product details"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: ₦12,500 each, MOQ 5, 20 units per style"
            />
          </section>
        </div>

        <section className="card padded batchSide">
          <h2>
            <Sparkles size={20} />
            {result ? "Batch staged" : "Batch summary"}
          </h2>

          {result ? (
            <>
              <div className="between">
                <span>Products staged</span>
                <b>{result.itemCount}</b>
              </div>
              {result.transcript && (
                <p>
                  Transcript: &ldquo;{result.transcript}&rdquo;
                </p>
              )}
              <p>
                Review and publish your staged listings from the Action Card on your Dashboard.
              </p>
              <Link href="/dashboard" className="btn primary">
                <Check size={16} />
                Review on Dashboard
                <ArrowRight size={16} />
              </Link>
              <button type="button" className="link" onClick={resetBatch}>
                Start another batch
              </button>
            </>
          ) : (
            <>
              <div className="between">
                <span>Photos</span>
                <b>{photos.length}</b>
              </div>
              <div className="between">
                <span>Voice note</span>
                <b>{audioFile ? "Attached" : "None"}</b>
              </div>
              <p>
                Upload product photos and an optional voice or text note. AI will draft SKUs, names,
                and pricing for your approval.
              </p>
              <button
                type="button"
                disabled={!photos.length || busy}
                className="btn primary"
                onClick={submitBatch}
              >
                <Sparkles size={16} />
                {busy ? "Analyzing photos..." : `Stage ${photos.length || ""} products`}
                <ArrowRight size={16} />
              </button>
              <Link href="/catalogue" className="link">
                Discard batch
              </Link>
            </>
          )}

          {error && <p role="alert">{error}</p>}
        </section>
      </div>
    </div>
  );
}
