import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // ThinkFlow reads local project files on every request (Local Agent Bridge),
  // so pages are inherently dynamic — the experimental cache-components/PPR
  // model (which defaults routes to static) fights that rather than helping.
  // pdf-parse(pdfjs-dist)는 .mjs 서브패스/워커 파일을 직접 사용하는 Node 전용
  // 패키지라 Turbopack이 번들링을 시도하면 깨진다 — 번들링하지 않고 서버에서
  // 그대로 require하도록 외부 패키지로 뺀다.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist"],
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
