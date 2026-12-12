import type { Metadata } from 'next';
import { CustomerLogin } from '@/components/public/CustomerLogin';
export const metadata: Metadata = { title: 'Client sign in', description: 'Sign in to your KOKO DID THAT client account.' };
export default async function SigninPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) { const { next } = await searchParams; return <CustomerLogin next={next} />; }
