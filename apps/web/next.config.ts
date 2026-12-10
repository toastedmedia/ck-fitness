import path from "node:path";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@ck/core", "@ck/design-tokens"],
  poweredByHeader: false,
  // Vercel functions accept up to 4.5 MB per request; images are shrunk in the browser first.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // Pictures, scripts and files inside the old Hostinger folders (not handled by middleware):
  // after our own files and pages, anything else on the website domain comes from Hostinger.
  async rewrites() {
    const legacy = (process.env.LEGACY_SITE_ORIGIN ?? "").trim().replace(/\/$/, "");
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(legacy)) return [];
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: "/:path*",
          has: [{ type: "host", value: "(www\\.)?chardikalafitness\\.com" }],
          destination: `${legacy}/:path*`,
        },
      ],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // CK Food Scan reads barcodes with the live camera on this one page (the same key set later wins).
      // Links into it are full page loads, so the page is its own document with this policy.
      {
        source: "/nutrition/scan",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=(self)",
          },
        ],
      },
      // Form check prototype: films a squat with the live camera (video only, no microphone).
      {
        source: "/form-check",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=(self)",
          },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      // Never cache anything that is personal or admin.
      {
        source:
          "/(home|progress|accountability|profile|membership|notifications|admin)/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
