'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useConsent } from '@/components/consent/ConsentProvider';

type AnalyticsConfig = {
  ga4: { measurementId: string } | null;
  clarity: { projectId: string } | null;
  posthog: { key: string; host: string } | null;
};

type PublicConfig = { analytics: AnalyticsConfig; consentVersion: string };

type Gtag = (...args: unknown[]) => void;
type Clarity = ((...args: unknown[]) => void) & { q?: unknown[][] };
type PostHog = {
  init: (key: string, options: Record<string, unknown>) => void;
  capture: (event: string, properties?: Record<string, unknown>) => void;
  opt_in_capturing: () => void;
  opt_out_capturing: () => void;
  reset: () => void;
};

declare global {
  interface Window {
    dataLayer?: unknown[][];
    gtag?: Gtag;
    clarity?: Clarity;
    posthog?: PostHog;
    __kdtGaLoaded?: boolean;
    __kdtClarityLoaded?: boolean;
    __kdtPosthogLoaded?: boolean;
    __kdtAnalyticsAllowed?: boolean;
  }
}

function loadScript(src: string, nonce?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CSS.escape(src)}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') resolve();
      else {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Script failed')), { once: true });
      }
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    if (nonce) script.nonce = nonce;
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    }, { once: true });
    script.addEventListener('error', () => reject(new Error('Script failed')), { once: true });
    document.head.appendChild(script);
  });
}

function initGa(measurementId: string, nonce?: string): void {
  if (!window.__kdtAnalyticsAllowed) return;
  if (window.__kdtGaLoaded) return;
  window.__kdtGaLoaded = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    send_page_view: false,
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_flags: 'SameSite=Lax;Secure',
  });
  void loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`, nonce).catch(() => undefined);
}

function initClarity(projectId: string, nonce?: string): void {
  if (!window.__kdtAnalyticsAllowed) return;
  if (window.__kdtClarityLoaded) return;
  window.__kdtClarityLoaded = true;
  const clarity: Clarity = (...args: unknown[]) => {
    clarity.q = clarity.q || [];
    clarity.q.push(args);
  };
  window.clarity = window.clarity || clarity;
  void loadScript(`https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`, nonce).catch(() => undefined);
}

function posthogAssetsHost(host: string): string {
  try {
    const url = new URL(host);
    const match = /^(us|eu)\.i\.posthog\.com$/.exec(url.hostname);
    if (match) return `${url.protocol}//${match[1]}-assets.i.posthog.com`;
    return url.origin;
  } catch {
    return host;
  }
}

function initPostHog(key: string, host: string, nonce?: string): void {
  if (!window.__kdtAnalyticsAllowed) return;
  if (window.__kdtPosthogLoaded) return;
  window.__kdtPosthogLoaded = true;
  void loadScript(`${posthogAssetsHost(host)}/static/array.js`, nonce)
    .then(() => {
      if (!window.posthog || !window.__kdtAnalyticsAllowed) return;
      window.posthog.init(key, {
        api_host: host,
        person_profiles: 'identified_only',
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: true,
        disable_surveys: true,
        respect_dnt: true,
        opt_out_capturing_by_default: true,
        mask_all_text: true,
        mask_all_element_attributes: true,
        session_recording: { maskAllInputs: true },
        persistence: 'localStorage+cookie',
      });
      if (window.__kdtAnalyticsAllowed) window.posthog.opt_in_capturing();
    })
    .catch(() => undefined);
}

function updateConsent(granted: boolean): void {
  if (window.gtag) {
    window.gtag('consent', 'update', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: granted ? 'granted' : 'denied',
    });
  }
  if (window.clarity) {
    window.clarity('consentv2', {
      ad_Storage: 'denied',
      analytics_Storage: granted ? 'granted' : 'denied',
    });
    window.clarity('consent', granted);
  }
  if (window.posthog) {
    if (granted) window.posthog.opt_in_capturing();
    else {
      window.posthog.opt_out_capturing();
      window.posthog.reset();
    }
  }
}

export function Analytics({ nonce }: { nonce?: string }) {
  const { ready, analyticsAllowed, choice } = useConsent();
  const pathname = usePathname();
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const initialised = useRef(false);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/config', { cache: 'no-store' })
      .then(async (response) => (response.ok ? response.json() as Promise<PublicConfig> : null))
      .then((result) => {
        if (active && result?.analytics) setConfig(result);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    window.__kdtAnalyticsAllowed = analyticsAllowed;
    if (!ready || !analyticsAllowed || !config) return;
    const { ga4, clarity, posthog } = config.analytics;
    if (ga4) initGa(ga4.measurementId, nonce);
    if (clarity) initClarity(clarity.projectId, nonce);
    if (posthog) initPostHog(posthog.key, posthog.host, nonce);
    if (ga4 || clarity || posthog) initialised.current = true;
    updateConsent(true);
  }, [analyticsAllowed, config, nonce, ready]);

  useEffect(() => {
    window.__kdtAnalyticsAllowed = analyticsAllowed;
    if (!ready || !initialised.current) return;
    updateConsent(analyticsAllowed);
  }, [analyticsAllowed, ready]);

  useEffect(() => {
    if (!ready || !analyticsAllowed || !initialised.current) return;
    const pagePath = pathname || '/';
    window.gtag?.('event', 'page_view', { page_path: pagePath, page_location: window.location.href });
    window.posthog?.capture('$pageview', { $current_url: window.location.href });
  }, [analyticsAllowed, pathname, ready]);

  useEffect(() => {
    if (!ready || !analyticsAllowed) return;
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ event?: string; properties?: Record<string, unknown> }>).detail;
      if (!detail?.event || typeof detail.event !== 'string') return;
      const properties = detail.properties && typeof detail.properties === 'object' ? detail.properties : {};
      window.gtag?.('event', detail.event, properties);
      window.posthog?.capture(detail.event, properties);
    };
    window.addEventListener('kdt:track', listener);
    return () => window.removeEventListener('kdt:track', listener);
  }, [analyticsAllowed, ready]);

  useEffect(() => {
    if (!choice || !initialised.current) return;
    document.documentElement.dataset.analytics = analyticsAllowed ? 'on' : 'off';
  }, [analyticsAllowed, choice]);

  return null;
}
