/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Pages already visited are reused for 30 s when going back or opening them again (instead of
    // asking the server every time). Saving an edit or a comment clears this cache at once.
    staleTimes: { dynamic: 30 },
  },
  // The site reads the notes and its settings from disk at runtime. On Vercel a serverless function
  // only contains the files Next can trace, so these folders are listed explicitly.
  outputFileTracingIncludes: {
    "/*": ["./content/**/*", "./config/**/*"],
    "/**/*": ["./content/**/*", "./config/**/*"],
  },
  // public/ is served from the CDN: keep the (heavy) images out of the serverless functions.
  outputFileTracingExcludes: {
    "/*": ["./public/**/*"],
    "/**/*": ["./public/**/*"],
  },
};

export default nextConfig;
