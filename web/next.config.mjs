/** @type {import('next').NextConfig} */
const nextConfig = {
  // Which build this is. The app compares it with the server's and reloads itself after a new deploy.
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "dev" },
  // PGlite (local demo database) ships WebAssembly files; load it from node_modules instead of bundling it.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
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
      ],
    }];
  },
};
export default nextConfig;
