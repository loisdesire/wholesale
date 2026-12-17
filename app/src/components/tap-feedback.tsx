"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Instant response to a tap. Every page here is rendered on the server, so a tap on a link
 * shows nothing until the next page's data arrives (a few hundred ms from far away). This bar
 * starts the moment a link is pressed or a search form is sent, and stops when the URL changes.
 * It also registers a touchstart listener, which iOS Safari needs before it applies :active.
 */
const START_EVENT = "dispatch:tap-navigate";

/** Start the bar for a navigation made in code (router.push) rather than by a link. */
export function startTapBar() {
  window.dispatchEvent(new Event(START_EVENT));
}

export function TapFeedback() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const location = `${pathname}?${search}`;
  const [pending, setPending] = useState(false);
  const [pendingFrom, setPendingFrom] = useState(location);

  // The URL changed: the new page is here, so stop the bar (adjusting state during render).
  if (pendingFrom !== location) {
    setPendingFrom(location);
    setPending(false);
  }

  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });

    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname.startsWith("/api/")) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      // Wait until the click has bubbled: a row that used the tap to select itself marks it
      // (Link itself always calls preventDefault, so that can't be the signal).
      setTimeout(() => {
        if (!(e as MouseEvent & { dispatchNoNav?: boolean }).dispatchNoNav) setPending(true);
      }, 0);
    };
    const onSubmit = (e: SubmitEvent) => {
      // Only plain GET forms (search, filters) navigate. Server-action forms are POST or handled
      // in their own onSubmit (defaultPrevented), and show their own button state.
      const form = e.target as HTMLFormElement;
      if (e.defaultPrevented || form.method !== "get") return;
      if ((form.getAttribute("action") ?? "").startsWith("javascript:")) return;
      setPending(true);
    };

    // Capture phase: Next's <Link> calls preventDefault in its own handler, before a bubbling listener runs.
    const onStart = () => setPending(true);
    window.addEventListener(START_EVENT, onStart);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("touchstart", noop);
      window.removeEventListener(START_EVENT, onStart);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
    };
  }, []);

  // A navigation that never lands (error, same page) must not leave the bar running forever.
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(false), 12000);
    return () => clearTimeout(t);
  }, [pending]);

  return <div className="tapBar" data-active={pending ? "" : undefined} aria-hidden="true" />;
}
