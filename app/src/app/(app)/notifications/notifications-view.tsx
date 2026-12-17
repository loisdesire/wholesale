"use client";

import { useState, useMemo, useTransition } from "react";
import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { markAllNotificationsReadAction, markNotificationsReadAction } from "../operations/actions";
import {
  AlertTriangle,
  Check,
  MessageCircle,
  RotateCcw,
  Search,
  Settings2,
  ShoppingBag,
  UserPlus,
  Wallet,
} from "lucide-react";

export type SerializedNotification = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

type FilterMode = "All" | "Unread";
type TopicFilter = "All activity" | "Money" | "Returns" | "Assigned" | "General";

function matchesTopic(n: SerializedNotification, topic: TopicFilter): boolean {
  if (topic === "All activity") return true;
  const k = n.kind.toUpperCase();
  const t = n.title.toLowerCase();
  const isMoney = k === "REFUND_DUE" || k === "PAYMENT_VERIFIED" || t.includes("refund") || t.includes("payment");
  const isReturn = k.startsWith("RETURN") || t.includes("return");
  const isAssigned = k === "ASSIGNED" || t.includes("assign");

  if (topic === "Money") return isMoney;
  if (topic === "Returns") return isReturn;
  if (topic === "Assigned") return isAssigned;
  return !isMoney && !isReturn && !isAssigned;
}

export function NotificationsView({
  initialNotifications,
  isOwner = false,
}: {
  initialNotifications: SerializedNotification[];
  isOwner?: boolean;
}) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [filter, setFilter] = useState<FilterMode>("All");
  const [topic, setTopic] = useState<TopicFilter>("All activity");
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();
  const [markingIds, setMarkingIds] = useState<Set<string>>(new Set());
  const [nowTimestamp] = useState(() => Date.now());

  const unreadCount = useMemo(() => notifications.filter((n) => !n.readAt).length, [notifications]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === "Unread" && n.readAt) return false;
      if (!matchesTopic(n, topic)) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesTitle = n.title.toLowerCase().includes(q);
        const matchesBody = n.body ? n.body.toLowerCase().includes(q) : false;
        const matchesKind = n.kind.toLowerCase().includes(q);
        return matchesTitle || matchesBody || matchesKind;
      }

      return true;
    });
  }, [notifications, filter, topic, search]);

  const dayGroups = useMemo(() => {
    const startOfToday = new Date(nowTimestamp);
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const yesterdayMs = todayMs - 24 * 60 * 60 * 1000;

    const groups: { label: string; items: SerializedNotification[] }[] = [
      { label: "Today", items: [] },
      { label: "Yesterday", items: [] },
      { label: "Earlier", items: [] },
    ];

    for (const n of filteredNotifications) {
      const ts = new Date(n.createdAt).getTime();
      if (ts >= todayMs) groups[0].items.push(n);
      else if (ts >= yesterdayMs) groups[1].items.push(n);
      else groups[2].items.push(n);
    }

    return groups.filter((g) => g.items.length > 0);
  }, [filteredNotifications, nowTimestamp]);

  const handleMarkAllRead = () => {
    startTransition(async () => {
      await markAllNotificationsReadAction();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    });
  };

  const handleMarkSingleRead = (id: string) => {
    setMarkingIds((prev) => new Set(prev).add(id));
    startTransition(async () => {
      await markNotificationsReadAction([id]);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)),
      );
      setMarkingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    });
  };

  // One icon and colour per kind of notification, so a glance tells them apart.
  function getKindMeta(n: SerializedNotification) {
    const k = n.kind.toUpperCase();
    const t = n.title.toLowerCase();
    if (k === "REFUND_DUE" || k.startsWith("PAYMENT") || k === "AMOUNT_MISMATCH" || t.includes("refund") || t.includes("payment"))
      return { Icon: Wallet, tone: "nMoney" };
    if (k.startsWith("RETURN") || k === "CANCELLATION" || t.includes("return")) return { Icon: RotateCcw, tone: "nReturn" };
    if (k === "ASSIGNED" || t.includes("assign")) return { Icon: UserPlus, tone: "nTeam" };
    if (k.startsWith("ORDER") || t.includes("order")) return { Icon: ShoppingBag, tone: "nOrder" };
    if (k.includes("REPLY") || t.includes("reply") || t.includes("answer") || t.includes("message") || t.includes("ai "))
      return { Icon: MessageCircle, tone: "nChat" };
    return { Icon: AlertTriangle, tone: "nAlert" };
  }

  function getRelativeTime(dateStr: string) {
    const diff = nowTimestamp - new Date(dateStr).getTime();
    const mins = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} min ago`;
    if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return formatDateTime(new Date(dateStr)).split(",")[0];
  }

  return (
    <div className="noticePage">
      {/* Title with a small settings icon; the unread count lives on the Unread chip. */}
      <div className="between heading noticeHead">
        <h1>Notifications</h1>
        {isOwner && (
          <Link
            href="/operations/settings?tab=Alerts"
            className="btn noticeGear"
            aria-label="Notification preferences"
            title="Notification preferences"
          >
            <Settings2 size={18} />
          </Link>
        )}
      </div>

      <div className="card feed">
        <div className="feedTop">
          <div className="feedControls">
            <label className="find">
              <Search size={15} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notifications"
                aria-label="Search notifications"
              />
            </label>
            <select
              aria-label="Notification category"
              value={topic}
              onChange={(e) => setTopic(e.target.value as TopicFilter)}
            >
              {(["All activity", "Money", "Returns", "Assigned", "General"] as TopicFilter[]).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="feedChips">
            <div className="segments">
              {(["All", "Unread"] as FilterMode[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={filter === s}
                  onClick={() => setFilter(s)}
                >
                  {s}
                  {s === "Unread" && unreadCount > 0 && <em>{unreadCount}</em>}
                </button>
              ))}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="link markAll"
                disabled={isPending}
                onClick={handleMarkAllRead}
              >
                Mark all read
              </button>
            )}
          </div>
        </div>

        {dayGroups.map((group) => (
          <div key={group.label}>
            {/* A day label only helps when there's more than one day to tell apart. */}
            {dayGroups.length > 1 && <h4>{group.label}</h4>}
            {group.items.map((n) => {
              const { Icon, tone } = getKindMeta(n);
              const unread = !n.readAt;
              const content = (
                <>
                  <span className={"noticeIcon " + tone} aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <span>
                    <strong>{n.title}</strong>
                    {n.body && <small>{n.body}</small>}
                  </span>
                  <small>{getRelativeTime(n.createdAt)}</small>
                </>
              );

              return (
                <div key={n.id} className={"notice " + (unread ? "fresh" : "")}>
                  {n.href ? (
                    <Link href={n.href} onClick={() => unread && handleMarkSingleRead(n.id)}>
                      {content}
                    </Link>
                  ) : (
                    <div>{content}</div>
                  )}
                  {unread && (
                    <button
                      type="button"
                      className="markOne"
                      disabled={markingIds.has(n.id)}
                      onClick={() => handleMarkSingleRead(n.id)}
                      aria-label="Mark as read"
                      title="Mark as read"
                    >
                      <Check size={18} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}

        {!filteredNotifications.length && (
          <p className="empty">
            {notifications.length === 0 ? "Nothing yet." : "No matching notifications."}
            {(search || filter !== "All" || topic !== "All activity") && (
              <>
                {" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setSearch("");
                    setFilter("All");
                    setTopic("All activity");
                  }}
                >
                  Clear filters
                </button>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
