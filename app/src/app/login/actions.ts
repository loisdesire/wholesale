"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth";

export async function loginAction(
  _prevState: { error: string | null },
  formData: FormData
): Promise<{ error: string | null }> {
  const email = formData.get("email");
  const password = formData.get("password");
  const callbackUrl = formData.get("callbackUrl");

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo:
        typeof callbackUrl === "string" &&
        callbackUrl.startsWith("/") &&
        !callbackUrl.startsWith("//") &&
        !callbackUrl.startsWith("/\\") &&
        callbackUrl !== "/"
          ? callbackUrl
          : "/dashboard",
    });
    return { error: null };
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "Incorrect email or password." };
    }
    throw err;
  }
}

/**
 * TODO: Remove this temporary free-entry demo login before public launch.
 */
export async function demoLoginAction(callbackUrl: string): Promise<{ error: string | null }> {
  try {
    await signIn("credentials", {
      email: "flomglobal@gmail.com",
      password: "owner-dev-pass",
      redirectTo:
        typeof callbackUrl === "string" &&
        callbackUrl.startsWith("/") &&
        !callbackUrl.startsWith("//") &&
        !callbackUrl.startsWith("/\\") &&
        callbackUrl !== "/"
          ? callbackUrl
          : "/dashboard",
    });
    return { error: null };
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "Demo account not available." };
    }
    throw err;
  }
}
