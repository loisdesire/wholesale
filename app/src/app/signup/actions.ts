"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { signIn } from "@/lib/auth";
import { TRIAL_DAYS } from "@/lib/billing";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";

const SignupSchema = z.object({
  businessName: z.string().trim().min(2, "Enter your business name.").max(80, "Business name is too long."),
  name: z.string().trim().min(2, "Enter your name.").max(80, "Name is too long."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(200),
});

/** "Adaeze's Fabrics & Co" -> "adaezes-fabrics-co", unique across workspaces. */
async function freeSlug(businessName: string): Promise<string | null> {
  const base = businessName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  if (base.length < 2) return null;
  for (let n = 0; n < 20; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    const taken = await prisma.organization.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  return null;
}

export async function signupAction(
  _prev: { error: string | null },
  formData: FormData
): Promise<{ error: string | null }> {
  const limit = checkRateLimit(`signup:${clientIpFromHeaders(await headers())}`, 5, 60 * 60 * 1000);
  if (!limit.allowed) return { error: "Too many sign-ups from this network. Try again later." };

  const parsed = SignupSchema.safeParse({
    businessName: formData.get("businessName"),
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your details." };
  const { businessName, name, email, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return { error: "An account with this email already exists. Sign in instead." };

  const passwordHash = await bcrypt.hash(password, 10);
  const slug = await freeSlug(businessName);

  try {
    await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: businessName,
          slug,
          subscriptionStatus: "TRIALING",
          trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
        },
      });
      await tx.user.create({
        data: {
          email,
          passwordHash,
          name,
          memberships: { create: { organizationId: org.id, role: "OWNER" } },
        },
      });
    });
  } catch {
    return { error: "We couldn't create your account. Try again." };
  }

  try {
    await signIn("credentials", { email, password, redirectTo: "/setup" });
    return { error: null };
  } catch (err) {
    if (err instanceof AuthError) return { error: "Your account is ready. Sign in to continue." };
    throw err;
  }
}
