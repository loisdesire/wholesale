import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Every page in this app reads session-scoped, tenant-specific data (orders,
  // stock, conversations) that must always be current — static-by-default
  // Cache Components would require opting every route into dynamic rendering
  // individually for no benefit here, so it's off at the project level instead.
  // The dev-mode route badge sits bottom-left and collides with the nav's own
  // bottom-left "Sign out" control, eating clicks during development.
  devIndicators: false,
  // Product photos go through server actions, whose default body limit is 1 MB: a normal phone
  // photo was refused. 8 photos x 5 MB (catalogue/actions.ts) plus form overhead.
  experimental: {
    serverActions: { bodySizeLimit: "45mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
