import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Analytics } from '@/components/analytics/Analytics';
import { ConsentProvider } from '@/components/consent/ConsentProvider';
import './globals.css';

// Nonce-based CSP and per-request consent configuration require request-time rendering.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: 'KOKO DID THAT — Client & Atelier Portal',
    template: '%s · KOKO DID THAT',
  },
  description: 'The private KOKO DID THAT atelier portal for appointments, client records, services and invoices.',
  applicationName: 'KOKO DID THAT Portal',
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: '/favicon.svg' },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0d0d0d',
  colorScheme: 'light',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const nonce = requestHeaders.get('x-nonce') ?? undefined;
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <ConsentProvider>
          {children}
          <Analytics nonce={nonce} />
        </ConsentProvider>
      </body>
    </html>
  );
}
