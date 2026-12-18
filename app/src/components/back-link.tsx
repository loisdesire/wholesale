"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

const KEY = "dx-moved";

/** Notes that the user has moved between pages inside the app in this tab. */
export function NavHistoryTracker() {
  const pathname = usePathname();
  useEffect(() => {
    try {
      const first = sessionStorage.getItem("dx-first-path");
      if (!first) sessionStorage.setItem("dx-first-path", pathname);
      else if (first !== pathname) sessionStorage.setItem(KEY, "1");
    } catch {}
  }, [pathname]);
  return null;
}

/**
 * Back goes to the page the user actually came from. Only when there is no earlier page in the
 * app (opened from a link or a new tab) does it fall back to `href`.
 */
export function BackLink({ href, className, children, ...rest }: { href: string; className?: string; children: ReactNode; "aria-label"?: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      className={className}
      {...rest}
      onClick={(e) => {
        let moved = false;
        try {
          moved = sessionStorage.getItem(KEY) === "1";
        } catch {}
        if (moved && window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
    >
      {children}
    </Link>
  );
}
