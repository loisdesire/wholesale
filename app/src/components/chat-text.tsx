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

  // "[Replying to: X]" at the start is what the customer swiped to reply to: shown as a quote.
  const reply = /^\[Replying to: ([^\]]*)\]\n?/.exec(text);
  if (reply) {
    blocks.push(
      <span key={key++} className="mb-1.5 block rounded-md border-l-[3px] border-current bg-black/5 px-2.5 py-1.5 text-[13px] opacity-80 line-clamp-2">
        {reply[1].trim()}
      </span>,
    );
    text = text.slice(reply[0].length);
  }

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
