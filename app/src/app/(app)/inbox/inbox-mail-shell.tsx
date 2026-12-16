"use client";

import { useParams } from "next/navigation";

export function InboxMailShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id?: string }>();
  const reading = typeof params?.id === "string" && params.id.length > 0;

  return <div className={`card mail ${reading ? "reading" : ""}`}>{children}</div>;
}
