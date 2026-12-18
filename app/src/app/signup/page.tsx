import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BRAND_NAME } from "@/lib/brand";
import { TRIAL_DAYS } from "@/lib/billing";
import { Logo } from "@/components/logo";
import { SignupForm } from "./signup-form";
import "../login/access.css";

export const metadata = { title: "Create your account" };

export default function SignupPage() {
  return (
    <div className="accessPage">
      <div className="accessLeft">
        <div className="accessTop">
          <Link href="/" aria-label={`${BRAND_NAME} home`}>
            <Logo />
          </Link>
          <Link href="/" className="accessBackLink">
            <ArrowLeft size={15} />
            Website
          </Link>
        </div>

        <div className="accessCopy">
          <h1>Start your free trial</h1>
          <p>{TRIAL_DAYS} days free. No card needed.</p>
          <SignupForm />
          <p className="accessSwitch">
            Already have an account? <Link href="/login">Sign in</Link>
          </p>
        </div>

        <small className="accessHint">
          <ShieldCheck size={17} />
          Private merchant workspace, encrypted session
        </small>
      </div>

      <div className="accessArt">
        {/* eslint-disable-next-line @next/next/no-img-element -- static illustration */}
        <img src="/access.webp" alt="" />
        <h2>
          Your shop.
          <br />
          One <span>secure space.</span>
        </h2>
        <p>
          From the first message to the last delivery,
          <br />
          keep your team on the same page.
        </p>
      </div>
    </div>
  );
}
