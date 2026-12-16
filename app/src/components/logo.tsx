import { BRAND_NAME } from "@/lib/brand";

// The mark: a chat bubble whose content is a tick — a message that became a done thing.
export function LogoMark({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" fill="none" className={className} aria-hidden="true">
      <path
        fill="var(--blue, var(--accent, #304fff))"
        d="M2 9Q2 3 8 3H26Q32 3 32 9V22Q32 28 26 28H14L7 33V28Q2 27 2 22Z"
      />
      <path
        stroke="#deff5c"
        strokeWidth="3.4"
        d="m10 15 5 5 9-10"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={30} />
      <span
        className={`text-[21px] font-[750] tracking-[-0.055em] ${tone === "light" ? "text-white" : "text-[#141927]"}`}
      >
        {BRAND_NAME}
      </span>
    </span>
  );
}
