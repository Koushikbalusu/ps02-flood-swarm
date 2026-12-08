/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output for small self-hosted images; Vercel ignores it.
  output: "standalone",
  experimental: {
    // Firestore's gRPC stack breaks when webpack bundles/minifies it
    // ("e is not a constructor" at `new Firestore(...)`). Keep it external
    // so the server uses the real package from node_modules at runtime.
    serverComponentsExternalPackages: ["@google-cloud/firestore"],
  },
};

export default nextConfig;
