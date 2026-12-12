export const CONSENT_VERSION = '1.0';
export const CONSENT_KEY = 'kdt.portal.consent.v1';

export type ConsentChoice = {
  version: string;
  necessary: true;
  analytics: boolean;
  updatedAt: string;
};

export type StoredConsent = Partial<ConsentChoice> & { version?: string };

export function isCurrentConsent(value: unknown): value is ConsentChoice {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return record.version === CONSENT_VERSION && record.necessary === true && typeof record.analytics === 'boolean';
}

export function readConsent(): ConsentChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCurrentConsent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeConsent(analytics: boolean): ConsentChoice {
  const choice: ConsentChoice = {
    version: CONSENT_VERSION,
    necessary: true,
    analytics,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify(choice));
  } catch {
    // Storage can be unavailable in private modes. The in-memory choice still applies for this page.
  }
  return choice;
}

export function clearConsent(): void {
  try {
    window.localStorage.removeItem(CONSENT_KEY);
  } catch {
    // Ignore storage failures; the caller resets in-memory state.
  }
}

export function globalPrivacyControlEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true;
}

export function doNotTrackEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  return navigator.doNotTrack === '1' || (window as Window & { doNotTrack?: string }).doNotTrack === '1';
}
