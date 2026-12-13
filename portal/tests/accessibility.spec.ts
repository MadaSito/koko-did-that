import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// axe-core 4.11 supports the WCAG 2.2 AA tag. No rule or contrast exclusions.
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const sizes = [
  { name: '320px mobile', width: 320, height: 780 },
  { name: '390px mobile', width: 390, height: 844 },
  { name: '768px tablet', width: 768, height: 1024 },
  { name: '1024px laptop', width: 1024, height: 768 },
  { name: '1440px desktop', width: 1440, height: 1000 },
];

async function scan(page: import('@playwright/test').Page) {
  await page.evaluate(() => document.fonts.ready);
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow, 'The page must not scroll horizontally at its target width').toBe(false);
}

for (const route of ['/demo', '/setup']) {
  for (const size of sizes) {
    test(`${route}: ${size.name} WCAG AA and no horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      if (route === '/setup') await expect(page.getByText('Checking instance status…')).toHaveCount(0);
      await scan(page);
    });
  }
}

for (const route of ['/legal/privacy', '/legal/cookies', '/legal/accessibility', '/legal/terms', '/docs']) {
  for (const size of [sizes[0], sizes[2], sizes[4]]) {
    test(`${route}: ${size.name} WCAG AA and no horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await scan(page);
    });
  }
}

test('demo has a keyboard-operable skip link and main landmark', async ({ page }) => {
  await page.goto('/demo');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /skip to (main )?content/i });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page).toHaveURL(/#main-content$/);
});

test('consent banner is accessible, keyboard operable and refuses by default', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto('/legal/privacy');
  const banner = page.getByRole('region', { name: /your privacy, your choice/i });
  await expect(banner).toBeVisible();
  await scan(page);

  await page.getByRole('button', { name: 'Preferences' }).click();
  const dialog = page.getByRole('dialog', { name: 'Privacy preferences' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toBeEnabled();
  await scan(page);

  await dialog.getByRole('button', { name: 'Essential only' }).click();
  await expect(dialog).toBeHidden();
  await expect(banner).toBeHidden();

  const stored = await page.evaluate(() => localStorage.getItem('kdt.portal.consent.v1'));
  expect(stored).toBeTruthy();
  expect(JSON.parse(stored ?? '{}')).toMatchObject({ version: '1.0', necessary: true, analytics: false });

  await page.reload();
  await expect(page.getByRole('region', { name: /your privacy, your choice/i })).toBeHidden();
});

test('analytics vendors are not contacted before an affirmative choice', async ({ page }) => {
  const vendorRequests: string[] = [];
  page.on('request', request => {
    if (/(googletagmanager|google-analytics|clarity\.ms|posthog)/i.test(request.url())) vendorRequests.push(request.url());
  });
  await page.goto('/demo');
  await page.waitForTimeout(1200);
  expect(vendorRequests).toEqual([]);
});

test('public analytics configuration fails closed when no identifiers are set', async ({ request }) => {
  const response = await request.get('/api/v1/public/config');
  expect(response.headers()['cache-control']).toBe('no-store');
  const body = await response.json();
  if (response.status() === 503) {
    // Without a database the endpoint must fail closed rather than expose vendor IDs.
    expect(body.error).toBe('Service unavailable');
    return;
  }
  expect(response.ok()).toBe(true);
  expect(body.analytics).toEqual({ ga4: null, clarity: null, posthog: null });
});

for (const route of ['/signin', '/signup', '/book', '/order', '/account', '/forgot-password', '/reset-password', '/verify-email', '/payment/return']) {
  for (const size of [sizes[0], sizes[2], sizes[4]]) {
    test(`${route}: ${size.name} WCAG AA and no horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await scan(page);
    });
  }
}

const quoteFixture = {
  quote: {
    id: '11111111-1111-4111-8111-111111111111', number: 'KDT-Q-2026-000123', title: 'Bridal styling · March wedding',
    notes: 'Includes a private trial and wedding-day styling.', status: 'sent', currency: 'AED', subtotalCents: 420000,
    taxCents: 21000, totalCents: 441000, depositCents: 110250, expiresAt: '2027-01-15T12:00:00Z',
    createdAt: '2026-12-07T09:00:00Z', customerName: 'Layla Al Mansoori', businessName: 'KOKO DID THAT',
    items: [{ description: 'Bridal trial and direction', quantity: 1, unitPriceCents: 420000, totalCents: 420000 }],
    providers: { stripe: true, ziina: false },
  },
};
const invoiceFixture = {
  invoice: {
    id: '22222222-2222-4222-8222-222222222222', number: 'KDT-I-2026-000124', status: 'issued', currency: 'AED',
    notes: 'Thank you for choosing the atelier.', subtotalCents: 420000, taxCents: 21000, totalCents: 441000,
    dueAt: '2026-12-27T12:00:00Z', issuedAt: '2026-12-13T09:00:00Z', paidAt: null, createdAt: '2026-12-13T09:00:00Z',
    customerName: 'Layla Al Mansoori', businessName: 'KOKO DID THAT',
    items: [{ description: 'Bridal styling and finishing', quantity: 1, unitPriceCents: 420000, totalCents: 420000 }],
    providers: { stripe: true, ziina: false },
  },
};

for (const entry of [
  { route: '/quote/test-token', api: '**/api/v1/public/quote?*', payload: quoteFixture, heading: 'Bridal styling · March wedding' },
  { route: '/invoice/test-token', api: '**/api/v1/public/invoice?*', payload: invoiceFixture, heading: 'Invoice KDT-I-2026-000124' },
]) {
  for (const size of [sizes[0], sizes[2], sizes[4]]) {
    test(`${entry.route}: ${size.name} WCAG AA and no horizontal overflow`, async ({ page }) => {
      await page.route(entry.api, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(entry.payload) }));
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(entry.route);
      await expect(page.getByRole('heading', { level: 1, name: entry.heading })).toBeVisible();
      await expect(page.getByRole('link', { name: /download pdf/i })).toBeVisible();
      await scan(page);
    });
  }
}

for (const view of ['quotes', 'orders', 'catalog', 'booking', 'commerce', 'communications', 'experience', 'announcements', 'backups', 'storage', 'users', 'integrations']) {
  for (const size of [sizes[0], sizes[4]]) {
    test(`/demo?view=${view}: ${size.name} WCAG AA and no horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`/demo?view=${view}`);
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await scan(page);
    });
  }
}
