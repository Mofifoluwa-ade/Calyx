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
      'mppx/client
    };
    return config;
  },
};

module.exports = nextConfig;
: path.resolve(__dirname, 'src/lib/mppx-client-stub.ts'),
      // Wagmi's optional Tempo-native account connector is not used by Calyx.
      'accounts
    };
    return config;
  },
};

module.exports = nextConfig;
: path.resolve(__dirname, 'src/lib/optional-tempo-accounts-stub.ts'),
    };
    return config;
  },
};

module.exports = nextConfig;
