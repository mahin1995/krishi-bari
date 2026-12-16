import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // Product images uploaded from the admin panel to Vercel Blob.
    remotePatterns: [{ protocol: 'https', hostname: '*.public.blob.vercel-storage.com' }],
  },
  experimental: {
    // Admin image uploads go through Server Actions (Vercel's request limit is 4.5 MB).
    serverActions: { bodySizeLimit: '4.5mb' },
  },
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
