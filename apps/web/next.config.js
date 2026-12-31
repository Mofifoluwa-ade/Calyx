if (process.env.NODE_ENV === 'production' &&
    require('node:fs').existsSync(require('node:path').join(__dirname, 'public/shield'))) {
  throw Error('Remove disposable Anvil prover files before building the public app.');
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@usecalyx/sdk", "@usecalyx/shield-sdk"],

  async redirects() {
    return [
      { source: '/dashboard', destination: '/app', permanent: false },
      { source: '/explore', destination: '/app/work', permanent: false },
      { source: '/jobs/new', destination: '/app/new', permanent: false },
      { source: '/jobs/:id', destination: '/app/work/:id', permanent: false },
      { source: '/jobs', destination: '/app/work', permanent: false },
      { source: '/wallet', destination: '/app/wallet', permanent: false },
      { source: '/settings', destination: '/app/settings', permanent: false },
    ];
  },
};

module.exports = nextConfig;
