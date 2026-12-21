import type { NextConfig } from "next";

/**
 * `npm run build` → normal Vercel/Node build (PWA).
 * `npm run build:static` (NEXT_OUTPUT=export) → fully static `out/` folder used as the Capacitor webDir.
 * Static export does not support Cache Components / Partial Prefetching, so they are switched off there.
 */
const isExport = process.env.NEXT_OUTPUT === "export";

/**
 * `next dev` only serves its client scripts to localhost by default. Opening the dev server from a
 * phone on the same Wi-Fi (or any LAN IP / *.local name) otherwise renders the page but never
 * hydrates it, so no button responds. Allow private-network hosts, plus any extra hosts listed in
 * DEV_ORIGINS (comma-separated, e.g. a tunnel or cloud IDE preview hostname). Dev-only.
 */
const devOrigins = [
  "10.*.*.*",
  "172.*.*.*",
  "192.168.*.*",
  "*.local",
  ...(process.env.DEV_ORIGINS ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean),
];

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins,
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
