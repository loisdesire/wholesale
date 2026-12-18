import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  ACCENT_PRESETS,
  checkAccent,
  getStoreLook,
  removeStoreBanner,
  saveStoreBanner,
  saveStoreLook,
  STORE_DEFAULTS,
  whiteTextContrast,
} from "@/lib/store-look";
import { GET as bannerRoute } from "@/app/api/chat/[org]/banner/route";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("store front", () => {
  let orgId: string;
  let otherOrgId: string;
  let productId: string;
  let otherProductId: string;

  beforeAll(async () => {
    orgId = (await prisma.organization.create({ data: { name: "Look Shop", slug: "look-shop-test" } })).id;
    otherOrgId = (await prisma.organization.create({ data: { name: "Other Look Shop" } })).id;
    productId = (await prisma.product.create({ data: { organizationId: orgId, sku: "LOOK-1", name: "Plum Gown", priceCents: 100 } })).id;
    otherProductId = (await prisma.product.create({ data: { organizationId: otherOrgId, sku: "LOOK-2", name: "Other Gown", priceCents: 100 } })).id;
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("every preset keeps white button text readable", () => {
    for (const c of ACCENT_PRESETS) expect(whiteTextContrast(c)).toBeGreaterThanOrEqual(4.5);
  });

  it("refuses a colour too light for white text, or not a colour", () => {
    expect(checkAccent("#f5e663")).toMatchObject({ ok: false });
    expect(checkAccent("red")).toMatchObject({ ok: false });
    expect(checkAccent("#0F766E")).toEqual({ ok: true, accent: "#0f766e" });
    expect(checkAccent(STORE_DEFAULTS.accent)).toEqual({ ok: true, accent: null });
  });

  it("a new shop shows the defaults", async () => {
    expect(await getStoreLook(otherOrgId)).toMatchObject({ headline: STORE_DEFAULTS.headline, tagline: STORE_DEFAULTS.tagline, accent: STORE_DEFAULTS.accent, bannerVersion: null });
  });

  it("only an owner can change it", async () => {
    expect((await saveStoreLook(orgId, "STAFF", { headline: "Hi", tagline: "", accent: "", heroProductIds: [] })).error).toContain("owner");
  });

  it("saves the owner's words and colour, and keeps only their own products as featured", async () => {
    const res = await saveStoreLook(orgId, "OWNER", {
      headline: "  Gowns for   every owambe ",
      tagline: "Pick yours\nor ask us",
      accent: "#0f766e",
      heroProductIds: [productId, otherProductId, "nope"],
    });
    expect(res.error).toBeNull();
    const look = await getStoreLook(orgId);
    expect(look).toMatchObject({ headline: "Gowns for every owambe", tagline: "Pick yours or ask us", accent: "#0f766e", heroProductIds: [productId] });
  });

  it("refuses a headline that is too long", async () => {
    expect((await saveStoreLook(orgId, "OWNER", { headline: "x".repeat(61), tagline: "", accent: "", heroProductIds: [] })).error).toContain("headline");
  });

  it("a banner must really be an image, and is served publicly from the store link", async () => {
    const fake = new TextEncoder().encode("<svg onload=alert(1)>");
    expect((await saveStoreBanner(orgId, "OWNER", { type: "image/png", size: fake.length, bytes: fake })).error).toContain("JPG");
    expect((await saveStoreBanner(orgId, "STAFF", { type: "image/png", size: PNG.length, bytes: PNG })).error).toContain("owner");
    expect((await saveStoreBanner(orgId, "OWNER", { type: "image/png", size: PNG.length, bytes: PNG })).error).toBeNull();
    expect((await getStoreLook(orgId)).bannerVersion).not.toBeNull();

    const res = await bannerRoute(new Request("http://x"), { params: Promise.resolve({ org: "look-shop-test" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    // Another shop has no banner of its own and never gets this one.
    const other = await bannerRoute(new Request("http://x"), { params: Promise.resolve({ org: otherOrgId }) });
    expect(other.status).toBe(404);

    await removeStoreBanner(orgId, "OWNER");
    expect((await getStoreLook(orgId)).bannerVersion).toBeNull();
  });
});
