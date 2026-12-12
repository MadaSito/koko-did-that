'use client';

import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import {
  CONSENT_VERSION,
  clearConsent,
  doNotTrackEnabled,
  globalPrivacyControlEnabled,
  readConsent,
  writeConsent,
  type ConsentChoice,
} from '@/lib/consent';

type ConsentContextValue = {
  choice: ConsentChoice | null;
  ready: boolean;
  gpc: boolean;
  dnt: boolean;
  analyticsAllowed: boolean;
  openPreferences: () => void;
  save: (analytics: boolean) => void;
  acceptAll: () => void;
  rejectAll: () => void;
  reset: () => void;
};

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function useConsent(): ConsentContextValue {
  const value = useContext(ConsentContext);
  if (!value) throw new Error('useConsent must be used inside ConsentProvider');
  return value;
}

export function ConsentProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ConsentChoice | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [gpc, setGpc] = useState(false);
  const [dnt, setDnt] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const gpcActive = globalPrivacyControlEnabled();
    setGpc(gpcActive);
    setDnt(doNotTrackEnabled());
    const stored = readConsent();
    if (stored) setChoice(stored);
    setReady(true);
  }, []);

  const analyticsAllowed = Boolean(choice?.analytics) && !gpc;

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.consent = analyticsAllowed ? 'analytics' : 'essential';
    window.dispatchEvent(new CustomEvent('kdt:consent', { detail: { choice, analyticsAllowed, gpc } }));
  }, [analyticsAllowed, choice, gpc, ready]);

  const save = useCallback((analytics: boolean) => {
    const next = writeConsent(gpc ? false : analytics);
    setChoice(next);
    setOpen(false);
    setStatus(gpc ? 'Preferences saved. Analytics remain off because Global Privacy Control is active.' : analytics ? 'Analytics enabled. Thank you.' : 'Essential cookies only. Analytics are off.');
  }, [gpc]);

  const acceptAll = useCallback(() => save(true), [save]);
  const rejectAll = useCallback(() => save(false), [save]);
  const openPreferences = useCallback(() => setOpen(true), []);
  const reset = useCallback(() => {
    clearConsent();
    setChoice(null);
    setOpen(false);
    setStatus('Consent cleared. Choose your preferences again.');
  }, []);

  const value = useMemo<ConsentContextValue>(() => ({
    choice,
    ready,
    gpc,
    dnt,
    analyticsAllowed,
    openPreferences,
    save,
    acceptAll,
    rejectAll,
    reset,
  }), [acceptAll, analyticsAllowed, choice, dnt, gpc, openPreferences, ready, rejectAll, reset, save]);

  return (
    <ConsentContext.Provider value={value}>
      {children}
      <span className="k-sr-only" role="status" aria-live="polite">{status}</span>
      {ready && !choice && !open && (
        <section className="consent-banner" aria-labelledby="consent-title" aria-describedby="consent-copy">
          <h2 id="consent-title">Your privacy, your choice.</h2>
          <p id="consent-copy">
            Essential cookies keep your session secure. With your consent, Google Analytics 4, Microsoft Clarity and
            PostHog help us understand how the portal is used. They never load before you choose.{' '}
            <Link href="/legal/cookies">Cookie policy</Link>.
          </p>
          <div className="consent-actions">
            <button type="button" className="primary" onClick={acceptAll}>Allow analytics</button>
            <button type="button" onClick={rejectAll}>Essential only</button>
            <button type="button" onClick={openPreferences}>Preferences</button>
          </div>
        </section>
      )}
      <ConsentDialog
        open={open}
        onOpenChange={setOpen}
        initialAnalytics={choice?.analytics ?? false}
        gpc={gpc}
        onSave={save}
        onReject={rejectAll}
        onAccept={acceptAll}
      />
    </ConsentContext.Provider>
  );
}

function ConsentDialog({
  open,
  onOpenChange,
  initialAnalytics,
  gpc,
  onSave,
  onReject,
  onAccept,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAnalytics: boolean;
  gpc: boolean;
  onSave: (analytics: boolean) => void;
  onReject: () => void;
  onAccept: () => void;
}) {
  const [analytics, setAnalytics] = useState(initialAnalytics);

  useEffect(() => {
    if (open) setAnalytics(initialAnalytics);
  }, [initialAnalytics, open]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="consent-overlay" />
        <Dialog.Content className="consent-dialog" aria-describedby="consent-dialog-description">
          <Dialog.Close className="consent-close" aria-label="Close privacy preferences">
            <X size={20} aria-hidden="true" />
          </Dialog.Close>
          <Dialog.Title>Privacy preferences</Dialog.Title>
          <Dialog.Description id="consent-dialog-description">
            Choose whether analytics cookies may measure portal performance and usage. You can change this at any
            time from the footer.
          </Dialog.Description>

          <div className="consent-category">
            <div>
              <h3>Strictly necessary</h3>
              <p>Authentication, security, load balancing and your consent choice. These cannot be switched off.</p>
              <small>Always active</small>
            </div>
            <span className="consent-switch"><span>On</span></span>
          </div>

          <div className="consent-category">
            <div>
              <h3>Analytics</h3>
              <p>
                Google Analytics 4, Microsoft Clarity and PostHog measure page performance and how the portal is
                used. Inputs and portal content are masked in session recordings. No advertising or cross-site
                behavioural targeting is enabled.
              </p>
              {gpc && <small>Global Privacy Control detected. Analytics stay off.</small>}
            </div>
            <label className="consent-switch">
              <input
                type="checkbox"
                checked={gpc ? false : analytics}
                disabled={gpc}
                onChange={(event) => setAnalytics(event.target.checked)}
              />
              <span>{gpc ? 'Off' : analytics ? 'On' : 'Off'}</span>
            </label>
          </div>

          <div className="consent-dialog-actions">
            <button type="button" className="primary" onClick={() => onSave(analytics)}>Save choices</button>
            <button type="button" onClick={onReject}>Essential only</button>
            <button type="button" onClick={onAccept}>Allow analytics</button>
          </div>
          <p className="consent-foot">
            Version {CONSENT_VERSION}. Read the <Link href="/legal/cookies">cookie policy</Link> and{' '}
            <Link href="/legal/privacy">privacy notice</Link>.
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConsentSettingsButton({ children = 'Cookie settings', inline = false }: { children?: ReactNode; inline?: boolean }) {
  const { openPreferences } = useConsent();
  return (
    <button type="button" className={inline ? 'consent-settings consent-settings-inline' : 'consent-settings'} onClick={openPreferences}>
      {children}
    </button>
  );
}
