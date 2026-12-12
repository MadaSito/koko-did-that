export type AnalyticsConfig = {
  ga4: { measurementId: string } | null;
  clarity: { projectId: string } | null;
  posthog: { key: string; host: string } | null;
};

const GA4_ID = /^G-[A-Z0-9]{4,20}$/;
const CLARITY_ID = /^[a-z0-9]{6,24}$/i;
const POSTHOG_KEY = /^phc_[A-Za-z0-9]{20,}$/;

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function posthogHost(value: string | undefined): string | null {
  const raw = clean(value) ?? 'https://us.i.posthog.com';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Analytics identifiers are public, but they are still validated and served at
 * runtime so a self-hosted operator can change vendors without rebuilding.
 * Invalid values fail closed and are never echoed to the browser.
 */
export function analyticsConfig(): AnalyticsConfig {
  const ga4 = clean(process.env.GA4_MEASUREMENT_ID);
  const clarity = clean(process.env.CLARITY_PROJECT_ID);
  const posthogKey = clean(process.env.POSTHOG_KEY);
  const posthogOrigin = posthogHost(process.env.POSTHOG_HOST);

  return {
    ga4: ga4 && GA4_ID.test(ga4) ? { measurementId: ga4 } : null,
    clarity: clarity && CLARITY_ID.test(clarity) ? { projectId: clarity } : null,
    posthog: posthogKey && POSTHOG_KEY.test(posthogKey) && posthogOrigin
      ? { key: posthogKey, host: posthogOrigin }
      : null,
  };
}

export function analyticsConfigured(config: AnalyticsConfig): boolean {
  return Boolean(config.ga4 || config.clarity || config.posthog);
}
