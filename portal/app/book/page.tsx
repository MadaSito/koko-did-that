import type { Metadata } from 'next';
import { BookingWizard } from '@/components/public/BookingWizard';
export const metadata: Metadata = { title: 'Book an appointment', description: 'Choose a service and an open time at the KOKO DID THAT atelier.' };
export default function BookPage() { return <BookingWizard />; }
