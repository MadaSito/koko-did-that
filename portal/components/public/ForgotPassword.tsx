'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, LoaderCircle, Mail } from 'lucide-react';
import { PublicShell } from './PublicShell';

export function ForgotPassword() {
 const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false); const [error, setError] = useState('');
 async function submit(event: React.FormEvent) {
  event.preventDefault(); setBusy(true); setError('');
  try {
   const response = await fetch('/api/v1/customer/password-reset/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'The request could not be sent.');
   setDone(true);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'The request could not be sent.'); }
  finally { setBusy(false); }
 }
 return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad" style={{ maxWidth: 560, margin: '0 auto' }}>
  {done ? <div className="kdt-order-success"><CheckCircle2 size={46} strokeWidth={1.2} aria-hidden="true" /><h1>Check your email.</h1><p className="kdt-muted">If an account exists for {email}, a reset link is on its way. It expires in 60 minutes.</p><Link className="kdt-button" href="/signin">Return to sign in</Link></div> : <>
   <p className="kdt-public-kicker">Account recovery</p><h1 style={{ fontFamily: 'var(--k-font-display)', fontWeight: 400 }}>Forgot your password?</h1><p className="kdt-muted">Enter the email address on your account. For privacy, we always show the same confirmation.</p>
   <form className="kdt-form" onSubmit={submit} style={{ marginTop: 18 }}><label className="kdt-field"><span>Email address</span><input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>{error && <p className="kdt-error" role="alert">{error}</p>}<button className="kdt-button" type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}Send reset link</button></form>
   <p className="kdt-small kdt-muted" style={{ marginTop: 16 }}><Link href="/signin">Return to sign in</Link> · <Link href="/signup">Create an account</Link></p>
  </>}
 </section></PublicShell>;
}
