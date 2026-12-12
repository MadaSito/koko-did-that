'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LoaderCircle, ReceiptText } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { ReceiptPanel, type PublicPayment } from './ReceiptPanel';

export function ReceiptView({ token }: { token: string }) {
 const [payment, setPayment] = useState<PublicPayment | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 useEffect(() => {
  let active = true;
  fetch(`/api/v1/public/payment?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
   .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'This receipt could not be found.'); return data.payment as PublicPayment; })
   .then(data => { if (active) setPayment(data); })
   .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'This receipt could not be found.'); })
   .finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, [token]);
 return <PublicShell narrow>
  {loading ? <div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> Loading…</div> : error || !payment ? <section className="kdt-public-card kdt-public-card-pad"><ReceiptText size={40} strokeWidth={1.2} aria-hidden="true" /><h1>Receipt unavailable</h1><p className="kdt-error" role="alert">{error || 'This receipt could not be found.'}</p><p className="kdt-muted">Receipt links are private. If you need a copy, sign in to your account or contact the atelier.</p><Link className="kdt-button" href="/account">My account</Link></section> : payment.status !== 'completed' ? <section className="kdt-public-card kdt-public-card-pad"><h1>Receipt not ready</h1><p className="kdt-muted">This payment has not been confirmed yet. Once it is, your receipt will be available at this link.</p><Link className="kdt-button" href={`/payment/return?token=${encodeURIComponent(token)}`}>Check payment status</Link></section> : <section className="kdt-public-card kdt-public-card-pad"><ReceiptPanel payment={payment} token={token} /><p className="kdt-small kdt-muted" style={{ marginTop: 16 }}>Keep this link private. It provides access to your receipt. <Link href="/account">View all receipts</Link></p></section>}
 </PublicShell>;
}
