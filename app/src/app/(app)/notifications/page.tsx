import { auth } from "@/lib/auth";
import { listNotifications } from "@/lib/notifications";
import "@/components/dispatch/preferences/preferences.css";
import { NotificationsView, type SerializedNotification } from "./notifications-view";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const rawNotifications = await listNotifications(organizationId, session!.user.id, 100);

  // Dates are serialised for the client component.
  const initialNotifications: SerializedNotification[] = rawNotifications.map((n) => ({
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    href: n.href,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
  }));

  return (
    <NotificationsView
      initialNotifications={initialNotifications}
      isOwner={session!.user.role === "OWNER"}
    />
  );
}
