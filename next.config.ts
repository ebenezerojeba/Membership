import type { NextConfig } from "next";

// Cloudflare Turnstile (membership check) is allowed on the public site only.
const csp = (turnstile: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${turnstile}` + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
    `frame-src 'self'${turnstile}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: csp(" https://challenges.cloudflare.com"),
  },
];

const nextConfig: NextConfig = {
  // The admin portal is per-user and per-request; the public site uses
  // time-based revalidation. We use the classic caching model deliberately.
  cacheComponents: false,
  poweredByHeader: false,
  serverExternalPackages: ["mongoose", "exceljs", "bcryptjs"],
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const strict = [{ key: "Content-Security-Policy", value: csp("") }];
    // the last matching rule wins
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: strict },
      { source: "/login", headers: strict },
      { source: "/change-password", headers: strict },
    ];
  },
};

export default nextConfig;
