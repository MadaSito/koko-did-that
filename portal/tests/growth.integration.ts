import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import * as OTPAuth from 'otpauth';
import { handleApi } from '../lib/api';
import { migrate } from '../scripts/migrate';
import { completePayment, createPaymentRecord } from '../lib/payments';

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
    const call = async (path: string, method = 'GET', payload?: unknown, cookie?: string, csrf?: string, ip = '192.0.2.50', extraHeaders: Record<string, string> = {}) => {
      const headers: Record<string, string> = { 'x-aegis-proxy-token': proxy, 'x-aegis-client-ip': ip, ...extraHeaders };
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

    // Branded quote PDF and conversion to a payable invoice with a secure public link.
    const quotePdf = await call(`public/quote/pdf?token=${quoteToken}`);
    assert.equal(quotePdf.response.status, 200);
    assert.match(quotePdf.response.headers.get('content-type') ?? '', /application\/pdf/);
    assert.match(quotePdf.response.headers.get('content-disposition') ?? '', /KDT-Q-/);
    assert.ok(String(quotePdf.data).startsWith('%PDF-1.4'));
    const invoice = await call('admin', 'POST', { action: 'quote.invoice', data: { id: quote.data.id, dueDays: 7 } }, staffCookie, csrf);
    assert.equal(invoice.response.status, 201, JSON.stringify(invoice.data));
    assert.match(invoice.data.invoiceNumber, /^KDT-I-\d{4}-\d{6}$/);
    assert.match(invoice.data.invoiceUrl, /\/invoice\/[A-Za-z0-9_-]{43}$/);
    const invoiceToken = invoice.data.invoiceUrl.split('/').pop();
    const duplicateInvoice = await call('admin', 'POST', { action: 'quote.invoice', data: { id: quote.data.id, dueDays: 7 } }, staffCookie, csrf);
    assert.equal(duplicateInvoice.response.status, 200);
    assert.equal(duplicateInvoice.data.alreadyExists, true);
    assert.equal(duplicateInvoice.data.invoiceId, invoice.data.invoiceId);
    const invoiceRow = (await admin.query('SELECT total_cents,quote_id,status,public_token_hash FROM aegis.invoices WHERE id=$1 AND tenant_id=$2', [invoice.data.invoiceId, tenantId])).rows[0];
    assert.equal(Number(invoiceRow.total_cents), 157_500);
    assert.equal(invoiceRow.quote_id, quote.data.id);
    assert.equal(invoiceRow.status, 'issued');
    assert.match(invoiceRow.public_token_hash, /^[a-f0-9]{64}$/);
    assert.equal(Number((await admin.query('SELECT count(*) FROM aegis.invoice_items WHERE invoice_id=$1 AND tenant_id=$2', [invoice.data.invoiceId, tenantId])).rows[0].count), 1);
    const invoicePdf = await call('admin', 'POST', { action: 'invoice.pdf', data: { id: invoice.data.invoiceId } }, staffCookie, csrf);
    assert.equal(invoicePdf.response.status, 200);
    assert.ok(String(invoicePdf.data).startsWith('%PDF-1.4'));
    const publicInvoice = await call(`public/invoice?token=${invoiceToken}`);
    assert.equal(publicInvoice.response.status, 200, JSON.stringify(publicInvoice.data));
    assert.equal(publicInvoice.data.invoice.number, invoice.data.invoiceNumber);
    assert.equal(publicInvoice.data.invoice.totalCents, 157_500);
    assert.equal(publicInvoice.data.invoice.items.length, 1);
    assert.equal('customerEmail' in publicInvoice.data.invoice, false);
    const publicInvoicePdf = await call(`public/invoice/pdf?token=${invoiceToken}`);
    assert.equal(publicInvoicePdf.response.status, 200);
    assert.ok(String(publicInvoicePdf.data).startsWith('%PDF-1.4'));
    assert.equal((await call('public/invoice?token=not-a-token')).response.status, 404);
    const invoiceLink = await call('admin', 'POST', { action: 'invoice.link', data: { id: invoice.data.invoiceId } }, staffCookie, csrf);
    assert.equal(invoiceLink.response.status, 200);
    assert.equal(invoiceLink.data.invoiceUrl, invoice.data.invoiceUrl);
    const invoiceEmail = await call('admin', 'POST', { action: 'invoice.send', data: { id: invoice.data.invoiceId } }, staffCookie, csrf);
    assert.equal(invoiceEmail.response.status, 200, JSON.stringify(invoiceEmail.data));
    assert.equal(invoiceEmail.data.pdfAttached, true);

    // Completing a payment marks the invoice paid; a second payment is flagged duplicate.
    const invoiceCustomer = (await admin.query('SELECT customer_id FROM aegis.invoices WHERE id=$1', [invoice.data.invoiceId])).rows[0].customer_id;
    const firstPayment = await createPaymentRecord({ tenantId, customerId: invoiceCustomer, invoiceId: invoice.data.invoiceId, provider: 'stripe', amountCents: 157_500, currency: 'AED', description: `Invoice ${invoice.data.invoiceNumber}` });
    const completed = await completePayment({ tenantId, paymentId: firstPayment.id, providerRef: 'pi_invoice_test_1', amountCents: 157_500, currency: 'AED', provider: 'stripe', ip: '192.0.2.50', correlationId: randomUUID() });
    assert.equal(completed.alreadyCompleted, false);
    assert.equal((await admin.query('SELECT status FROM aegis.invoices WHERE id=$1', [invoice.data.invoiceId])).rows[0].status, 'paid');
    const secondPayment = await createPaymentRecord({ tenantId, customerId: invoiceCustomer, invoiceId: invoice.data.invoiceId, provider: 'stripe', amountCents: 157_500, currency: 'AED', description: `Invoice ${invoice.data.invoiceNumber}` });
    const duplicatePayment = await completePayment({ tenantId, paymentId: secondPayment.id, providerRef: 'pi_invoice_test_2', amountCents: 157_500, currency: 'AED', provider: 'stripe', ip: '192.0.2.50', correlationId: randomUUID() });
    assert.equal(duplicatePayment.alreadyCompleted, true);
    assert.equal(duplicatePayment.duplicate, true);
    assert.equal((await admin.query('SELECT status FROM aegis.payments WHERE id=$1', [secondPayment.id])).rows[0].status, 'duplicate');
    const paidInvoice = await call(`public/invoice?token=${invoiceToken}`);
    assert.equal(paidInvoice.data.invoice.status, 'paid');
    assert.equal((await call('admin', 'POST', { action: 'invoice.send', data: { id: invoice.data.invoiceId } }, staffCookie, csrf)).response.status, 409);

    // Customer self-service account and announcements.
    const announcement = await call('admin', 'POST', { action: 'announcement.save', data: { title: 'Spring atelier hours', body: 'We are open until 8pm on Thursdays.', audience: 'all', active: true, startsAt: null, endsAt: null } }, staffCookie, csrf);
    assert.equal(announcement.response.status, 200, JSON.stringify(announcement.data));
    const signup = await call('customer/signup', 'POST', { firstName: 'Layla', lastName: 'Al Mansoori', preferredName: 'Lulu', email: 'layla@example.test', phone: '+971500000000', password: 'Client correct horse battery 42!', terms: true });
    assert.equal(signup.response.status, 201, JSON.stringify(signup.data));
    const customerCookie = cookieOf(signup.response, 'kdt_customer_session');
    assert.equal(signup.data.customer.email, 'layla@example.test');
    assert.equal(signup.data.customer.firstName, 'Layla');
    assert.equal(signup.data.customer.lastName, 'Al Mansoori');
    assert.equal(signup.data.customer.preferredName, 'Lulu');
    assert.equal(signup.data.customer.displayName, 'Lulu');
    assert.equal(signup.data.customer.passwordHash, undefined);
    const dashboard = await call('customer/dashboard', 'GET', undefined, customerCookie);
    assert.equal(dashboard.response.status, 200, JSON.stringify(dashboard.data));
    assert.equal(dashboard.data.account.firstName, 'Layla');
    assert.equal(dashboard.data.account.preferredName, 'Lulu');
    assert.equal(dashboard.data.account.displayName, 'Lulu');
    assert.equal(dashboard.data.account.name, 'Layla Al Mansoori');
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

    // v1.2: catalog categories and tenant-scoped media.
    const category = await call('admin', 'POST', { action: 'category.save', data: { name: 'Rituals', slug: 'rituals', description: 'Restorative care to take home.', imageUrl: '', imageKey: '', sortOrder: 2, active: true } }, staffCookie, csrf);
    assert.equal(category.response.status, 201, JSON.stringify(category.data));
    const image = await call('admin', 'POST', { action: 'media.upload', data: { filename: 'ritual.png', contentType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' } }, staffCookie, csrf);
    assert.equal(image.response.status, 201, JSON.stringify(image.data));
    const categoryItem = await call('admin', 'POST', { action: 'catalog.save', data: { name: 'Silk ritual', description: 'A quiet restorative ritual.', kind: 'product', priceCents: 18000, currency: 'AED', active: true, sortOrder: 2, categoryId: category.data.id, slug: 'silk-ritual', imageUrl: image.data.url, imageKey: image.data.key, sku: 'RITUAL-01' } }, staffCookie, csrf);
    assert.equal(categoryItem.response.status, 200, JSON.stringify(categoryItem.data));
    const publicCatalog = await call('public/config');
    assert.ok(publicCatalog.data.categories.some((entry: { id?: string }) => entry.id === category.data.id));
    const published = publicCatalog.data.catalog.find((entry: { name?: string }) => entry.name === 'Silk ritual');
    assert.equal(published.categoryId, category.data.id);
    assert.equal(published.imageUrl, image.data.url);
    const media = await call(`media/${image.data.id}`);
    assert.equal(media.response.status, 200);
    assert.match(media.response.headers.get('content-type') ?? '', /image\/png/);
    assert.equal((await call('admin', 'POST', { action: 'category.delete', data: { id: category.data.id } }, staffCookie, csrf)).response.status, 409);

    // v1.2: local user lifecycle with generated credentials and a reset link.
    const created = await call('admin', 'POST', { action: 'users.create', data: { firstName: 'Studio', lastName: 'Manager', preferredName: 'Stu', email: 'manager@example.test', role: 'member', sendInvite: false } }, staffCookie, csrf);
    assert.equal(created.response.status, 201, JSON.stringify(created.data));
    assert.ok(String(created.data.password).length >= 12);
    assert.match(created.data.totpSecret, /^[A-Z2-7]+=*$/);
    const localUser = (await admin.query('SELECT id,first_name,last_name,preferred_name,must_change_password,auth_source FROM aegis.users WHERE tenant_id=$1 AND email=$2', [tenantId, 'manager@example.test'])).rows[0];
    assert.equal(localUser.auth_source, 'local');
    assert.equal(localUser.first_name, 'Studio');
    assert.equal(localUser.last_name, 'Manager');
    assert.equal(localUser.preferred_name, 'Stu');
    assert.equal(localUser.must_change_password, true);
    assert.equal((await call('admin', 'POST', { action: 'users.update', data: { id: localUser.id, firstName: 'Studio', lastName: 'Manager', preferredName: 'S', role: 'security' } }, staffCookie, csrf)).response.status, 200);
    assert.equal((await admin.query('SELECT preferred_name FROM aegis.users WHERE id=$1', [localUser.id])).rows[0].preferred_name, 'S');
    const blockedLogin = await call('auth/login', 'POST', { email: 'manager@example.test', password: created.data.password });
    assert.equal(blockedLogin.response.status, 403, JSON.stringify(blockedLogin.data));
    assert.match(String(blockedLogin.data.error), /secure link/i);
    const reset = await call('admin', 'POST', { action: 'users.reset_link', data: { id: localUser.id } }, staffCookie, csrf);
    assert.equal(reset.response.status, 200, JSON.stringify(reset.data));
    assert.match(reset.data.url, /\/workspace\/reset-password\?token=/);
    const resetToken = new URL(reset.data.url).searchParams.get('token');
    assert.ok(resetToken);
    assert.equal((await call('auth/password-reset', 'POST', { token: resetToken, password: 'Manager chosen horse battery 42!' })).response.status, 200);
    assert.equal((await call('auth/login', 'POST', { email: 'manager@example.test', password: 'Manager chosen horse battery 42!' })).response.status, 200);
    assert.equal((await call('admin', 'POST', { action: 'users.switch_auth', data: { id: localUser.id, authSource: 'entra', externalSubject: 'abc', externalIssuer: 'https://login.microsoftonline.com/tenant/v2.0' } }, staffCookie, csrf)).response.status, 400);
    assert.equal((await call('admin', 'POST', { action: 'users.delete', data: { id: localUser.id } }, staffCookie, csrf)).response.status, 200);

    // v1.2: encrypted email transports, signed webhook endpoints and scoped API clients.
    const smtp = await call('admin', 'POST', { action: 'email.transport.save', data: { slot: 'secondary', provider: 'smtp', enabled: false, config: { host: 'smtp.example.test', port: 587, secure: true, user: 'mailer@example.test', password: 'super-secret-smtp-password', from: 'atelier@example.test' } } }, staffCookie, csrf);
    assert.equal(smtp.response.status, 200, JSON.stringify(smtp.data));
    const transport = (await admin.query('SELECT config_enc FROM aegis.email_transports WHERE tenant_id=$1 AND slot=$2', [tenantId, 'secondary'])).rows[0];
    assert.ok(transport.config_enc && !transport.config_enc.includes('super-secret-smtp-password'));
    const hook = await call('admin', 'POST', { action: 'webhook.save', data: { name: 'Order relay', url: 'https://example.com/kdt-hook', description: 'Integration test', events: ['order.created'], active: false } }, staffCookie, csrf);
    assert.equal(hook.response.status, 201, JSON.stringify(hook.data));
    assert.match(hook.data.secret, /^whsec_/);
    const rotated = await call('admin', 'POST', { action: 'webhook.rotate', data: { id: hook.data.id } }, staffCookie, csrf);
    assert.equal(rotated.response.status, 200, JSON.stringify(rotated.data));
    assert.notEqual(rotated.data.secret, hook.data.secret);
    assert.equal((await call('admin', 'POST', { action: 'webhook.delete', data: { id: hook.data.id } }, staffCookie, csrf)).response.status, 200);
    const apiClient = await call('admin', 'POST', { action: 'apiclient.create', data: { name: 'Reporting', scopes: ['catalog:read', 'orders:read', 'customers:read'], expiresAt: null } }, staffCookie, csrf);
    assert.equal(apiClient.response.status, 201, JSON.stringify(apiClient.data));
    assert.match(apiClient.data.key, /^kdt_live_/);
    const apiRow = (await admin.query('SELECT key_hash,key_prefix FROM aegis.api_clients WHERE tenant_id=$1 AND name=$2', [tenantId, 'Reporting'])).rows[0];
    assert.equal(apiRow.key_hash.length, 64);
    assert.notEqual(apiRow.key_hash, apiClient.data.key);
    const apiCustomers = await call('integrations/customers', 'GET', undefined, undefined, undefined, '192.0.2.51', { authorization: `Bearer ${apiClient.data.key}` });
    assert.equal(apiCustomers.response.status, 200, JSON.stringify(apiCustomers.data));
    assert.ok(apiCustomers.data.customers.some((entry: { email: string }) => entry.email === 'layla@example.test'));
    assert.equal((await call('admin', 'POST', { action: 'webhook.redeliver', data: { id: randomUUID() } }, staffCookie, csrf)).response.status, 404);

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

    console.log('Growth integration passed: booking, customer accounts, quotes, orders, announcements, encrypted provider settings, backup dry-run, categories/media, user lifecycle, email transports, webhooks and API clients.');
  } finally {
    await admin.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
