'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock3, LoaderCircle, XCircle } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { ReceiptPanel, type PublicPayment } from './ReceiptPanel';
import { useI18n } from '@/components/i18n/LocaleProvider';

export function PaymentReturn({ token, kind, cancelled, next = '' }: { token: string; kind: string; cancelled: boolean; next?: string }) {
 const { t } = useI18n();
 const [payment, setPayment] = useState<PublicPayment | null>(null);
 const [state, setState] = useState<'loading'|'pending'|'paid'|'failed'|'error'>('loading');
 const [error, setError] = useState('');
 const attempts = useRef(0);
 const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
 const active = useRef(true);

 const check = useCallback(async () => {
  if (!token) { setState('error'); setError('This payment link is incomplete.'); return; }
  try {
   const response = await fetch(`/api/v1/public/payment?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
   const data = await response.json();
   if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'We could not find this payment.');
   const paymentData = data.payment as PublicPayment;
   if (!active.current) return;
   setPayment(paymentData);
   if (paymentData.status === 'completed') { setState('paid'); return; }
   if (paymentData.status === 'duplicate') { setError('This invoice was already paid. No second charge was recorded. Please contact the atelier if you need help.'); setState('failed'); return; }
   if (paymentData.status === 'failed' || paymentData.status === 'refunded') { setState('failed'); return; }
   setState('pending');
   attempts.current += 1;
   if (attempts.current < 20) timer.current = setTimeout(check, 3000);
  } catch (reason) {
   if (active.current) { setState('error'); setError(reason instanceof Error ? reason.message : 'We could not find this payment.'); }
  }
 }, [token]);

 useEffect(() => {
  active.current = true;
  if (cancelled) { setState('failed'); setError('Payment was cancelled before it was completed. Nothing has been charged.'); return () => { active.current = false; if (timer.current) clearTimeout(timer.current); }; }
  check();
  return () => { active.current = false; if (timer.current) clearTimeout(timer.current); };
 }, [check, cancelled]);

 const safeNext = /^\/invoice\/[A-Za-z0-9_-]{43}$/.test(next) ? next : '';
 const returnHref = safeNext || (kind === 'booking' || kind === 'quote' || kind === 'invoice' ? '/account' : '/order');

 return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad kdt-order-success">
  {state === 'loading' && <><LoaderCircle size={44} className="kdt-spin" strokeWidth={1.2} aria-hidden="true" /><h1>Confirming your payment</h1><p className="kdt-muted" role="status">This usually takes a few seconds. Please keep this page open.</p></>}
  {state === 'pending' && <><Clock3 size={44} strokeWidth={1.2} aria-hidden="true" /><h1>Your payment is processing.</h1><p className="kdt-muted" role="status">Your bank or payment provider has not confirmed yet. This page checks automatically for about a minute.</p><button type="button" className="kdt-button" onClick={() => { attempts.current = 0; setState('loading'); check(); }}>Check again</button></>}
  {state === 'paid' && payment && <><CheckCircle2 size={46} strokeWidth={1.2} aria-hidden="true" /><h1>{t('paymentSuccess')}</h1><p className="kdt-muted">Thank you. A copy of your receipt is on its way by email.</p><div style={{ textAlign: 'start', marginTop: 22 }}><ReceiptPanel payment={payment} token={token} /></div><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 18 }}><Link className="kdt-button secondary" href={returnHref}>{kind === 'booking' ? t('myAccount') : t('continue')}</Link></div></>}
  {state === 'failed' && <><XCircle size={46} strokeWidth={1.2} aria-hidden="true" /><h1>Payment not completed.</h1><p className="kdt-error" role="alert">{error || t('paymentCancelled')}</p><p className="kdt-muted">You can return and try again, or contact the atelier if you need help.</p><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 18 }}><Link className="kdt-button" href={returnHref}>{safeNext ? 'Return to invoice' : 'Try again'}</Link><Link className="kdt-button secondary" href="/account">{t('myAccount')}</Link></div></>}
  {state === 'error' && <><XCircle size={46} strokeWidth={1.2} aria-hidden="true" /><h1>We could not confirm this payment.</h1><p className="kdt-error" role="alert">{error}</p><p className="kdt-muted">If you were charged, the receipt will still be emailed once your provider confirms. Contact the atelier with your receipt number if needed.</p><Link className="kdt-button" href="/account">{t('myAccount')}</Link></>}
 </section></PublicShell>;
}
