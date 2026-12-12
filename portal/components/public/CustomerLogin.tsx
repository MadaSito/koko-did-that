'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, KeyRound, LoaderCircle, LockKeyhole, UserPlus } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';

export function CustomerLogin({ next = '/account' }: { next?: string }) {
 const { t } = useI18n();
 const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
 async function submit(event: React.FormEvent) {
  event.preventDefault(); setBusy(true); setError('');
  try {
   const response = await fetch('/api/v1/customer/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Email or password is incorrect.');
   const target = next.startsWith('/') && !next.startsWith('//') ? next : '/account';
   window.location.assign(target);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'Email or password is incorrect.'); }
  finally { setBusy(false); }
 }
 return <PublicShell narrow><div className="kdt-auth-split">
  <section className="kdt-public-card kdt-public-card-pad">
   <p className="kdt-public-kicker">Client access</p><h1 className="kdt-step-title">{t('welcomeBack')}</h1><p className="kdt-step-copy">{t('signInSubtitle')}</p>
   {error && <p className="kdt-error" role="alert">{error}</p>}
   <form className="kdt-form" onSubmit={submit}>
    <label className="kdt-field"><span>{t('email')}</span><input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label className="kdt-field"><span>{t('password')}</span><input type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>
    <button className="kdt-button" type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : <LockKeyhole size={16} aria-hidden="true" />}{t('signIn')}<ArrowRight size={16} aria-hidden="true" /></button>
   </form>
   <div className="kdt-auth-links"><Link href="/forgot-password"><KeyRound size={15} aria-hidden="true" />Forgot password?</Link><span>{t('noAccount')} <Link href="/signup">{t('createAccount')}</Link></span></div>
  </section>
  <aside className="kdt-public-card kdt-public-card-pad kdt-auth-aside"><UserPlus size={30} strokeWidth={1.2} aria-hidden="true" /><h2>{t('createAccount')}</h2><p className="kdt-muted">Keep every appointment, quote and receipt in one private place. Creating an account takes less than a minute.</p><Link className="kdt-button secondary" href="/signup">{t('createMyAccount')}</Link><p className="kdt-small kdt-muted">Staff and administrators sign in through the <Link href="/login">secure workspace login</Link> with mandatory MFA.</p></aside>
 </div></PublicShell>;
}
