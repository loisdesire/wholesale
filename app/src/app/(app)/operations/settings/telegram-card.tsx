"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { connectTelegramAction, disconnectTelegramAction } from "./actions";

export function TelegramCard({ username }: { username: string | null }) {
  const [open, setOpen] = useState(false);
  const connect = useSubmitAction(connectTelegramAction, { error: null });
  const disconnect = useSubmitAction(disconnectTelegramAction, { error: null });

  return (
    <div className="integration">
      <div className="prefRow">
        <span className="bubble b1">
          <Send size={20} />
        </span>
        <div>
          <strong>Telegram</strong>
          <small>{username ? `Connected as @${username}` : "Customers chat with your shop's bot"}</small>
        </div>
        {username ? (
          <form {...disconnect.formProps}>
            <button type="submit" className="action" disabled={disconnect.pending}>
              {disconnect.pending ? "Disconnecting..." : "Disconnect"}
            </button>
          </form>
        ) : (
          !open && (
            <button type="button" className="action" onClick={() => setOpen(true)}>
              Connect
            </button>
          )
        )}
      </div>

      <span className={"status " + (username ? "" : "offline")}>{username ? "Connected" : "Not connected"}</span>

      {!username && open && (
        <form {...connect.formProps} className="tgConnect">
          <ol>
            <li>
              In Telegram, open <b>@BotFather</b> and send <code>/newbot</code>.
            </li>
            <li>Pick a name, then copy the token it sends you.</li>
            <li>Paste it here.</li>
          </ol>
          <input
            name="token"
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="123456789:AA..."
            aria-label="Bot token"
          />
          {connect.state.error && <p role="alert">{connect.state.error}</p>}
          <div className="tools">
            <button type="submit" className="btn primary btn-sm" disabled={connect.pending}>
              {connect.pending ? "Connecting..." : "Connect bot"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {disconnect.state.error && <p role="alert">{disconnect.state.error}</p>}
    </div>
  );
}
