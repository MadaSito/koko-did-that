import type { Metadata } from 'next';
import { ReceiptView } from '@/components/public/ReceiptView';
export const metadata: Metadata = { title: 'Your receipt', description: 'Your KOKO DID THAT payment receipt.', robots: { index: false, follow: false, noarchive: true } };
export default async function ReceiptPage({ params }: { params: Promise<{ token: string }> }) { const { token } = await params; return <ReceiptView token={token} />; }
