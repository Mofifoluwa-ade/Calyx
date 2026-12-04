const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@calyx/sdk"],
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      // Base Account's optional payment add-on imports MPP. Calyx disables
      // the Base Account connector, so keep that unused optional entrypoint
      // out of the Next.js bundle instead of pulling in a Next 16-only SDK.
      'mppx/client$': path.resolve(__dirname, 'src/lib/mppx-client-stub.ts'),
    };
    return config;
  },
};

module.exports = nextConfig;
