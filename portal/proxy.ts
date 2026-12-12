import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';

function configured(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

function posthogOrigin(): string | null {
  const raw = process.env.POSTHOG_HOST?.trim() || 'https://us.i.posthog.com';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest) {
  const nonce = randomBytes(18).toString('base64');
  const preview = process.env.SESSION_COOKIE_MODE === 'preview';
  const dev = process.env.NODE_ENV !== 'production';
  const ga = configured(process.env.GA4_MEASUREMENT_ID);
  const clarity = configured(process.env.CLARITY_PROJECT_ID);
  const posthog = configured(process.env.POSTHOG_KEY);
  const posthogHost = posthog ? posthogOrigin() : null;

  const script = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (dev) script.push("'unsafe-eval'");
  if (ga) script.push('https://www.googletagmanager.com');
  if (clarity) script.push('https://www.clarity.ms');
  if (posthogHost) script.push(posthogHost, 'https://*.posthog.com');

  const connect = ["'self'"];
  if (dev) connect.push('ws:', 'wss:');
  if (ga) connect.push('https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com');
  if (clarity) connect.push('https://*.clarity.ms', 'https://c.bing.com');
  if (posthogHost) connect.push(posthogHost, 'https://*.posthog.com');

  const img = ["'self'", 'data:', 'blob:'];
  if (ga) img.push('https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://*.google-analytics.com');
  if (clarity) img.push('https://*.clarity.ms', 'https://c.bing.com');
  if (posthogHost) img.push(posthogHost, 'https://*.posthog.com');

  const csp = [
    "default-src 'self'",
    `script-src ${script.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${img.join(' ')}`,
    "font-src 'self'",
    `connect-src ${connect.join(' ')}`,
    ...(posthogHost ? ["worker-src 'self' blob:"] : []),
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(preview ? [] : ["frame-ancestors 'none'"]),
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return response;
}

export const config = { matcher: ['/((?!api|_next/|favicon.svg).*)'] };
