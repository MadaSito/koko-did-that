'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, LoaderCircle, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';

export function Signup() {
 const router = useRouter();
 const { t } = useI18n();
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [done, setDone] = useState<{ verificationSent: boolean } | null>(null);
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault(); setError('');
  const form = new FormData(event.currentTarget);
  const password = String(form.get('password') ?? ''), confirm = String(form.get('confirmPassword') ?? '');
  if (password !== confirm) { setError('Passwords do not match.'); return; }
  setBusy(true);
  try {
   const response = await fetch('/api/v1/customer/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ firstName: String(form.get('firstName') ?? ''), lastName: String(form.get('lastName') ?? ''), preferredName: String(form.get('preferredName') ?? ''), email: String(form.get('email') ?? ''), phone: String(form.get('phone') ?? ''), password, terms: form.get('terms') === 'on' }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'We could not create your account.');
   setDone({ verificationSent: Boolean(result.verificationSent) });
   window.setTimeout(() => { router.push('/account'); router.refresh(); }, 1200);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'We could not create your account. Please try again.'); }
  finally { setBusy(false); }
 }
 if (done) return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad kdt-order-success"><CheckCircle2 size={44} strokeWidth={1.2} aria-hidden="true" /><h1>{t('accountCreated')}</h1><p className="kdt-muted">{done.verificationSent ? t('checkEmail') : 'You can start booking and shopping right away. Add email delivery in the atelier settings to enable verification and receipts.'}</p><Link className="kdt-button" href="/account">{t('myAccount')}<ArrowRight size={16} aria-hidden="true" /></Link></section></PublicShell>;
 return <PublicShell narrow>
  <div className="kdt-breadcrumbs"><Link href="/signin">{t('signIn')}</Link><span aria-hidden="true">/</span><span>{t('createAccount')}</span></div>
  <section className="kdt-public-card kdt-public-card-pad">
   <p className="kdt-public-kicker">Client access</p>
   <h1 style={{ margin: '0 0 10px', fontFamily: 'var(--k-font-display)', fontSize: 'clamp(2rem, 4vw, 3rem)', fontWeight: 400, lineHeight: 1.03 }}>{t('signupTitle')}</h1>
   <p className="kdt-muted" style={{ margin: '0 0 24px', lineHeight: 1.7 }}>{t('signupSubtitle')}</p>
   {error && <div className="kdt-error" role="alert">{error}</div>}
   <form className="kdt-form" onSubmit={submit} style={{ marginTop: 18 }}>
    <div className="kdt-form-row">
     <label className="kdt-field"><span>{t('firstName')}</span><input name="firstName" autoComplete="given-name" minLength={1} maxLength={50} required placeholder="Layla" /></label>
     <label className="kdt-field"><span>{t('lastName')}</span><input name="lastName" autoComplete="family-name" minLength={1} maxLength={50} required placeholder="Al Mansoori" /></label>
    </div>
    <label className="kdt-field"><span>{t('preferredName')}</span><input name="preferredName" autoComplete="nickname" maxLength={50} placeholder="How we should greet you" /><small>Leave blank to use your first name.</small></label>
    <div className="kdt-form-row">
     <label className="kdt-field"><span>{t('email')}</span><input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="you@example.com" /></label>
     <label className="kdt-field"><span>{t('phone')}</span><input name="phone" type="tel" autoComplete="tel" maxLength={40} placeholder="+971 50 000 0000" /></label>
    </div>
    <div className="kdt-form-row">
     <label className="kdt-field"><span>{t('password')}</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required placeholder="At least 12 characters" /><small>{t('passwordHint')}</small></label>
     <label className="kdt-field"><span>Confirm password</span><input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Repeat your password" /></label>
    </div>
    <label className="kdt-check"><input type="checkbox" name="terms" required /><span>{t('consent')} <Link href="/legal/terms" style={{ color: 'var(--k-gold-deep)' }}>{t('terms')}</Link> and <Link href="/legal/privacy" style={{ color: 'var(--k-gold-deep)' }}>{t('privacy')}</Link>.</span></label>
    <button className="kdt-button" type="submit" disabled={busy}>{busy ? <LoaderCircle size={17} className="kdt-spin" aria-hidden="true" /> : <UserRound size={17} aria-hidden="true" />}{busy ? 'Creating your account…' : t('createMyAccount')}<ArrowRight size={16} aria-hidden="true" /></button>
   </form>
   <div className="kdt-small kdt-muted" style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}><LockKeyhole size={15} aria-hidden="true" /> Argon2id password protection. Your account is separate from staff access and never grants workspace privileges.</div>
   <p style={{ marginTop: 20, marginBottom: 0 }}>{t('alreadyMember')} <Link href="/signin" style={{ color: 'var(--k-gold-deep)', fontWeight: 600 }}>{t('signIn')}</Link></p>
  </section>
  <p className="kdt-small kdt-muted" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 18 }}><Mail size={15} aria-hidden="true" /> Email verification is sent when the atelier has configured SMTP or Microsoft Graph.</p>
 </PublicShell>;
}
