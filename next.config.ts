import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/analyze": ["./public/sample_data/**/*"],
    "/api/download": ["./public/sample_data/**/*"],
  },
};

export default nextConfig;
