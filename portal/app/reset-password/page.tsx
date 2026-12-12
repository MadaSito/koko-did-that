import type { Metadata } from 'next';
import { ResetPassword } from '@/components/public/ResetPassword';
export const metadata: Metadata = { title: 'Reset your password', description: 'Choose a new password for your KOKO DID THAT account.' };
export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token } = await searchParams; return <ResetPassword token={token ?? ''} />; }
