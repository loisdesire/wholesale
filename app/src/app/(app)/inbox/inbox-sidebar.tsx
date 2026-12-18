"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { formatRelativeTime } from "@/lib/format";

export type InboxSidebarItem = {
  id: string;
  customerName: string;
  customerPhone: string;
  channel: string;
  status: string;
  aiPaused: boolean;
  assignedToId: string | null;
  lastMessageAt: string;
  lastMessageSender: string | null;
  lastMessageBody: string | null;
  lastMessageFailed: boolean;
  orderRefs: string[];
};

const FILTERS = ["All", "Needs reply", "Mine", "AI paused", "Resolved"] as const;
type FilterName = (typeof FILTERS)[number];

export function InboxSidebar({
  conversations,
  currentUserId,
  newChat,
}: {
  conversations: InboxSidebarItem[];
  currentUserId: string;
  newChat?: React.ReactNode;
}) {
  const params = useParams<{ id?: string }>();
  const activeId = typeof params?.id === "string" ? params.id : null;
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<FilterName>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((c) => {
      if (tab === "Needs reply" && c.status !== "NEW" && c.status !== "AWAITING_STAFF") return false;
      if (tab === "Mine" && c.assignedToId !== currentUserId) return false;
      if (tab === "AI paused" && !c.aiPaused) return false;
      if (tab === "Resolved" && c.status !== "RESOLVED") return false;
      if (!q) return true;
      return (
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.orderRefs.some((ref) => ref.toLowerCase().includes(q)) ||
        (c.lastMessageBody?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [conversations, tab, query, currentUserId]);

  return (
    <div className="threads">
      <div className="threadsTop">
        <label className="find">
          <Search size={16} />
          <input
            aria-label="Search conversations"
            placeholder="Search conversations"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {newChat}
      </div>

      <div className="segments" role="tablist" aria-label="Filter conversations">
        {FILTERS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      {!filtered.length && (
        <p className="empty">No results. Try another search or filter.</p>
      )}

      {filtered.map((x, index) => {
        const isActive = activeId ? x.id === activeId : index === 0;
        const waiting = x.status === "AWAITING_STAFF" || x.status === "NEW";
        const resolved = x.status === "RESOLVED";
        const senderPrefix =
          x.lastMessageSender === "AI"
            ? "AI: "
            : x.lastMessageSender === "STAFF"
              ? "You: "
              : "";

        return (
          <Link
            key={x.id}
            href={`/inbox/${x.id}`}
            className={`thread ${isActive ? "on" : ""}`}
          >
            <Avatar name={x.customerName} />
            <span className="threadText">
              <span className="threadLine">
                <b>{x.customerName}</b>
                <time dateTime={x.lastMessageAt} suppressHydrationWarning>{formatRelativeTime(new Date(x.lastMessageAt))}</time>
              </span>
              <span className="threadLine">
                <small>
                  {senderPrefix}
                  {x.lastMessageBody || "No messages yet"}
                </small>
                {waiting ? (
                  <em className="needsReply">Needs reply</em>
                ) : x.lastMessageFailed && !resolved ? (
                  <em className="threadFlag">Not delivered</em>
                ) : resolved ? (
                  <em className="threadFlag">Resolved</em>
                ) : null}
              </span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
