import type { Metadata } from 'next';
import { ForgotPassword } from '@/components/public/ForgotPassword';
export const metadata: Metadata = { title: 'Reset your password', description: 'Request a password reset for your KOKO DID THAT account.' };
export default function ForgotPage() { return <ForgotPassword />; }
