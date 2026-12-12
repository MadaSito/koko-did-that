import type { Metadata } from 'next';
import { VerifyEmail } from '@/components/public/VerifyEmail';
export const metadata: Metadata = { title: 'Verify your email', description: 'Confirm the email address on your KOKO DID THAT account.' };
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token } = await searchParams; return <VerifyEmail token={token ?? ''} />; }
