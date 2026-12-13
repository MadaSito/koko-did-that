'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ShieldCheck, LockKeyhole, KeyRound, LoaderCircle, Copy, Check, Building2, UserPlus, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConsent } from '@/components/consent/ConsentProvider';
import { LanguageSwitcher, useI18n } from '@/components/i18n/LocaleProvider';
import type { CustomLocale } from '@/lib/i18n';
import { track } from '@/lib/telemetry';

type Challenge = { challengeId: string; secret?: string; uri?: string };
type Slide = { id: string; eyebrow: string; title: string; body: string; imageUrl: string; ctaLabel: string; ctaUrl: string };

export function AuthFlow({ mode }: { mode: 'setup' | 'login' }) {
  const router = useRouter();
  const { openPreferences } = useConsent();
  const { t, registerLocales } = useI18n();
  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [copied, setCopied] = useState(false);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [activeSlide, setActiveSlide] = useState(0);
  const [providers, setProviders] = useState<Array<{ id: string; type: string; displayName: string }>>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/auth/status', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : data.error?.message || 'Unable to connect to the application database.');
        if (active) { setInitialized(data.initialized); setChecking(false); }
      })
      .catch((reason) => { if (active) { setError(String(reason.message)); setChecking(false); } });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (mode !== 'login') return;
    let active = true;
    fetch('/api/v1/public/config', { cache: 'no-store' })
      .then(response => response.json())
      .then(data => {
        if (!active) return;
        if (Array.isArray(data.slides)) setSlides(data.slides.filter((slide: Slide) => slide?.title));
        if (data.localeOverrides && typeof data.localeOverrides === 'object') registerLocales(data.localeOverrides as Record<string, CustomLocale>);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [mode, registerLocales]);

  useEffect(() => {
    if (mode !== 'login') return;
    const code = new URLSearchParams(window.location.search).get('error');
    if (code === 'sso_cancelled') setError('Single sign-on was cancelled. Try again or use your local account.');
    else if (code === 'sso_expired') setError('That single sign-on request expired. Start again from the button below.');
    else if (code) setError(code.slice(0, 240));
  }, [mode]);

  useEffect(() => {
    if (mode !== 'login') return;
    let active = true;
    fetch('/api/v1/auth/sso/providers', { cache: 'no-store' })
      .then(response => response.json())
      .then(data => { if (active && Array.isArray(data.providers)) setProviders(data.providers); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const endpoint = step === 'mfa' ? (mode === 'setup' ? 'auth/bootstrap/confirm' : 'auth/mfa') : (mode === 'setup' ? 'auth/bootstrap' : 'auth/login');
    const requestBody = step === 'mfa' ? { challengeId: challenge?.challengeId, code: fields.code } : fields;
    if (step === 'credentials') track('portal_auth_started', { mode });
    try {
      const response = await fetch(`/api/v1/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requestBody) });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || result.message || 'The request could not be completed.');
      if (step === 'mfa') { track('portal_auth_completed', { mode }); router.push('/workspace'); router.refresh(); }
      else { track('portal_mfa_challenge', { mode }); setChallenge(result); setStep('mfa'); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to connect. Please try again.'); }
    finally { setBusy(false); }
  }

  async function copySecret() {
    if (!challenge?.secret) return;
    try { await navigator.clipboard.writeText(challenge.secret); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { setError('Select and copy the setup key manually.'); }
  }

  const blocked = mode === 'setup' && initialized;
  const slide = slides[activeSlide];

  return (
    <div className="auth-page">
      <aside className={`auth-story ${slide?.imageUrl ? 'has-image' : ''}`} aria-label={mode === 'login' ? 'KOKO DID THAT private client access' : 'KOKO DID THAT setup'}>
        {slide?.imageUrl && <img className="auth-story-image" src={slide.imageUrl} alt="" aria-hidden="true" />}
        <Link className="auth-logo" href="/demo" aria-label="KOKO DID THAT — explore the demo workspace">
          <img src="/brand/logos/nav-dark.svg" alt="KOKO DID THAT" width="275" height="18" />
        </Link>
        {slide ? (
          <div className="auth-slide" aria-live="polite">
            <p className="story-label">{slide.eyebrow || 'The atelier'}</p>
            <h1>{slide.title}</h1>
            <p>{slide.body}</p>
            {slide.ctaLabel && slide.ctaUrl && <a className="auth-slide-cta" href={slide.ctaUrl}>{slide.ctaLabel}<ArrowRight size={15} aria-hidden="true" /></a>}
            {slides.length > 1 && <div className="auth-slide-controls" role="group" aria-label="Login slides">
              <button type="button" onClick={() => setActiveSlide(i => (i - 1 + slides.length) % slides.length)} aria-label="Previous slide"><ChevronLeft size={17} aria-hidden="true" /></button>
              <div className="auth-slide-dots" role="tablist" aria-label="Choose a slide">{slides.map((item, index) => <button key={item.id} type="button" role="tab" aria-selected={index === activeSlide} aria-label={`Slide ${index + 1}: ${item.title}`} className={index === activeSlide ? 'active' : ''} onClick={() => setActiveSlide(index)} />)}</div>
              <button type="button" onClick={() => setActiveSlide(i => (i + 1) % slides.length)} aria-label="Next slide"><ChevronRight size={17} aria-hidden="true" /></button>
            </div>}
          </div>
        ) : (
          <div className="auth-story-copy">
            <p className="story-label">{mode === 'login' ? 'Private client & atelier access' : 'A private house, carefully set up'}</p>
            <h1>Your atelier.<br />Your records.<br /><em>Beautifully held.</em></h1>
            <p>A quiet, secure place for appointments, client history, services and invoices — hosted by the house, protected by local MFA.</p>
          </div>
        )}
        <div className="auth-story-foot"><span aria-hidden="true" /><small>Dubai · Self-hosted by design · Local MFA required</small></div>
      </aside>

      <main className="auth-content" id="main-content">
        <div className="auth-topbar">
          <LanguageSwitcher compact />
          <Link href="/demo" className="auth-back"><ArrowLeft size={15} aria-hidden="true" /> Explore the demo workspace</Link>
        </div>
        <div className="auth-card" data-clarity-mask="true">
          <div className="auth-steps" role="group" aria-label={`Step ${step === 'credentials' ? 1 : 2} of 2`}><span className="auth-step active" /><span className={`auth-step ${step === 'mfa' ? 'active' : ''}`} /></div>
          <h2>{blocked ? 'Your atelier is ready' : step === 'mfa' ? (mode === 'setup' ? 'Secure your atelier' : 'Verify it’s you') : (mode === 'setup' ? 'Make it your own.' : t('welcomeBack'))}</h2>
          <p>{blocked ? 'This instance has already been initialized. Sign in with your local account and authenticator.' : step === 'mfa' ? (mode === 'setup' ? 'Add this setup key to an authenticator app, then enter its six-digit code. No workspace access is granted until verification succeeds.' : 'Enter the current six-digit code from your authenticator app to complete your sign-in.') : (mode === 'setup' ? 'Create your administrator account. Your deployment token is in the server’s protected environment configuration.' : t('signInSubtitle'))}</p>

          {error && <div className="auth-error" role="alert">{error}</div>}

          {checking ? <div className="auth-foot" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true" /> Checking instance status…</div> : blocked ? <Link href="/login" className="auth-primary">Go to sign in <ArrowRight size={16} aria-hidden="true" /></Link> : (
            <form className="auth-fields" onSubmit={submit}>
              {step === 'credentials' ? <>
                {mode === 'setup' && <>
                  <label>Deployment bootstrap token<input name="token" type="password" autoComplete="off" minLength={32} maxLength={512} required placeholder="Enter your server’s bootstrap token" /></label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                    <label>First name<input name="firstName" autoComplete="given-name" minLength={1} maxLength={50} required placeholder="Amara" /></label>
                    <label>Last name<input name="lastName" autoComplete="family-name" minLength={1} maxLength={50} required placeholder="Okafor" /></label>
                  </div>
                  <label>Preferred name <span style={{ opacity: 0.7, fontWeight: 400 }}>(optional)</span><input name="preferredName" autoComplete="nickname" maxLength={50} placeholder="How should we greet you?" /></label>
                </>}
                <label>{t('email')}<input name="email" type="email" autoComplete="username" maxLength={254} required placeholder="you@youratelier.com" /></label>
                <label>{t('password')}<input name="password" type="password" autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} minLength={mode === 'setup' ? 12 : 1} maxLength={128} required placeholder={mode === 'setup' ? 'At least 12 characters' : 'Enter your password'} /></label>
                {mode === 'setup' ? <div className="auth-note"><ShieldCheck size={18} aria-hidden="true" /><span>Local MFA is mandatory. Passwords are protected with Argon2id, and authenticator seeds are encrypted at rest.</span></div> : <div className="auth-inline-links"><Link href="/forgot-password">Forgot password?</Link><Link href="/signin"><UserPlus size={14} aria-hidden="true" /> Client sign in</Link></div>}
              </> : <>
                {mode === 'setup' && challenge?.secret && <div><p style={{ marginTop: 0 }}>Authenticator setup key</p><code className="auth-secret">{challenge.secret}</code><button type="button" onClick={copySecret} className="auth-back" style={{ border: 0, background: 'transparent', padding: '8px 0' }}>{copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? 'Copied' : 'Copy setup key'}</button><p style={{ fontSize: 12, marginTop: 0 }}>Choose “Enter setup key” in your authenticator. Account: KOKO DID THAT. Type: time-based (TOTP). Store this key securely before continuing.</p></div>}
                <label>Authenticator code<input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoFocus placeholder="000000" /></label>
              </>}
              <button className="auth-primary" disabled={busy} type="submit">{busy ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : step === 'mfa' ? <KeyRound size={17} aria-hidden="true" /> : <LockKeyhole size={17} aria-hidden="true" />}{busy ? 'Please wait…' : step === 'mfa' ? (mode === 'setup' ? 'Verify & open atelier' : 'Verify & sign in') : (mode === 'setup' ? 'Continue to MFA setup' : t('signIn'))}<ArrowRight size={16} aria-hidden="true" /></button>
              {step === 'mfa' && <button type="button" className="auth-back" onClick={() => { setStep('credentials'); setChallenge(null); setError(''); }} style={{ justifyContent: 'center', border: 0, background: 'transparent' }}>Start again</button>}
            </form>
          )}
          {mode === 'login' && step === 'credentials' && providers.length > 0 && !checking && !blocked && <div className="auth-sso"><div className="auth-sso-divider"><span>or continue with</span></div>{providers.map(provider => <a key={provider.id} className="auth-sso-button" href={`/api/v1/auth/sso/start?provider=${encodeURIComponent(provider.id)}&returnTo=${encodeURIComponent('/workspace')}`}><Building2 size={17} aria-hidden="true" /><span>Continue with {provider.displayName}</span><ArrowRight size={15} aria-hidden="true" /></a>)}<p className="auth-sso-note"><ShieldCheck size={14} aria-hidden="true" /> Federated sign-in is verified by your organisation. Local accounts still require MFA.</p></div>}

          {mode === 'login' && step === 'credentials' && !blocked && <div className="auth-signup-card"><Sparkles size={18} aria-hidden="true" /><div><strong>{t('noAccount')}</strong><p>Create a client account to book, review quotes and download receipts.</p></div><Link href="/signup" className="auth-secondary">{t('createAccount')}<ArrowRight size={15} aria-hidden="true" /></Link></div>}

          <div className="auth-foot"><ShieldCheck size={16} aria-hidden="true" /><span>{mode === 'setup' ? 'No external account. No platform lock-in.' : 'Local accounts always require your second factor.'}</span></div>


          {mode === 'login' && !initialized && !checking && <p>This instance has not been set up. <Link href="/setup">Initialize your atelier</Link>.</p>}
        </div>

        <nav className="auth-legal" aria-label="Legal and privacy"><Link href="/legal/privacy">{t('privacy')}</Link><span aria-hidden="true">·</span><Link href="/legal/cookies">Cookies</Link><span aria-hidden="true">·</span><Link href="/legal/accessibility">{t('accessibility')}</Link><span aria-hidden="true">·</span><Link href="/legal/terms">{t('terms')}</Link><span aria-hidden="true">·</span><button type="button" onClick={openPreferences}>Cookie settings</button></nav>
      </main>
    </div>
  );
}
