import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build a self-contained server into .next/standalone:
  // the compiled app plus only the node_modules it actually uses.
  // The Docker image copies just that folder, not the whole project.
  output: "standalone",
};

export default nextConfig;