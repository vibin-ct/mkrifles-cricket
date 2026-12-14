import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Colours come from CSS variables (app/globals.css), so the same classes work in light and dark mode.
        club: {
          DEFAULT: "rgb(var(--club) / <alpha-value>)",
          dark: "rgb(var(--club-dark) / <alpha-value>)",
          red: "rgb(var(--club-red) / <alpha-value>)",
          ink: "rgb(var(--ink) / <alpha-value>)",
          ink2: "rgb(var(--ink2) / <alpha-value>)",
          head: "rgb(var(--head) / <alpha-value>)",
          muted: "rgb(var(--muted) / <alpha-value>)",
          soft: "rgb(var(--soft) / <alpha-value>)",
          bg: "rgb(var(--bg) / <alpha-value>)",
        },
        // Text and icons sitting on a solid club-green fill.
        onclub: "rgb(var(--on-club) / <alpha-value>)",
        // Solid primary buttons and the text on them.
        cta: "rgb(var(--cta) / <alpha-value>)",
        oncta: "rgb(var(--on-cta) / <alpha-value>)",
        // "white" surfaces (chips, tiles, lists) become raised dark-grey surfaces in dark mode.
        white: "rgb(var(--paper) / <alpha-value>)",
      },
      fontFamily: {
        // Each phone's own app font: San Francisco on iPhone, Roboto on Android, Segoe UI on Windows.
        sans: ["-apple-system", "BlinkMacSystemFont", "system-ui", "\"Segoe UI Variable Text\"", "\"Segoe UI\"", "Roboto", "\"Helvetica Neue\"", "Arial", "sans-serif"],
      },
      boxShadow: { glass: "var(--shadow-glass)" },
    },
  },
  plugins: [],
} satisfies Config;
