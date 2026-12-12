import type { NextConfig } from 'next';

const preview = process.env.SESSION_COOKIE_MODE === 'preview';
const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  devIndicators: false,
  allowedDevOrigins: ['localhost', '127.0.0.1', ...(process.env.APP_ORIGIN ? [new URL(process.env.APP_ORIGIN).hostname] : [])],
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-DNS-Prefetch-Control', value: 'off' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=(), interest-cohort=()' },
      ...(preview ? [] : [{ key: 'X-Frame-Options', value: 'DENY' }]),
      ...(process.env.NODE_ENV === 'production' ? [{key:'Strict-Transport-Security',value:'max-age=31536000; includeSubDomains'}] : []),
    ] }];
  },
};
export default config;
