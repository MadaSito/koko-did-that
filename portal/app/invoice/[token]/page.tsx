import type { Metadata } from 'next';
import { InvoiceView } from '@/components/public/InvoiceView';

export const metadata: Metadata = { title: 'Invoice', description: 'Review and securely pay your KOKO DID THAT invoice.', robots: { index: false, follow: false, noarchive: true } };

export default async function InvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InvoiceView token={token} />;
}
