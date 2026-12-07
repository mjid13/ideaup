import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The SME Authority templates are read from disk at export time.
  outputFileTracingIncludes: {
    "/api/projects/*/venture/export": ["./templates/**/*"],
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'" },
    ] }];
  },
};

export default nextConfig;
