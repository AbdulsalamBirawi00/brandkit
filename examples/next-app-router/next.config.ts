import type { NextConfig } from "next";

const config: NextConfig = {
  // Dev requests come from acme.localhost, nova.localhost, … rather than plain localhost.
  allowedDevOrigins: ["*.localhost"],
};

export default config;
