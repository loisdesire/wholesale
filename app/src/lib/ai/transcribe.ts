import OpenAI from "openai";
import { isAIConfigured } from "./engine";
import { tenantDb } from "@/lib/db";

/**
 * Transcribes voice notes and audio clips (e.g. Telegram / WhatsApp .ogg, .mp3, .m4a)
 * via OpenAI Whisper. Degrades gracefully if unconfigured or on network failure.
 */
export async function transcribeAudio(
  audioBytes: Buffer,
  filename = "voice.ogg",
  mimeType = "audio/ogg",
  organizationId?: string
): Promise<string | null> {
  if (!isAIConfigured()) return null;
  try {
    const client = new OpenAI();
    const file = await OpenAI.toFile(audioBytes, filename, { type: mimeType });
    const res = await client.audio.transcriptions.create({
      file,
      model: "whisper-1",
      prompt: organizationId ? await vocabulary(organizationId) : undefined,
    });
    const text = res.text?.trim();
    return text || null;
  } catch (err) {
    console.warn("Audio transcription failed:", err);
    return null;
  }
}

/**
 * The shop's own product names, so "ankara" or "adire" in a voice note is spelt the way the
 * catalogue spells it. Kept short: the transcriber only reads the last few hundred characters.
 */
async function vocabulary(organizationId: string): Promise<string | undefined> {
  const products = await tenantDb(organizationId).product.findMany({ where: { active: true }, select: { name: true }, distinct: ["name"], take: 60 });
  return products.map((p) => p.name).join(", ").slice(0, 700) || undefined;
}
