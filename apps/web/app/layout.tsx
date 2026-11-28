import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "C.A.S.T.L.E.",
  description: "Personal financial workstation — institutional research desk",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-full min-h-0 antialiased">{children}</body>
    </html>
  );
}
