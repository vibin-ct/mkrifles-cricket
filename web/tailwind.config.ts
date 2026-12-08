import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        club: { DEFAULT: "#14532D", dark: "#0B3D20", red: "#B3261E", ink: "#10231A", muted: "#4A5A50", bg: "#EEF4EF" },
      },
      fontFamily: {
        // Each phone's own app font: San Francisco on iPhone, Roboto on Android, Segoe UI on Windows.
        sans: ["-apple-system", "BlinkMacSystemFont", "system-ui", "\"Segoe UI Variable Text\"", "\"Segoe UI\"", "Roboto", "\"Helvetica Neue\"", "Arial", "sans-serif"],
      },
      boxShadow: { glass: "0 8px 28px rgba(20,83,45,.10)" },
    },
  },
  plugins: [],
} satisfies Config;
