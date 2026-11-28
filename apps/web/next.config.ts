import type { NextConfig } from "next";

/** Packaged Windows installer uses `output: "export"` (static) + Electron static server. */
const desktopStatic = process.env.CASTLE_DESKTOP_STATIC === "1";

const nextConfig: NextConfig = {
  transpilePackages: ["@castle/shared"],
  // Release / desktop: never emit browser source maps (easy source exposure).
  productionBrowserSourceMaps: false,
  ...(desktopStatic
    ? {
        output: "export" as const,
        images: { unoptimized: true },
        trailingSlash: true,
      }
    : {}),
};

export default nextConfig;
