import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { BRAND_DESCRIPTION, BRAND_NAME } from "@/lib/brand";

// UI/body face. Inter Variable with tabular figures (.font-tabular) for money alignment.
const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });

// SKUs and order references only — where telling 0 from O matters.
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

// Headings use the same family as the body (see .font-display in globals.css) so the app reads as one voice.

export const metadata: Metadata = {
  // Preview pictures and links must be absolute: this is the site's public address (APP_URL).
  metadataBase: new URL((process.env.APP_URL ?? "").trim() || "http://localhost:3000"),
  // Each page sets its own title ("Orders"); the template adds the product name after it.
  title: { default: BRAND_NAME, template: `%s · ${BRAND_NAME}` },
  description: BRAND_DESCRIPTION,
  openGraph: { siteName: BRAND_NAME, type: "website", title: BRAND_NAME, description: BRAND_DESCRIPTION },
  twitter: { card: "summary_large_image", title: BRAND_NAME, description: BRAND_DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
