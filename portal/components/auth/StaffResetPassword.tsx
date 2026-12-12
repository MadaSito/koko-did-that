'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';

export function StaffResetPassword({ token }: { token: string }) {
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
   const response = await fetch('/api/v1/auth/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Your password could not be reset.');
   setDone(true);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'Your password could not be reset.'); }
  finally { setBusy(false); }
 }
 return <main className="auth-content" id="main-content" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '28px 18px' }}>
  <section className="auth-card" data-clarity-mask="true" style={{ width: 'min(100%, 460px)', margin: 0 }} aria-labelledby="staff-reset-title">
   <Link className="auth-logo" href="/login" aria-label="KOKO DID THAT staff sign in" style={{ marginBottom: 26 }}><img src="/brand/logos/nav-dark.svg" alt="KOKO DID THAT" width="275" height="18" /></Link>
   {done ? <div className="auth-fields" role="status"><CheckCircle2 size={40} strokeWidth={1.4} aria-hidden="true" /><h2 id="staff-reset-title">Password updated.</h2><p>Every other staff session has been signed out. Sign in again with your new password and authenticator.</p><Link className="auth-primary" href="/login">Continue to sign in</Link></div> : <>
    <h2 id="staff-reset-title">Choose a new staff password.</h2>
    <p>Use at least 12 characters. Your authenticator is still required after you sign in.</p>
    {error && <div className="auth-error" role="alert">{error}</div>}
    {!token ? <div className="auth-error" role="alert">This reset link is incomplete. Ask an administrator to generate a new one.</div> : <form className="auth-fields" onSubmit={submit}>
     <label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>
     <label>Confirm new password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
     <div className="auth-note"><ShieldCheck size={18} aria-hidden="true" /><span>Passwords are hashed with Argon2id. Reset links are single-use and expire automatically.</span></div>
     <button className="auth-primary" type="submit" disabled={busy}>{busy ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : <KeyRound size={17} aria-hidden="true" />}{busy ? 'Saving…' : 'Set new password'}</button>
    </form>}
    <p className="auth-back" style={{ marginTop: 16 }}><Link href="/login">Return to staff sign in</Link></p>
   </>}
  </section>
 </main>;
}
