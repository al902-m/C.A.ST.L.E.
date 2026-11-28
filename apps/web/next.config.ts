import type { NextConfig } from "next";

/** Packaged Windows installer uses `output: "export"` (static) + Electron static server. */
const desktopStatic = process.env.CASTLE_DESKTOP_STATIC === "1";

const nextConfig: NextConfig = {
  transpilePackages: ["@castle/shared"],
  // Anti-RE: never emit browser source maps for packaged desktop builds
  productionBrowserSourceMaps: false,
  ...(desktopStatic
    ? {
        output: "export" as const,
        images: { unoptimized: true },
        trailingSlash: true,
        compiler: {
          removeConsole: process.env.NODE_ENV === "production",
        },
      }
    : {}),
};

export default nextConfig;
