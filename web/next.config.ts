import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build a self-contained server into .next/standalone:
  // the compiled app plus only the node_modules it actually uses.
  // The Docker image copies just that folder, not the whole project.
  output: "standalone",

  // Run every CSS file through Tailwind (as the Next.js 16 CSS guide sets it up).
  // Without this, Tailwind's @import/@theme rules and class names are ignored
  // and only plain CSS applies.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
      },
    },
  },

  // Security headers (from the Next.js PWA guide).
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" }, // browsers must not guess file types
          { key: "X-Frame-Options", value: "DENY" }, // no embedding in other sites (clickjacking)
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          // Never cache the worker itself, so a deploy's new sw.js is picked up on the next visit.
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
