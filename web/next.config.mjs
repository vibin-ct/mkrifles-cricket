/*
 * The full Content Security Policy is set per page in middleware.ts, because scripts need a one-time code.
 * This part covers everything else the site sends (scripts, icons, the live check).
 */
const CSP = "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Which build this is. The app compares it with the server's and reloads itself after a new deploy.
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "dev" },
  // Loaded from node_modules instead of being bundled: PGlite (local demo database) ships WebAssembly files,
  // and exceljs has optional parts the app never uses.
  serverExternalPackages: ["@electric-sql/pglite", "exceljs"],
  poweredByHeader: false,
  experimental: {
    // Going back to a tab opened in the last 30 seconds shows it at once from the phone's memory. Saving
    // anything clears that, and "Who's coming" updates itself.
    staleTimes: { dynamic: 30 },
  },
  // Put the page's metadata (app manifest, home-screen icon, "web app capable" tags) in <head> for every
  // browser. Next 15 otherwise streams it into <body> for normal browsers, and iOS then treats the
  // home-screen icon as a Safari bookmark instead of opening it as an app. The metadata is static, so
  // this costs nothing.
  htmlLimitedBots: /.*/,
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: CSP },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
        { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    }];
  },
};
export default nextConfig;
