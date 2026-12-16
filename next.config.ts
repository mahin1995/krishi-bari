import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Keep links shared from the old static site (product.html?id=oil) working.
      {
        source: '/product.html',
        has: [{ type: 'query', key: 'id', value: '(?<id>[a-z-]+)' }],
        destination: '/products/:id',
        permanent: true,
      },
      { source: '/product.html', destination: '/#products', permanent: true },
      { source: '/index.html', destination: '/', permanent: true },
    ];
  },
};

export default nextConfig;
