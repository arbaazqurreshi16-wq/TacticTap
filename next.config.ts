import type { NextConfig } from "next";

/**
 * `npm run build` → normal Vercel/Node build (PWA).
 * `npm run build:static` (NEXT_OUTPUT=export) → fully static `out/` folder used as the Capacitor webDir.
 * Static export does not support Cache Components / Partial Prefetching, so they are switched off there.
 */
const isExport = process.env.NEXT_OUTPUT === "export";

const nextConfig: NextConfig = {
  cacheComponents: !isExport,
  partialPrefetching: !isExport,
  ...(isExport ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } } : {}),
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
