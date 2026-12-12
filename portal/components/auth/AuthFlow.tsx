'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ShieldCheck, LockKeyhole, KeyRound, LoaderCircle, Copy, Check, Building2, Globe2, Chrome } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConsent } from '@/components/consent/ConsentProvider';
import { track } from '@/lib/telemetry';

type Challenge = { challengeId: string; secret?: string; uri?: string };

export function AuthFlow({ mode }: { mode: 'setup' | 'login' }) {
  const router = useRouter();
  const { openPreferences } = useConsent();
  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/auth/status', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || data.error || 'Unable to connect to the application database.');
        if (active) {
          setInitialized(data.initialized);
          setChecking(false);
        }
      })
      .catch((reason) => {
        if (active) {
          setError(String(reason.message));
          setChecking(false);
        }
      });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const endpoint = step === 'mfa'
      ? (mode === 'setup' ? 'auth/bootstrap/confirm' : 'auth/mfa')
      : (mode === 'setup' ? 'auth/bootstrap' : 'auth/login');
    const requestBody = step === 'mfa' ? { challengeId: challenge?.challengeId, code: fields.code } : fields;
    if (step === 'credentials') track('portal_auth_started', { mode });
    try {
      const response = await fetch(`/api/v1/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || result.message || 'The request could not be completed.');
      if (step === 'mfa') {
        track('portal_auth_completed', { mode });
        router.push('/workspace');
        router.refresh();
      } else {
        track('portal_mfa_challenge', { mode });
        setChallenge(result);
        setStep('mfa');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to connect. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copySecret() {
    if (!challenge?.secret) return;
    try {
      await navigator.clipboard.writeText(challenge.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Select and copy the setup key manually.');
    }
  }

  const blocked = mode === 'setup' && initialized;

  return (
    <div className="auth-page">
      <aside className="auth-story" aria-label="KOKO DID THAT private client access">
        <Link className="auth-logo" href="/demo" aria-label="KOKO DID THAT — explore the demo workspace">
          <img src="/brand/logos/nav-dark.svg" alt="KOKO DID THAT" width="275" height="18" />
        </Link>
        <div className="auth-story-copy">
          <p className="story-label">Private client &amp; atelier access</p>
          <h1>Your atelier.<br />Your records.<br /><em>Beautifully held.</em></h1>
          <p>A quiet, secure place for appointments, client history, services and invoices — hosted by the house, protected by local MFA.</p>
        </div>
        <div className="auth-story-foot">
          <span aria-hidden="true" />
          <small>Dubai · Self-hosted by design · Local MFA required</small>
        </div>
      </aside>

      <main className="auth-content" id="main-content">
        <div className="auth-card" data-clarity-mask="true">
          <Link href="/demo" className="auth-back">
            <ArrowLeft size={15} aria-hidden="true" /> Explore the demo workspace
          </Link>

          <div className="auth-steps" role="group" aria-label={`Step ${step === 'credentials' ? 1 : 2} of 2`}>
            <span className="auth-step active" />
            <span className={`auth-step ${step === 'mfa' ? 'active' : ''}`} />
          </div>

          <h2>
            {blocked ? 'Your atelier is ready' : step === 'mfa'
              ? (mode === 'setup' ? 'Secure your atelier' : 'Verify it’s you')
              : (mode === 'setup' ? 'Make it your own.' : 'Welcome back.')}
          </h2>
          <p>
            {blocked
              ? 'This instance has already been initialized. Sign in with your local account and authenticator.'
              : step === 'mfa'
                ? (mode === 'setup'
                  ? 'Add this setup key to an authenticator app, then enter its six-digit code. No workspace access is granted until verification succeeds.'
                  : 'Enter the current six-digit code from your authenticator app to complete your sign-in.')
                : (mode === 'setup'
                  ? 'Create your administrator account. Your deployment token is in the server’s protected environment configuration.'
                  : 'Sign in with your local credentials. Your second factor is always required.')}
          </p>

          {error && <div className="auth-error" role="alert">{error}</div>}

          {checking ? (
            <div className="auth-foot" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true" /> Checking instance status…</div>
          ) : blocked ? (
            <Link href="/login" className="auth-primary">Go to sign in <ArrowRight size={16} aria-hidden="true" /></Link>
          ) : (
            <form className="auth-fields" onSubmit={submit}>
              {step === 'credentials' ? (
                <>
                  {mode === 'setup' && (
                    <>
                      <label>Deployment bootstrap token
                        <input name="token" type="password" autoComplete="off" minLength={32} maxLength={512} required placeholder="Enter your server’s bootstrap token" />
                      </label>
                      <label>Your name
                        <input name="name" autoComplete="name" minLength={2} maxLength={100} required placeholder="Amara Okafor" />
                      </label>
                    </>
                  )}
                  <label>Email address
                    <input name="email" type="email" autoComplete="username" maxLength={254} required placeholder="you@youratelier.com" />
                  </label>
                  <label>Password
                    <input name="password" type="password" autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} minLength={mode === 'setup' ? 12 : 1} maxLength={128} required placeholder={mode === 'setup' ? 'At least 12 characters' : 'Enter your password'} />
                  </label>
                  {mode === 'setup' && (
                    <div className="auth-note">
                      <ShieldCheck size={18} aria-hidden="true" />
                      <span>Local MFA is mandatory. Passwords are protected with Argon2id, and authenticator seeds are encrypted at rest.</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {mode === 'setup' && challenge?.secret && (
                    <div>
                      <p style={{ marginTop: 0 }}>Authenticator setup key</p>
                      <code className="auth-secret">{challenge.secret}</code>
                      <button type="button" onClick={copySecret} className="auth-back" style={{ border: 0, background: 'transparent', padding: '8px 0' }}>
                        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? 'Copied' : 'Copy setup key'}
                      </button>
                      <p style={{ fontSize: 12, marginTop: 0 }}>
                        Choose “Enter setup key” in your authenticator. Account: KOKO DID THAT. Type: time-based (TOTP). Store this key securely before continuing; recovery codes are a follow-on milestone.
                      </p>
                    </div>
                  )}
                  <label>Authenticator code
                    <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoFocus placeholder="000000" />
                  </label>
                </>
              )}
              <button className="auth-primary" disabled={busy} type="submit">
                {busy ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : step === 'mfa' ? <KeyRound size={17} aria-hidden="true" /> : <LockKeyhole size={17} aria-hidden="true" />}
                {busy ? 'Please wait…' : step === 'mfa' ? (mode === 'setup' ? 'Verify & open atelier' : 'Verify & sign in') : (mode === 'setup' ? 'Continue to MFA setup' : 'Enter the atelier')}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              {step === 'mfa' && (
                <button type="button" className="auth-back" onClick={() => { setStep('credentials'); setChallenge(null); setError(''); }} style={{ justifyContent: 'center', border: 0, background: 'transparent' }}>
                  Start again
                </button>
              )}
            </form>
          )}

          <div className="auth-foot">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{mode === 'setup' ? 'No external account. No platform lock-in.' : 'Local accounts always require your second factor.'}</span>
          </div>

          {mode === 'login' && (
            <div className="auth-sso">
              <h3>Single sign-on</h3>
              <p>Federated access is available when the atelier operator configures it. Local MFA remains the default.</p>
              <div className="auth-providers">
                <div className="auth-provider"><span><Building2 size={16} aria-hidden="true" /> Microsoft Entra ID</span><small>Configuration required</small></div>
                <div className="auth-provider"><span><Chrome size={16} aria-hidden="true" /> Google</span><small>Configuration required</small></div>
                <div className="auth-provider"><span><Globe2 size={16} aria-hidden="true" /> OpenID Connect</span><small>Configuration required</small></div>
              </div>
            </div>
          )}

          {mode === 'login' && !initialized && !checking && (
            <p>This instance has not been set up. <Link href="/setup">Initialize your atelier</Link>.</p>
          )}
        </div>

        <nav className="auth-legal" aria-label="Legal and privacy">
          <Link href="/legal/privacy">Privacy</Link>
          <span aria-hidden="true">·</span>
          <Link href="/legal/cookies">Cookies</Link>
          <span aria-hidden="true">·</span>
          <Link href="/legal/accessibility">Accessibility</Link>
          <span aria-hidden="true">·</span>
          <Link href="/legal/terms">Terms</Link>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={openPreferences}>Cookie settings</button>
        </nav>
      </main>
    </div>
  );
}
