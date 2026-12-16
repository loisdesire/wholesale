"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { channelLabel } from "@/lib/channel-labels";
import { formatRelativeTime } from "@/lib/format";

export type InboxSidebarItem = {
  id: string;
  customerName: string;
  customerPhone: string;
  channel: string;
  status: string;
  aiPaused: boolean;
  lastMessageAt: string;
  lastMessageSender: string | null;
  lastMessageBody: string | null;
  lastMessageFailed: boolean;
  orderRefs: string[];
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "needs-reply", label: "Needs reply" },
  { key: "ai-paused", label: "AI paused" },
  { key: "resolved", label: "Resolved" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

function statusPill(item: InboxSidebarItem) {
  if (item.status === "RESOLVED") {
    return { label: "Resolved", cls: "bg-status-done-bg text-status-done-fg" };
  }
  if (item.aiPaused) {
    return { label: "AI paused", cls: "bg-status-progress-bg text-status-progress-fg" };
  }
  if (item.status === "AWAITING_STAFF" || item.status === "NEW") {
    return { label: "Awaiting staff", cls: "bg-status-attention-bg text-status-attention-fg" };
  }
  return { label: "AI handling", cls: "bg-accent-soft text-accent" };
}

export function InboxSidebar({
  conversations,
  openCount,
}: {
  conversations: InboxSidebarItem[];
  openCount: number;
}) {
  const params = useParams<{ id?: string }>();
  const activeId = typeof params?.id === "string" ? params.id : null;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === "needs-reply" && c.status !== "NEW" && c.status !== "AWAITING_STAFF") return false;
      if (filter === "ai-paused" && !c.aiPaused) return false;
      if (filter === "resolved" && c.status !== "RESOLVED") return false;
      if (!q) return true;
      return (
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.orderRefs.some((ref) => ref.toLowerCase().includes(q)) ||
        (c.lastMessageBody?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [conversations, filter, query]);

  return (
    <aside
      className={`${
        activeId ? "hidden lg:flex" : "flex"
      } w-full shrink-0 flex-col border-r border-line bg-surface lg:w-[340px] xl:w-[360px]`}
    >
      <div className="flex flex-col gap-3 border-b border-line px-4 py-4">
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">Inbox</h1>
          <span className="font-tabular text-xs font-medium text-text-muted">{openCount} open</span>
        </div>

        <div className="relative">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search buyers, SKUs, or orders..."
            aria-label="Search conversations"
            className="w-full rounded-xl border border-line bg-paper/60 py-2 pl-9 pr-3 text-sm text-ink placeholder:text-text-muted focus:border-accent focus:bg-surface focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter conversations">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-accent-soft text-accent ring-1 ring-inset ring-accent/25"
                    : "bg-paper text-text-muted hover:bg-paper/80 hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-line">
        {filtered.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-text-muted">
            {query || filter !== "all" ? "No matching conversations." : "No conversations yet."}
          </p>
        ) : (
          filtered.map((c, index) => {
            const isActive = activeId ? c.id === activeId : index === 0;
            const pill = statusPill(c);
            const waiting = c.status === "AWAITING_STAFF" || c.status === "NEW";
            return (
              <Link
                key={c.id}
                href={`/inbox/${c.id}`}
                className={`relative flex items-start gap-3 px-4 py-3.5 transition-colors ${
                  isActive
                    ? "bg-accent-soft/75 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-accent"
                    : "hover:bg-paper/70"
                }`}
              >
                <span className="relative mt-0.5 shrink-0">
                  <Avatar name={c.customerName} />
                  {waiting && (
                    <span
                      aria-label="Waiting on a reply"
                      className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent"
                    />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm text-ink ${waiting ? "font-semibold" : "font-medium"}`}>
                      {c.customerName}
                    </span>
                    <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>
                      {pill.label}
                    </span>
                  </div>

                  <p className="mt-0.5 text-xs text-text-muted">
                    {channelLabel(c.channel)} · {formatRelativeTime(new Date(c.lastMessageAt))}
                  </p>

                  <p className={`mt-1 truncate text-[13px] ${waiting ? "text-ink" : "text-text-muted"}`}>
                    {c.lastMessageBody ? (
                      <>
                        {c.lastMessageSender === "AI" && (
                          <span className="mr-1 font-medium text-accent">AI:</span>
                        )}
                        {c.lastMessageSender === "STAFF" && (
                          <span className="mr-1 font-medium text-ink">You:</span>
                        )}
                        {c.lastMessageBody}
                      </>
                    ) : (
                      <span className="italic">No messages yet</span>
                    )}
                  </p>

                  {c.lastMessageFailed && c.status !== "RESOLVED" && (
                    <span className="mt-1 inline-block rounded bg-status-attention-bg px-1.5 py-0.5 text-[10px] font-semibold text-status-attention-fg">
                      Not delivered
                    </span>
                  )}
                </div>
              </Link>
            );
          })
        )}
      </div>
    </aside>
  );
}
