import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        root: "var(--bg-root)",
        panel: "var(--bg-panel)",
        elevated: "var(--bg-elevated)",
        amber: "var(--accent-amber)",
        up: "var(--semantic-up)",
        down: "var(--semantic-down)",
      },
      fontFamily: {
        mono: ["var(--font-mono)"],
        ui: ["var(--font-ui)"],
      },
    },
  },
  plugins: [],
};

export default config;
