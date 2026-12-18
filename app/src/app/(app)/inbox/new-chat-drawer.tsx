"use client";

import { contactLabel } from "@/lib/contact-label";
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

export function NewChatDrawer({
  customers,
  compact = false,
}: {
  customers: NewChatCustomerItem[];
  compact?: boolean;
}) {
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
      {compact ? (
        <button
          type="button"
          className="newChatIcon"
          aria-label="New chat"
          title="New chat"
          onClick={() => setOpen(true)}
        >
          <Plus size={18} />
        </button>
      ) : (
        <button type="button" className="btn primary" onClick={() => setOpen(true)}>
          <Plus />
          New chat
        </button>
      )}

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
                      <small>{contactLabel(c.phone)}</small>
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
                      <small>{contactLabel(c.phone)}, no chat yet</small>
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
