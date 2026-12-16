import path from 'node:path';
import type { NextConfig } from 'next';

const workspaceRoot = path.join(__dirname, '../..');

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: workspaceRoot,
  transpilePackages: ['@tano/shared'],
  turbopack: {
    root: workspaceRoot,
  },
};

export default nextConfig;
