"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageCircle, Plus, X } from "lucide-react";
import { Avatar } from "@/components/avatar";

export type NewChatCustomerItem = {
  id: string;
  name: string;
  phone: string;
  conversationId: string | null;
};

export function NewChatDrawer({ customers }: { customers: NewChatCustomerItem[] }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  return (
    <>
      <button type="button" className="btn primary" onClick={() => setOpen(true)}>
        <Plus />
        New chat
      </button>

      {open && (
        <dialog
          className="drawer"
          ref={dialogRef}
          onCancel={() => setOpen(false)}
          onClick={(e) => {
            if (
              e.target === dialogRef.current &&
              e.clientX < dialogRef.current.getBoundingClientRect().left
            ) {
              setOpen(false);
            }
          }}
        >
          <div className="between">
            <h2>New chat</h2>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)}>
              <X />
            </button>
          </div>

          {customers.length === 0 ? (
            <p className="empty">No customers yet.</p>
          ) : (
            customers.map((c) =>
              c.conversationId ? (
                <Link
                  key={c.id}
                  href={`/inbox/${c.conversationId}`}
                  className="simple"
                  onClick={() => setOpen(false)}
                >
                  <span className="buyer">
                    <Avatar name={c.name} />
                    <span>
                      <b>{c.name}</b>
                      <small>{c.phone}</small>
                    </span>
                  </span>
                  <MessageCircle />
                </Link>
              ) : (
                <button
                  key={c.id}
                  type="button"
                  disabled
                  className="simple"
                  title="Conversations open when a customer messages your connected channel"
                >
                  <span className="buyer">
                    <Avatar name={c.name} />
                    <span>
                      <b>{c.name}</b>
                      <small>{c.phone} · No chat yet</small>
                    </span>
                  </span>
                  <MessageCircle />
                </button>
              ),
            )
          )}
        </dialog>
      )}
    </>
  );
}
