import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isAllowedImageType } from "@/lib/images";
import { stageCatalogueFromMedia } from "@/lib/agents/catalogue-ingestor";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const form = await req.formData();
    const noteText = String(form.get("note") ?? "").trim() || undefined;
    const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) {
      return NextResponse.json({ error: "Upload at least one product photo." }, { status: 400 });
    }
    if (files.length > 15) {
      return NextResponse.json({ error: "Maximum 15 photos per batch." }, { status: 400 });
    }

    const images: Array<{ mimeType: string; base64: string; filename?: string }> = [];
    for (const file of files) {
      if (!isAllowedImageType(file.type)) {
        return NextResponse.json({ error: `Unsupported image format: ${file.type}` }, { status: 400 });
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: `${file.name} exceeds 5 MB limit.` }, { status: 400 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      images.push({ mimeType: file.type, base64: buf.toString("base64"), filename: file.name });
    }

    const audioFile = form.get("audio");
    let audio: { mimeType: string; bytes: Buffer; filename: string } | undefined;
    if (audioFile instanceof File && audioFile.size > 0) {
      if (audioFile.size > MAX_AUDIO_BYTES) {
        return NextResponse.json({ error: "Voice note exceeds 10 MB limit." }, { status: 400 });
      }
      audio = {
        mimeType: audioFile.type || "audio/ogg",
        bytes: Buffer.from(await audioFile.arrayBuffer()),
        filename: audioFile.name || "voice.ogg",
      };
    }

    const result = await stageCatalogueFromMedia({
      organizationId: session.user.organizationId,
      images,
      noteText,
      audio,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Catalogue ingest error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process media batch." },
      { status: 500 },
    );
  }
}
