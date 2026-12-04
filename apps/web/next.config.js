const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@calyx/sdk"],
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      // This optional payment feature is not used by Calyx; the Base Account connector is disabled.
      'mppx/client$': path.resolve(__dirname, 'src/lib/mppx-client-stub.ts'),
      // Calyx uses standard EVM accounts, not the optional Tempo-native account connector.
      'accounts$': path.resolve(__dirname, 'src/lib/optional-tempo-accounts-stub.ts'),
    };
    return config;
  },
};

module.exports = nextConfig;
