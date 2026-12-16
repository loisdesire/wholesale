"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  ChevronRight,
  Clock3,
  CreditCard,
  LogOut,
  MessageCircle,
  Monitor,
  Plug,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { signOutAction } from "@/app/(app)/actions";
import type { SlaOverrides, SlaThresholds } from "@/lib/ops-config";
import { WebChatLinkCard } from "./web-chat-link-card";
import { McpKeyCard } from "./mcp-key-card";
import { CustomerMessagesForm } from "./customer-messages-form";
import { SlaSettingsForm } from "./settings-form";

type TabName =
  | "Profile"
  | "Business"
  | "Integrations"
  | "AI assistant"
  | "Alerts"
  | "Thresholds"
  | "Security"
  | "Billing";

const TABS: { name: TabName; icon: LucideIcon; href?: string }[] = [
  { name: "Profile", icon: UserRound },
  { name: "Business", icon: Store },
  { name: "Integrations", icon: Plug },
  { name: "AI assistant", icon: Sparkles },
  { name: "Alerts", icon: Bell },
  { name: "Thresholds", icon: Clock3 },
  { name: "Security", icon: ShieldCheck },
  { name: "Billing", icon: CreditCard, href: "/billing" },
];

export function SettingsTabs({
  initialTab,
  userName,
  userEmail,
  userRole,
  orgName,
  chatPath,
  currentSlug,
  whatsappConnected,
  telegramBotUsername,
  hasMcpKey,
  notifyOnShip,
  aiAutoReply,
  paymentInstructions,
  slaOverrides,
  slaDefaults,
}: {
  initialTab?: string;
  userName: string;
  userEmail: string;
  userRole: string;
  orgName: string;
  chatPath: string;
  currentSlug: string;
  whatsappConnected: boolean;
  telegramBotUsername: string | null;
  hasMcpKey: boolean;
  notifyOnShip: boolean;
  aiAutoReply: boolean;
  paymentInstructions: string;
  slaOverrides: SlaOverrides;
  slaDefaults: SlaThresholds;
}) {
  const validTab = TABS.find((t) => !t.href && t.name.toLowerCase() === initialTab?.toLowerCase())?.name;
  const [tab, setTab] = useState<TabName>(validTab ?? "Profile");

  return (
    <div className="preferences">
      <div className="prefNav">
        {TABS.map(({ name, icon: Icon, href }) =>
          href ? (
            <Link key={name} href={href}>
              <Icon size={18} />
              {name}
              <ArrowUpRight size={15} />
            </Link>
          ) : (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              <Icon size={18} />
              {name}
            </button>
          ),
        )}
      </div>

      <section className="card padded prefPanel">
        <h2>{tab}</h2>

        {tab === "Profile" && (
          <div style={{ display: "grid", gap: 20 }}>
            <div className="prefRow">
              <Avatar name={userName || userEmail} />
              <strong>
                {userName || "Account owner"}
                <small>{userRole === "OWNER" ? "Owner" : userRole}</small>
              </strong>
            </div>
            <label>
              Display name
              <input type="text" value={userName} readOnly disabled />
            </label>
            <label>
              Contact email
              <input type="email" value={userEmail} readOnly disabled />
            </label>
            <small>Profile details are tied to your workspace sign-in.</small>
          </div>
        )}

        {tab === "Business" && (
          <div style={{ display: "grid", gap: 20 }}>
            <label>
              Business name
              <input type="text" value={orgName} readOnly disabled />
            </label>
            <small>Currency: Nigerian naira (NGN)</small>
            <WebChatLinkCard chatPath={chatPath} currentSlug={currentSlug} />
          </div>
        )}

        {tab === "Integrations" && (
          <div>
            <p style={{ marginBottom: 16 }}>
              Connected messaging channels and external AI tools for this workspace.
            </p>

            <div className="integration">
              <div className="prefRow">
                <span className="bubble">
                  <MessageCircle size={20} />
                </span>
                <div>
                  <strong>WhatsApp</strong>
                  <small>Customer messages and team replies</small>
                </div>
              </div>
              <span className={"status " + (whatsappConnected ? "" : "offline")}>
                <i />
                {whatsappConnected ? "Connected" : "Not connected"}
              </span>
            </div>

            <div className="integration">
              <div className="prefRow">
                <span className="bubble b1">
                  <Send size={20} />
                </span>
                <div>
                  <strong>Telegram</strong>
                  <small>
                    {telegramBotUsername
                      ? `Connected as @${telegramBotUsername}`
                      : "Telegram bot channel for customer enquiries"}
                  </small>
                </div>
              </div>
              <span className={"status " + (telegramBotUsername ? "" : "offline")}>
                <i />
                {telegramBotUsername ? "Connected" : "Not connected"}
              </span>
            </div>

            <McpKeyCard hasKey={hasMcpKey} />
          </div>
        )}

        {tab === "AI assistant" && (
          <CustomerMessagesForm
            notifyOnShip={notifyOnShip}
            aiAutoReply={aiAutoReply}
            paymentInstructions={paymentInstructions}
          />
        )}

        {tab === "Alerts" && (
          <div style={{ display: "grid", gap: 16 }}>
            <p>
              In-app notifications are enabled for assignments, payments, and return updates. Shipment alerts to
              customers are configured under AI assistant.
            </p>
            <Link href="/notifications" className="prefRow">
              <Bell size={20} />
              <b>
                Open notifications feed
                <small>Review unread activity, filter by topic, or mark items read.</small>
              </b>
              <ChevronRight size={18} />
            </Link>
            <button type="button" className="prefRow" onClick={() => setTab("AI assistant")}>
              <Sparkles size={20} />
              <b>
                Customer shipping notifications
                <small>{notifyOnShip ? "Currently enabled on shipment" : "Currently off"}</small>
              </b>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {tab === "Thresholds" && <SlaSettingsForm overrides={slaOverrides} defaults={slaDefaults} />}

        {tab === "Security" && (
          <div>
            <div className="prefRow">
              <Monitor size={20} />
              <b>
                This device
                <small>Current signed-in session ({userEmail})</small>
              </b>
            </div>
            <form action={signOutAction}>
              <button type="submit" className="prefRow">
                <LogOut size={20} />
                <b>
                  Sign out
                  <small>End your current session on this device.</small>
                </b>
                <ChevronRight size={18} />
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
