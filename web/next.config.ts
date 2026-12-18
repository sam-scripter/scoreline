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
};

export default nextConfig;
