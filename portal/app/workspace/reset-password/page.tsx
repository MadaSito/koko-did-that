import type { Metadata } from 'next';
import { StaffResetPassword } from '@/components/auth/StaffResetPassword';
export const metadata: Metadata = { title: 'Set a new staff password', description: 'Choose a new password for your KOKO DID THAT staff account.' };
export default async function StaffResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token } = await searchParams; return <StaffResetPassword token={token ?? ''} />; }
