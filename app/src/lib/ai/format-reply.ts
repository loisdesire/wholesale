/**
 * Tidies an AI reply so it reads the same everywhere (WhatsApp, Telegram, the inbox).
 *
 * - List items always start with "• " (a real bullet shows on every chat app; a bare "-" or "*"
 *   shows as a stray dash or asterisk on Telegram).
 * - Markdown the chat apps would show as raw symbols (bold, headings) is removed.
 * - A blank line separates the lead-in, the bullets and the closing question.
 * - Runs of blank lines and trailing spaces are collapsed.
 */
const BULLET_LINE = /^\s*(?:[-*•–—]|\d+[.)])\s+(.*\S)\s*$/;

export function formatAIReply(raw: string): string {
  const cleaned = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");

  const out: string[] = [];
  let inList = false;
  for (const line of cleaned.split("\n")) {
    const m = BULLET_LINE.exec(line);
    if (m) {
      if (!inList && out.length > 0 && out[out.length - 1] !== "") out.push("");
      out.push(`• ${m[1]}`);
      inList = true;
      continue;
    }
    const text = line.trimEnd();
    if (inList && text.trim() !== "" && out[out.length - 1] !== "") out.push("");
    if (text.trim() === "") inList = false;
    out.push(text);
    if (text.trim() !== "") inList = false;
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
