import type { Metadata } from 'next';
import { OrderFlow } from '@/components/public/OrderFlow';
export const metadata: Metadata = { title: 'Order and checkout', description: 'Order from the KOKO DID THAT atelier and complete a secure checkout.' };
export default function OrderPage() { return <OrderFlow />; }
