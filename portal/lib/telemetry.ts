/**
 * Privacy-safe product events.
 *
 * Never pass names, email addresses, free-text notes, tokens, invoice numbers,
 * customer identifiers or any other personal data. Events are forwarded only
 * after analytics consent, by components/analytics/Analytics.tsx.
 */
export type TelemetryProperties = Record<string, string | number | boolean | null | undefined>;

export function track(event: string, properties: TelemetryProperties = {}): void {
  if (typeof window === 'undefined') return;
  const safe = Object.fromEntries(
    Object.entries(properties).filter(([, value]) =>
      value === null || ['string', 'number', 'boolean'].includes(typeof value),
    ),
  );
  window.dispatchEvent(new CustomEvent('kdt:track', { detail: { event, properties: safe } }));
}
