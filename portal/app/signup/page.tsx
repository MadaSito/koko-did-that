import type { Metadata } from 'next';
import { Signup } from '@/components/public/Signup';
export const metadata: Metadata = { title: 'Create your account', description: 'Create a KOKO DID THAT client account to book appointments, review quotes and keep your receipts.' };
export default function SignupPage() { return <Signup />; }
