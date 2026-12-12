import type { Metadata } from 'next';
import { Account } from '@/components/public/Account';
export const metadata: Metadata = { title: 'My account', description: 'Your KOKO DID THAT appointments, quotes, payments and receipts.' };
export default function AccountPage() { return <Account />; }
