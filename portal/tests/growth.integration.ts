import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import * as OTPAuth from 'otpauth';
import { handleApi } from '../lib/api';
import { migrate } from '../scripts/migrate';

/**
 * Focused end-to-end coverage for the growth feature batch. Run only against an
 * isolated PostgreSQL 17 database whose name ends in `_test`:
 *
 * DATABASE_URL=... MIGRATION_DATABASE_URL=... APP_DATABASE_PASSWORD=... \
 * AEGIS_INTEGRATION_RESET=1 pnpm exec tsx tests/growth.integration.ts
 */
async function main() {
  if (process.env.AEGIS_INTEGRATION_RESET !== '1') throw new Error('Set AEGIS_INTEGRATION_RESET=1 to explicitly allow resetting an isolated *_test database');
  const appUrl = new URL(process.env.DATABASE_URL ?? ''), adminUrl = new URL(process.env.MIGRATION_DATABASE_URL ?? '');
  if (!/_test$/.test(appUrl.pathname) || appUrl.pathname !== adminUrl.pathname || appUrl.host !== adminUrl.host) throw new Error('Both integration DSNs must target the same isolated *_test database');
  Object.assign(process.env, { NODE_ENV: 'test', SKIP_EXISTING_APP_PASSWORD: '1' });
  process.env.TRUSTED_PROXY_SECRET ??= randomBytes(32).toString('hex');
  process.env.AEGIS_ENCRYPTION_KEY ??= randomBytes(32).toString('hex');
  process.env.AEGIS_AUDIT_KEY ??= randomBytes(32).toString('hex');
  process.env.BOOTSTRAP_TOKEN ??= randomBytes(32).toString('hex');
  process.env.APP_ORIGIN ??= 'https://growth.example.test';
  process.env.SESSION_COOKIE_MODE = 'strict';
  await migrate();

  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query('TRUNCATE aegis.tenants,aegis.challenges,aegis.auth_rate_limits CASCADE');
    const origin = process.env.APP_ORIGIN!, proxy = process.env.TRUSTED_PROXY_SECRET!;
    const call = async (path: string, method = 'GET', payload?: unknown, cookie?: string, csrf?: string, ip = '192.0.2.50') => {
      const headers: Record<string, string> = { 'x-aegis-proxy-token': proxy, 'x-aegis-client-ip': ip };
      if (method !== 'GET') headers.origin = origin;
      if (payload !== undefined) headers['content-type'] = 'application/json';
      if (cookie) headers.cookie = cookie;
      if (csrf) { headers['x-kdt-csrf'] = csrf; headers['x-kdt-customer-csrf'] = csrf; }
      const request = new Request(`${origin}/api/v1/${path}`, { method, headers, ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}) });
      const response = await handleApi(request);
      const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text();
      return { response, data };
    };
    const cookieOf = (response: Response, name: string) => {
      const value = response.headers.getSetCookie().find(cookie => cookie.startsWith(`${name}=`));
      assert.ok(value, `${name} cookie was not issued`);
      return value.split(';')[0];
    };

    assert.equal((await call('health')).response.status, 200);
    assert.equal((await call('public/config')).response.status, 200);

    // Bootstrap the first administrator with local TOTP MFA.
    const bootstrap = await call('auth/bootstrap', 'POST', { token: process.env.BOOTSTRAP_TOKEN, name: 'Growth Admin', email: 'admin@growth.test', password: 'Growth correct horse battery 42!' });
    assert.equal(bootstrap.response.status, 200);
    const factor = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(bootstrap.data.secret), digits: 6, period: 30 });
    const confirmed = await call('auth/bootstrap/confirm', 'POST', { challengeId: bootstrap.data.challengeId, code: factor.generate() });
    assert.equal(confirmed.response.status, 200);
    const staffCookie = cookieOf(confirmed.response, 'kdt_session'), csrf = confirmed.data.csrfToken, tenantId = confirmed.data.user.tenantId as string;
    assert.ok(tenantId);

    // Admin booking configuration and a service fixture.
    const booking = await call('admin', 'POST', { action: 'booking.save', data: { intervalMinutes: 30, bufferMinutes: 0, leadTimeMinutes: 0, maxAdvanceDays: 365, depositRequired: false, depositType: 'percentage', depositValue: 25, currency: 'AED', publicAvailability: true, timezone: 'Asia/Dubai' } }, staffCookie, csrf);
    assert.equal(booking.response.status, 200, JSON.stringify(booking.data));
    const serviceId = randomUUID();
    await admin.query("INSERT INTO aegis.services(id,tenant_id,name,description,duration_minutes,price_cents,currency,active,category) VALUES($1,$2,'Signature styling','A considered appointment.',60,20000,'AED',true,'Styling')", [serviceId, tenantId]);
    const target = new Date(Date.now() + 8 * 86_400_000);
    const date = target.toISOString().slice(0, 10);
    const weekday = target.getUTCDay();
    await admin.query('INSERT INTO aegis.availability_windows(id,tenant_id,weekday,start_time,end_time,active) VALUES($1,$2,$3,$4,$5,true)', [randomUUID(), tenantId, weekday, '09:00', '12:00']);

    const config = await call('public/config');
    assert.equal(config.response.status, 200);
    assert.equal(config.data.initialized, true);
    assert.equal(config.data.booking.enabled, true);
    assert.equal(config.data.services[0].id, serviceId);
    assert.equal(config.data.locales.length, 15);

    const availability = await call(`public/availability?serviceId=${serviceId}&date=${date}`);
    assert.equal(availability.response.status, 200, JSON.stringify(availability.data));
    assert.ok(Array.isArray(availability.data.slots) && availability.data.slots.length >= 4);
    assert.equal(availability.data.slots[0].start.includes('T'), true);
    assert.equal(JSON.stringify(availability.data).includes('customer'), false);

    const bookingResult = await call('public/bookings', 'POST', { serviceId, startsAt: availability.data.slots[0].start, name: 'Layla Al Mansoori', email: 'layla@example.test', phone: '+971500000000', notes: 'First visit' });
    assert.equal(bookingResult.response.status, 201, JSON.stringify(bookingResult.data));
    assert.equal(bookingResult.data.appointment.depositCents, 0);
    assert.match(bookingResult.data.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await call(`public/booking?token=${bookingResult.data.token}`)).response.status, 200);

    // Checkout, catalog, discount and server-priced order.
    const checkout = await call('admin', 'POST', { action: 'checkout.save', data: { ordersEnabled: true, checkoutMode: 'request', taxRate: 5, depositPercent: 25, minOrderCents: 0, successMessage: 'Thank you. We will confirm shortly.', statuses: ['new', 'confirmed', 'completed', 'cancelled'], customFields: [{ key: 'occasion', label: 'Occasion', type: 'text', required: false }] } }, staffCookie, csrf);
    assert.equal(checkout.response.status, 200, JSON.stringify(checkout.data));
    const item = await call('admin', 'POST', { action: 'catalog.save', data: { name: 'Silk hair ritual', description: 'A restorative ritual.', kind: 'service', priceCents: 10000, currency: 'AED', active: true, sortOrder: 1 } }, staffCookie, csrf);
    assert.equal(item.response.status, 200, JSON.stringify(item.data));
    const itemId = (await admin.query('SELECT id FROM aegis.catalog_items WHERE tenant_id=$1 AND name=$2', [tenantId, 'Silk hair ritual'])).rows[0].id as string;
    const discount = await call('admin', 'POST', { action: 'discount.save', data: { code: 'WELCOME10', kind: 'percentage', value: 10, minOrderCents: 0, startsAt: null, endsAt: null, usageLimit: null, active: true, note: 'Launch offer' } }, staffCookie, csrf);
    assert.equal(discount.response.status, 200, JSON.stringify(discount.data));

    const cart = await call('public/cart/quote', 'POST', { items: [{ id: itemId, quantity: 2 }], discountCode: 'WELCOME10' });
    assert.equal(cart.response.status, 200, JSON.stringify(cart.data));
    assert.deepEqual({ subtotal: cart.data.cart.subtotalCents, tax: cart.data.cart.taxCents, discount: cart.data.cart.discountCents, total: cart.data.cart.totalCents }, { subtotal: 20_000, tax: 1_000, discount: 2_000, total: 19_000 });
    assert.equal((await call('public/cart/quote', 'POST', { items: [{ id: itemId, quantity: 1 }], discountCode: 'NOPE' })).response.status, 400);

    const order = await call('public/orders', 'POST', { items: [{ id: itemId, quantity: 2 }], discountCode: 'WELCOME10', name: 'Maya Chen', email: 'maya@example.test', phone: '', notes: 'Gift wrap', customFields: { occasion: 'Anniversary' } });
    assert.equal(order.response.status, 201, JSON.stringify(order.data));
    assert.equal(order.data.order.totalCents, 19_000);
    assert.equal(order.data.order.totalCents, 19_000);
    assert.match(order.data.token, /^[A-Za-z0-9_-]{43}$/);
    const orderStatus = await call(`public/order?token=${order.data.token}`);
    assert.equal(orderStatus.response.status, 200);
    assert.equal(orderStatus.data.order.paymentStatus, 'not_required');

    // Quote lifecycle: create, send, public read and accept without a deposit.
    const quote = await call('admin', 'POST', { action: 'quote.save', data: { customerName: 'Noor Hassan', customerEmail: 'noor@example.test', title: 'Editorial styling', notes: 'Two looks.', currency: 'AED', items: [{ description: 'Editorial styling', quantity: 1, unitPriceCents: 150_000 }], taxRate: 5, depositPercent: 0, expiresAt: null } }, staffCookie, csrf);
    assert.equal(quote.response.status, 201, JSON.stringify(quote.data));
    assert.equal(quote.data.totalCents, 157_500);
    const sent = await call('admin', 'POST', { action: 'quote.send', data: { id: quote.data.id } }, staffCookie, csrf);
    assert.equal(sent.response.status, 200, JSON.stringify(sent.data));
    assert.match(sent.data.quoteUrl, /\/quote\/[A-Za-z0-9_-]{43}$/);
    const quoteToken = sent.data.quoteUrl.split('/').pop();
    const publicQuote = await call(`public/quote?token=${quoteToken}`);
    assert.equal(publicQuote.response.status, 200);
    assert.equal(publicQuote.data.quote.totalCents, 157_500);
    assert.equal(publicQuote.data.quote.items.length, 1);
    const accepted = await call('public/quote/accept?token=' + quoteToken, 'POST', {});
    assert.equal(accepted.response.status, 200, JSON.stringify(accepted.data));
    assert.equal(accepted.data.accepted, true);
    assert.equal((await call(`public/quote?token=${quoteToken}`)).data.quote.status, 'accepted');

    // Customer self-service account and announcements.
    const announcement = await call('admin', 'POST', { action: 'announcement.save', data: { title: 'Spring atelier hours', body: 'We are open until 8pm on Thursdays.', audience: 'all', active: true, startsAt: null, endsAt: null } }, staffCookie, csrf);
    assert.equal(announcement.response.status, 200, JSON.stringify(announcement.data));
    const signup = await call('customer/signup', 'POST', { name: 'Layla Al Mansoori', email: 'layla@example.test', phone: '+971500000000', password: 'Client correct horse battery 42!', terms: true });
    assert.equal(signup.response.status, 201, JSON.stringify(signup.data));
    const customerCookie = cookieOf(signup.response, 'kdt_customer_session');
    assert.equal(signup.data.customer.email, 'layla@example.test');
    assert.equal(signup.data.customer.passwordHash, undefined);
    const dashboard = await call('customer/dashboard', 'GET', undefined, customerCookie);
    assert.equal(dashboard.response.status, 200, JSON.stringify(dashboard.data));
    assert.ok(dashboard.data.appointments.some((appointment: { serviceName?: string }) => appointment.serviceName === 'Signature styling'));
    assert.ok(dashboard.data.announcements.some((entry: { title?: string }) => entry.title === 'Spring atelier hours'));
    assert.equal((await call('customer/session', 'GET', undefined, customerCookie)).response.status, 200);
    assert.equal((await call('customer/logout', 'POST', {}, customerCookie, signup.data.csrfToken)).response.status, 200);
    assert.equal((await call('customer/dashboard', 'GET', undefined, customerCookie)).response.status, 401);
    const login = await call('customer/login', 'POST', { email: 'layla@example.test', password: 'Client correct horse battery 42!' });
    assert.equal(login.response.status, 200, JSON.stringify(login.data));
    const unknownLogin = await call('customer/login', 'POST', { email: 'nobody@example.test', password: 'Client correct horse battery 42!' });
    assert.equal(unknownLogin.response.status, 401);
    assert.equal(unknownLogin.data.error, 'Email or password is incorrect');

    // Provider configuration is stored encrypted and reflected publicly without secrets.
    const payment = await call('admin', 'POST', { action: 'payment.save', data: { stripeEnabled: true, stripePublishableKey: 'pk_test_1234567890', stripeSecret: 'sk_test_1234567890', stripeWebhookSecret: 'whsec_1234567890', ziinaEnabled: false, ziinaToken: '', ziinaWebhookSecret: '', ziinaTestMode: true, currency: 'AED' } }, staffCookie, csrf);
    assert.equal(payment.response.status, 200, JSON.stringify(payment.data));
    const configured = await call('public/config');
    assert.equal(configured.data.payments.stripe, true);
    assert.equal(JSON.stringify(configured.data).includes('sk_test_'), false);
    const settings = await admin.query('SELECT stripe_secret_enc,stripe_webhook_secret_enc FROM aegis.payment_settings WHERE tenant_id=$1', [tenantId]);
    assert.ok(settings.rows[0].stripe_secret_enc && !settings.rows[0].stripe_secret_enc.includes('sk_test_'));

    // Encrypted backup export and a non-destructive dry-run import.
    const backup = await call('admin', 'POST', { action: 'backup.export', data: { passphrase: 'correct horse battery staple', note: 'Growth integration' } }, staffCookie, csrf);
    assert.equal(backup.response.status, 200, JSON.stringify(backup.data).slice(0, 300));
    assert.equal(backup.data.format, 'kdt-encrypted-backup');
    assert.equal(backup.data.archive.kdf, 'scrypt');
    const dryRun = await call('admin', 'POST', { action: 'backup.import', data: { passphrase: 'correct horse battery staple', archive: backup.data, dryRun: true } }, staffCookie, csrf);
    assert.equal(dryRun.response.status, 200, JSON.stringify(dryRun.data));
    assert.equal(dryRun.data.dryRun, true);
    assert.ok(dryRun.data.summary.counts.orders >= 1);
    const wrongPass = await call('admin', 'POST', { action: 'backup.import', data: { passphrase: 'not the right passphrase', archive: backup.data, dryRun: true } }, staffCookie, csrf);
    assert.equal(wrongPass.response.status, 400);

    const growth = await call('admin', 'POST', { action: 'order.status', data: { id: order.data.order.id, status: 'confirmed', note: 'Confirmed by integration' } }, staffCookie, csrf);
    assert.equal(growth.response.status, 200, JSON.stringify(growth.data));
    const workspace = await call('workspace', 'GET', undefined, staffCookie);
    assert.equal(workspace.response.status, 200);
    assert.equal(workspace.data.growth.orders[0].status, 'confirmed');

    console.log('Growth integration passed: booking availability, customer signup/login, quote send/accept, server-side discounts and orders, announcements, encrypted provider settings, and backup dry-run.');
  } finally {
    await admin.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
