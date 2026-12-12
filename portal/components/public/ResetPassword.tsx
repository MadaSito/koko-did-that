'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, KeyRound, LoaderCircle } from 'lucide-react';
import { PublicShell } from './PublicShell';

export function ResetPassword({ token }: { token: string }) {
 const [password, setPassword] = useState('');
 const [confirm, setConfirm] = useState('');
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [done, setDone] = useState(false);
 async function submit(event: React.FormEvent) {
  event.preventDefault(); setError('');
  if (password.length < 12) { setError('Use at least 12 characters.'); return; }
  if (password !== confirm) { setError('The passwords do not match.'); return; }
  setBusy(true);
  try {
   const response = await fetch('/api/v1/customer/password-reset/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Your password could not be reset.');
   setDone(true);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'Your password could not be reset.'); }
  finally { setBusy(false); }
 }
 return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad" style={{ maxWidth: 560, margin: '0 auto' }}>
  {done ? <div className="kdt-order-success"><CheckCircle2 size={46} strokeWidth={1.2} aria-hidden="true" /><h1>Password updated.</h1><p className="kdt-muted">For your security, every other session has been signed out.</p><Link className="kdt-button" href="/signin">Sign in with your new password</Link></div> : <>
   <p className="kdt-public-kicker">Account recovery</p><h1 style={{ fontFamily: 'var(--k-font-display)', fontWeight: 400 }}>Choose a new password.</h1><p className="kdt-muted">Use at least 12 characters. A longer, unique passphrase is best.</p>
   {!token ? <p className="kdt-error" role="alert">This reset link is incomplete. Request a new one from the sign-in page.</p> : <form className="kdt-form" onSubmit={submit} style={{ marginTop: 18 }}>
    <label className="kdt-field"><span>New password</span><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /><small>At least 12 characters.</small></label>
    <label className="kdt-field"><span>Confirm new password</span><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
    {error && <p className="kdt-error" role="alert">{error}</p>}
    <button className="kdt-button" type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}Reset password</button>
   </form>}
   <p className="kdt-small kdt-muted" style={{ marginTop: 16 }}><Link href="/signin">Return to sign in</Link></p>
  </>}
 </section></PublicShell>;
}
