"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { demoLoginAction, loginAction } from "./actions";

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [reveal, setReveal] = useState(false);
  const [demoPending, startDemoTransition] = useTransition();
  const { state, pending, formProps } = useSubmitAction(loginAction, {
    error: null,
  });

  return (
    <form {...formProps} className="accessInputs">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      <label htmlFor="email">
        Email address
        <span className="sampleField">
          <Mail />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@yourshop.com"
            required
          />
        </span>
      </label>

      <label htmlFor="password">
        Password
        <span className="sampleField">
          <LockKeyhole />
          <input
            id="password"
            name="password"
            type={reveal ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            required
          />
          <button
            type="button"
            aria-label={reveal ? "Hide password" : "Show password"}
            onClick={() => setReveal((v) => !v)}
          >
            {reveal ? <EyeOff /> : <Eye />}
          </button>
        </span>
      </label>

      {state.error && (
        <p
          role="alert"
          className="rounded-[10px] bg-status-attention-bg px-3.5 py-2.5 text-[13.5px] font-medium text-status-attention-fg"
        >
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || demoPending}
        className="accessSubmitBtn"
      >
        <span>{pending ? "Signing in..." : "Sign in"}</span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <div className="relative flex items-center">
        <span className="flex-1 border-t border-[#e5e7ee]" />
        <span className="px-2.5 text-xs text-[#697184]">or</span>
        <span className="flex-1 border-t border-[#e5e7ee]" />
      </div>

      <button
        type="button"
        disabled={pending || demoPending}
        onClick={() =>
          startDemoTransition(() => {
            void demoLoginAction(callbackUrl);
          })
        }
        className="accessDemoBtn"
      >
        {demoPending ? "Entering..." : "Enter Adaeze Wholesale (Free Test Entry)"}
      </button>
    </form>
  );
}
