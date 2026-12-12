import type { Metadata } from 'next';
import { PaymentReturn } from '@/components/public/PaymentReturn';
export const metadata: Metadata = { title: 'Payment status', description: 'Confirm your KOKO DID THAT payment and download your receipt.' };
export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ token?: string; kind?: string; cancelled?: string }> }) { const { token, kind, cancelled } = await searchParams; return <PaymentReturn token={token ?? ''} kind={kind ?? ''} cancelled={cancelled === '1'} />; }
