"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Store, UserRound } from "lucide-react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { signupAction } from "./actions";

export function SignupForm() {
  const [reveal, setReveal] = useState(false);
  const { state, pending, formProps } = useSubmitAction(signupAction, { error: null });

  return (
    <div className="accessInputs">
      <form {...formProps} className="grid gap-[16px]">
        <label htmlFor="businessName">
          Business name
          <span className="sampleField">
            <Store />
            <input id="businessName" name="businessName" autoComplete="organization" placeholder="Adaeze Fabrics" required />
          </span>
        </label>

        <label htmlFor="name">
          Your name
          <span className="sampleField">
            <UserRound />
            <input id="name" name="name" autoComplete="name" placeholder="Adaeze Okafor" required />
          </span>
        </label>

        <label htmlFor="email">
          Email address
          <span className="sampleField">
            <Mail />
            <input id="email" name="email" type="email" autoComplete="email" placeholder="you@yourshop.com" required />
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
              autoComplete="new-password"
              placeholder="At least 8 characters"
              minLength={8}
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
            className="rounded-[10px] bg-status-attention-bg px-3.5 py-2.5 text-[14px] font-medium text-status-attention-fg"
          >
            {state.error}
          </p>
        )}

        <button type="submit" disabled={pending} className="accessSubmitBtn">
          <span>{pending ? "Creating your account..." : "Create account"}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
