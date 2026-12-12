'use client';
import { useState } from 'react';
import { Download, LoaderCircle, Mail, ReceiptText } from 'lucide-react';

export type PublicPayment = { status: string; amountCents: number; currency: string; receiptNumber: string | null; paidAt: string | null; provider: string; description: string; orderNumber: string | null };
const money = (cents: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; } };

export function ReceiptPanel({ payment, token }: { payment: PublicPayment; token: string }) {
 const [busy, setBusy] = useState(false);
 const [notice, setNotice] = useState('');
 const [error, setError] = useState('');
 async function email() {
  setBusy(true); setNotice(''); setError('');
  try {
   const response = await fetch('/api/v1/public/receipt/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'The receipt could not be emailed.');
   setNotice('Your receipt has been emailed to the address on file.');
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'The receipt could not be emailed.'); }
  finally { setBusy(false); }
 }
 return <div className="kdt-receipt">
  <div className="kdt-receipt-head"><ReceiptText size={28} strokeWidth={1.2} aria-hidden="true" /><div><p className="kdt-public-kicker">Official receipt</p><h2>{payment.receiptNumber ?? 'Receipt'}</h2><p className="kdt-muted kdt-small">KOKO DID THAT · Issued {payment.paidAt ? new Date(payment.paidAt).toLocaleDateString(undefined, { dateStyle: 'long' }) : '—'}</p></div></div>
  <ul className="kdt-summary-list"><li><span>Description</span><strong>{payment.description}</strong></li>{payment.orderNumber && <li><span>Order</span><strong>{payment.orderNumber}</strong></li>}<li><span>Payment method</span><strong>{payment.provider === 'stripe' ? 'Card · Stripe' : 'Ziina'}</strong></li><li><span>Amount paid</span><strong>{money(payment.amountCents, payment.currency)}</strong></li></ul>
  {notice && <p className="kdt-success" role="status">{notice}</p>}
  {error && <p className="kdt-error" role="alert">{error}</p>}
  <div className="kdt-wizard-actions" style={{ justifyContent: 'flex-start' }}><a className="kdt-button" href={`/api/v1/public/receipt?token=${encodeURIComponent(token)}`}><Download size={16} aria-hidden="true" />Download PDF</a><button type="button" className="kdt-button secondary" onClick={email} disabled={busy}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}Email receipt</button></div>
 </div>;
}
