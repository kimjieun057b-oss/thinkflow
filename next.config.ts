import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // ThinkFlow reads local project files on every request (Local Agent Bridge),
  // so pages are inherently dynamic — the experimental cache-components/PPR
  // model (which defaults routes to static) fights that rather than helping.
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
