import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BRAND_NAME } from "@/lib/brand";
import { Logo } from "@/components/logo";
import { LoginForm } from "./login-form";
import "./access.css";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const params = await searchParams;
  const callbackUrlRaw = params.callbackUrl;
  const callbackUrl = typeof callbackUrlRaw === "string" ? callbackUrlRaw : "/";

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
          <h1>Welcome back</h1>
          <p>
            Sign in to manage your orders and conversations.
          </p>
          <LoginForm callbackUrl={callbackUrl} />
          <p className="accessSwitch">
            New here? <Link href="/signup">Create an account</Link>
          </p>
        </div>

        <small className="accessHint">
          <ShieldCheck size={17} />
          Private merchant workspace, encrypted session
        </small>
      </div>

      <div className="accessArt">
        <img src="/access.webp" alt="Secure workspace padlock" />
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
