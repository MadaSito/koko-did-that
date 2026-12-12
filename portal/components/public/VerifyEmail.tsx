'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, LoaderCircle, MailWarning } from 'lucide-react';
import { PublicShell } from './PublicShell';

export function VerifyEmail({ token }: { token: string }) {
 const [state, setState] = useState<'working'|'done'|'error'>('working');
 const [message, setMessage] = useState('');
 const started = useRef(false);
 useEffect(() => {
  if (started.current) return;
  started.current = true;
  if (!token) { setState('error'); setMessage('This verification link is incomplete.'); return; }
  fetch('/api/v1/customer/verify-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
   .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'This link is invalid or has expired.'); setState('done'); })
   .catch(reason => { setState('error'); setMessage(reason instanceof Error ? reason.message : 'This link is invalid or has expired.'); });
 }, [token]);
 return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad kdt-order-success">
  {state === 'working' ? <><LoaderCircle size={42} className="kdt-spin" strokeWidth={1.2} aria-hidden="true" /><h1>Verifying your email</h1><p className="kdt-muted" role="status">One moment while we confirm your address.</p></> : state === 'done' ? <><CheckCircle2 size={46} strokeWidth={1.2} aria-hidden="true" /><h1>Your email is verified.</h1><p className="kdt-muted">Your account is ready. You can now book appointments, review quotes and download receipts.</p><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 18 }}><Link className="kdt-button" href="/account">Go to my account</Link><Link className="kdt-button secondary" href="/book">Book an appointment</Link></div></> : <><MailWarning size={46} strokeWidth={1.2} aria-hidden="true" /><h1>We could not verify this link.</h1><p className="kdt-error" role="alert">{message}</p><p className="kdt-muted">Verification links expire after 24 hours. Sign in and contact the atelier if you need a new one.</p><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 18 }}><Link className="kdt-button" href="/signin">Sign in</Link><Link className="kdt-button secondary" href="/account">My account</Link></div></>}
 </section></PublicShell>;
}
