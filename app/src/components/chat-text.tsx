import type { ReactNode } from "react";

const BULLET = /^•\s+(.*)$/;

/**
 * Shows a chat message with its structure intact: paragraphs stay paragraphs, and lines that
 * start with "• " become a tidy list whose wrapped lines line up under the text, not the bullet.
 */
export function ChatText({ text, className = "" }: { text: string; className?: string }) {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  let key = 0;

  const flushList = () => {
    if (items.length === 0) return;
    blocks.push(
      <ul key={key++} className="my-1.5 space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden="true" className="select-none opacity-70">•</span>
            <span className="min-w-0 flex-1">{item}</span>
          </li>
        ))}
      </ul>,
    );
    items = [];
  };

  for (const line of text.split("\n")) {
    const m = BULLET.exec(line);
    if (m) {
      items.push(m[1]);
      continue;
    }
    flushList();
    if (line.trim() === "") continue;
    blocks.push(
      <p key={key++} className="whitespace-pre-wrap [&:not(:first-child)]:mt-2">
        {line}
      </p>,
    );
  }
  flushList();

  return <div className={className}>{blocks}</div>;
}
