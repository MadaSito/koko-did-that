import type { Metadata } from 'next';
import { QuoteView } from '@/components/public/QuoteView';
export const metadata: Metadata = { title: 'Your quote', description: 'Review and accept your KOKO DID THAT service quote.', robots: { index: false, follow: false, noarchive: true } };
export default async function QuotePage({ params }: { params: Promise<{ token: string }> }) { const { token } = await params; return <QuoteView token={token} />; }
