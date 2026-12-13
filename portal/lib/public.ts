import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { config } from './config';
import { database, transaction } from './db';
import { appendAudit } from './audit';
import { randomToken, tokenHash } from './crypto';
import { ApiError, body, checkOrigin, response, type CustomerAuth, type RequestContext } from './http';
import { rateLimit } from './auth';
import { locales } from './i18n';
import { sendTemplateEmail } from './email';
import { completePayment, createPaymentRecord, locatePaymentByProviderRef, paymentSettings, paymentStatusByToken, providerStatus, startCheckout, verifyStripeSignature, verifyZiinaSignature, ziinaIpAllowed } from './payments';
import { quoteCart, type CartLine } from './commerce';
import { dayBounds, depositCents, generateSlots, overlaps, zonedDateTime } from './availability';
import { withCustomer } from './customer';
import { businessDocumentPdf, documentFilename } from './documents';
import { publicInvoiceDocument, publicQuoteDocument } from './document-service';

type PublicService = { id: string; name: string; description: string; duration: number; priceCents: number; currency: string; depositRequired: boolean; depositCents: number };
async function publicTenant(): Promise<string | null> {
 const { rows } = await database().query('SELECT aegis.public_tenant() AS id');
 return rows[0]?.id ?? null;
}
function moneyLabel(cents: number, currency: string, locale = 'en') { try { return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; } }
function timeLabel(value: Date, timeZone: string, locale = 'en') { try { return new Intl.DateTimeFormat(locale, { timeZone, hour: 'numeric', minute: '2-digit' }).format(value); } catch { return value.toISOString().slice(11, 16); } }
async function optionalCustomer(context: RequestContext): Promise<CustomerAuth | null> {
 try { return await withCustomer(context, async (_client, auth) => auth); } catch (error) { if (error instanceof ApiError && error.status === 401) return null; throw error; }
}
export async function publicConfig(): Promise<Response> {
 const tenant = await publicTenant();
 if (!tenant) return response({ brand: { name: 'KOKO DID THAT', primary: '#0D0D0D', secondary: '#F5EBE0', accent: '#D4AF37' }, slides: [], services: [], catalog: [], categories: [], booking: null, checkout: null, payments: { stripe: false, ziina: false }, locales, initialized: false });
 const data = await transaction(tenant, async client => {
  const brand = (await client.query('SELECT name,primary_color AS primary,secondary_color AS secondary,accent_color AS accent FROM aegis.brand_settings WHERE tenant_id=$1', [tenant])).rows[0] ?? { name: 'KOKO DID THAT', primary: '#0D0D0D', secondary: '#F5EBE0', accent: '#D4AF37' };
  const slides = (await client.query("SELECT id,eyebrow,title,body,image_url AS \"imageUrl\",cta_label AS \"ctaLabel\",cta_url AS \"ctaUrl\" FROM aegis.login_slides WHERE tenant_id=$1 AND active=true AND (starts_at IS NULL OR starts_at<=clock_timestamp()) AND (ends_at IS NULL OR ends_at>=clock_timestamp()) ORDER BY sort_order,created_at", [tenant])).rows;
  const settings = (await client.query('SELECT * FROM aegis.booking_settings WHERE tenant_id=$1', [tenant])).rows[0] ?? { interval_minutes: 30, deposit_required: false, deposit_type: 'percentage', deposit_value: 25, public_availability: true, timezone: 'Asia/Dubai' };
  const services: PublicService[] = (await client.query("SELECT id,name,description,duration_minutes AS duration,price_cents AS \"priceCents\",currency,deposit_required AS \"depositRequired\",deposit_type AS \"depositType\",deposit_value AS \"depositValue\" FROM aegis.services WHERE tenant_id=$1 AND active=true ORDER BY name", [tenant])).rows.map((s: Record<string, unknown>) => {
   const required = s.depositRequired === null || s.depositRequired === undefined ? Boolean(settings.deposit_required) : Boolean(s.depositRequired);
   const type = (s.depositType ?? settings.deposit_type) === 'fixed' ? 'fixed' : 'percentage';
   const value = Number(s.depositValue ?? settings.deposit_value);
   return { id: String(s.id), name: String(s.name), description: String(s.description ?? ''), duration: Number(s.duration), priceCents: Number(s.priceCents), currency: String(s.currency), depositRequired: required, depositCents: depositCents(Number(s.priceCents), required, type, value) };
  });
  const catalog = (await client.query("SELECT id,name,description,kind,price_cents AS \"priceCents\",currency,category_id AS \"categoryId\",slug,image_url AS \"imageUrl\",sku FROM aegis.catalog_items WHERE tenant_id=$1 AND active=true ORDER BY sort_order,name", [tenant])).rows;
  const categories = (await client.query("SELECT id,name,slug,description,image_url AS \"imageUrl\" FROM aegis.catalog_categories WHERE tenant_id=$1 AND active=true ORDER BY sort_order,name", [tenant])).rows;
  const checkout = (await client.query('SELECT orders_enabled AS "ordersEnabled",checkout_mode AS "checkoutMode",tax_rate AS "taxRate",deposit_percent AS "depositPercent",min_order_cents AS "minOrderCents",success_message AS "successMessage",custom_fields AS "customFields" FROM aegis.checkout_settings WHERE tenant_id=$1', [tenant])).rows[0] ?? null;
  const payments = await providerStatus(tenant);
  const tenantSettings = (await client.query('SELECT locale_overrides AS "localeOverrides" FROM aegis.tenant_settings WHERE tenant_id=$1', [tenant])).rows[0] ?? { localeOverrides: {} };
  return { brand, slides, services, catalog, categories, booking: { enabled: Boolean(settings.public_availability), interval: settings.interval_minutes, timezone: settings.timezone, depositRequired: Boolean(settings.deposit_required) }, checkout, payments, locales, localeOverrides: tenantSettings.localeOverrides ?? {}, initialized: true };
 });
 return response(data);
}
export async function publicAvailability(context: RequestContext): Promise<Response> {
 const params = new URL(context.request.url).searchParams;
 const serviceId = params.get('serviceId') ?? '', date = params.get('date') ?? '';
 if (!/^[0-9a-f-]{36}$/i.test(serviceId) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T12:00:00Z`))) throw new ApiError(400, 'Choose a valid service and date');
 const tenant = await publicTenant(); if (!tenant) throw new ApiError(503, 'The atelier is not initialized');
 const result = await transaction(tenant, client => availabilityFor(client, tenant, serviceId, date));
 return response(result);
}
async function availabilityFor(client: PoolClient, tenant: string, serviceId: string, date: string) {
 const settings = (await client.query('SELECT * FROM aegis.booking_settings WHERE tenant_id=$1', [tenant])).rows[0];
 if (!settings) throw new ApiError(404, 'Booking is not configured');
 if (!settings.public_availability) return { enabled: false, date, timezone: settings.timezone, slots: [] };
 const service = (await client.query('SELECT id,name,duration_minutes AS duration,price_cents AS "priceCents",currency,deposit_required AS "depositRequired",deposit_type AS "depositType",deposit_value AS "depositValue",booking_interval_minutes AS "bookingInterval",buffer_minutes AS "buffer" FROM aegis.services WHERE id=$1 AND tenant_id=$2 AND active=true', [serviceId, tenant])).rows[0];
 if (!service) throw new ApiError(404, 'Service not found');
 const today = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
 const max = new Date(`${today}T12:00:00Z`); max.setUTCDate(max.getUTCDate() + Number(settings.max_advance_days));
 if (date < today || date > max.toISOString().slice(0, 10)) return { enabled: true, date, timezone: settings.timezone, slots: [] };
 const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
 const exception = (await client.query('SELECT closed,start_time AS "startTime",end_time AS "endTime" FROM aegis.availability_exceptions WHERE tenant_id=$1 AND date=$2 ORDER BY created_at DESC LIMIT 1', [tenant, date])).rows[0];
 if (exception?.closed) return { enabled: true, date, timezone: settings.timezone, slots: [] };
 let windows: { startTime: string; endTime: string }[] = [];
 if (exception?.startTime && exception?.endTime) windows = [{ startTime: exception.startTime, endTime: exception.endTime }];
 else windows = (await client.query('SELECT start_time AS "startTime",end_time AS "endTime" FROM aegis.availability_windows WHERE tenant_id=$1 AND weekday=$2 AND active=true ORDER BY start_time', [tenant, weekday])).rows;
 const explicit = (await client.query('SELECT start_time AS "startTime",end_time AS "endTime",capacity FROM aegis.availability_slots WHERE tenant_id=$1 AND date=$2 AND active=true AND (service_id IS NULL OR service_id=$3) ORDER BY start_time', [tenant, date, serviceId])).rows;
 if (!windows.length && !explicit.length) return { enabled: true, date, timezone: settings.timezone, slots: [] };
 const { start: dayStart, end: dayEnd } = dayBounds(date, settings.timezone);
 const bookings = (await client.query("SELECT starts_at AS \"startsAt\",ends_at AS \"endsAt\" FROM aegis.appointments WHERE tenant_id=$1 AND status<>'cancelled' AND starts_at<$2 AND ends_at>$3", [tenant, dayEnd.toISOString(), dayStart.toISOString()])).rows;
 const interval = Number(service.bookingInterval ?? settings.interval_minutes), buffer = Number(service.buffer ?? settings.buffer_minutes);
 const leadCutoff = Date.now() + Number(settings.lead_time_minutes) * 60000;
 const candidates: { start: string; end: string; capacity: number }[] = explicit.length ? explicit.map((s: Record<string, unknown>) => ({ start: String(s.startTime), end: String(s.endTime), capacity: Number(s.capacity) })) : windows.flatMap(w => generateSlots(w, interval, Number(service.duration) + buffer)).map(s => ({ ...s, capacity: 1 }));
 const slots = candidates.flatMap(slot => {
  const start = zonedDateTime(date, slot.start, settings.timezone), end = zonedDateTime(date, slot.end, settings.timezone);
  if (!Number.isFinite(start.getTime()) || start.getTime() < leadCutoff) return [];
  const occupied = bookings.filter((b: Record<string, unknown>) => overlaps(start.getTime(), end.getTime(), new Date(String(b.startsAt)).getTime(), new Date(String(b.endsAt)).getTime())).length;
  if (occupied >= slot.capacity) return [];
  return [{ start: start.toISOString(), end: end.toISOString(), label: timeLabel(start, settings.timezone) }];
 });
 return { enabled: true, date, timezone: settings.timezone, service: { id: service.id, name: service.name, duration: Number(service.duration), priceCents: Number(service.priceCents), currency: service.currency }, slots };
}
const bookingInput = z.object({ serviceId: z.uuid(), startsAt: z.iso.datetime({ offset: true }), name: z.string().trim().min(2).max(100), email: z.email().max(254).transform(v => v.trim().toLowerCase()), phone: z.string().trim().max(40).default(''), notes: z.string().trim().max(1000).default(''), provider: z.enum(['stripe','ziina']).optional() }).strict();
export async function createPublicBooking(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'public_booking');
 const input = await body(context.request, bookingInput);
 const tenant = await publicTenant(); if (!tenant) throw new ApiError(503, 'The atelier is not initialized');
 const account = await optionalCustomer(context);
 const booking = await transaction(tenant, async client => {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: (await client.query('SELECT timezone FROM aegis.booking_settings WHERE tenant_id=$1', [tenant])).rows[0]?.timezone ?? 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(input.startsAt));
  const availability = await availabilityFor(client, tenant, input.serviceId, date);
  const chosen = availability.slots.find((slot: { start: string }) => new Date(slot.start).getTime() === new Date(input.startsAt).getTime());
  if (!chosen) throw new ApiError(409, 'That time is no longer available. Please choose another.');
  const service = (await client.query('SELECT id,name,duration_minutes AS duration,price_cents AS "priceCents",currency,deposit_required AS "depositRequired",deposit_type AS "depositType",deposit_value AS "depositValue" FROM aegis.services WHERE id=$1 AND tenant_id=$2 AND active=true', [input.serviceId, tenant])).rows[0];
  if (!service) throw new ApiError(404, 'Service not found');
  const settings = (await client.query('SELECT deposit_required,deposit_type,deposit_value,timezone FROM aegis.booking_settings WHERE tenant_id=$1', [tenant])).rows[0];
  const required = service.depositRequired === null || service.depositRequired === undefined ? Boolean(settings?.deposit_required) : Boolean(service.depositRequired);
  const type = (service.depositType ?? settings?.deposit_type) === 'fixed' ? 'fixed' : 'percentage';
  const amount = depositCents(Number(service.priceCents), required, type, Number(service.depositValue ?? settings?.deposit_value ?? 0));
  let customerId: string;
  if (account) {
   const { rows } = await client.query('SELECT id FROM aegis.customers WHERE tenant_id=$1 AND customer_account_id=$2 LIMIT 1', [tenant, account.customerId]);
   customerId = rows[0]?.id;
   if (!customerId) { customerId = randomUUID(); await client.query('INSERT INTO aegis.customers(id,tenant_id,name,email,phone,customer_account_id) VALUES($1,$2,$3,$4,$5,$6)', [customerId, tenant, input.name, input.email, input.phone, account.customerId]); }
  } else {
   const { rows } = await client.query('SELECT id FROM aegis.customers WHERE tenant_id=$1 AND lower(email)=lower($2) LIMIT 1', [tenant, input.email]);
   customerId = rows[0]?.id;
   if (!customerId) { customerId = randomUUID(); await client.query('INSERT INTO aegis.customers(id,tenant_id,name,email,phone) VALUES($1,$2,$3,$4,$5)', [customerId, tenant, input.name, input.email, input.phone]); }
  }
  const id = randomUUID(), publicRef = randomToken();
  await client.query("INSERT INTO aegis.appointments(id,tenant_id,customer_id,service_id,starts_at,ends_at,status,customer_account_id,notes,deposit_cents,payment_status,public_ref) VALUES($1,$2,$3,$4,$5,$6,'scheduled',$7,$8,$9,$10,$11)", [id, tenant, customerId, service.id, chosen.start, new Date(new Date(chosen.start).getTime() + Number(service.duration) * 60000).toISOString(), account?.customerId ?? null, input.notes, amount, amount > 0 ? 'pending' : 'not_required', tokenHash(publicRef)]);
  await appendAudit(client, { tenantId: tenant, actorId: account?.customerId, ip: context.ip, correlationId: context.correlationId }, { action: 'booking.created', resource: `appointment:${id}`, outcome: 'success', metadata: { serviceId: service.id, depositCents: amount } });
  return { id, publicRef, customerId, customerEmail: input.email, customerName: input.name, serviceName: service.name, startsAt: chosen.start, endsAt: new Date(new Date(chosen.start).getTime() + Number(service.duration) * 60000).toISOString(), amount, currency: service.currency, timezone: settings?.timezone ?? 'Asia/Dubai' };
 });
 let redirectUrl: string | undefined;
 if (booking.amount > 0) {
  const providers = await providerStatus(tenant);
  if (!input.provider || !providers[input.provider]) throw new ApiError(503, 'A payment provider must be configured to accept this deposit');
  const payment = await createPaymentRecord({ tenantId: tenant, customerId: booking.customerId, appointmentId: booking.id, provider: input.provider, amountCents: booking.amount, currency: booking.currency, description: `Deposit · ${booking.serviceName}` });
  try {
   const checkout = await startCheckout({ tenantId: tenant, paymentId: payment.id, provider: input.provider, successUrl: `${config().origin}/payment/return?payment=${payment.id}&token=${payment.receiptToken}&kind=booking`, cancelUrl: `${config().origin}/book?cancelled=1`, customerEmail: booking.customerEmail });
   redirectUrl = checkout.redirectUrl;
  } catch (error) {
   await transaction(tenant, client => client.query("UPDATE aegis.appointments SET status='cancelled',payment_status='failed' WHERE id=$1 AND tenant_id=$2", [booking.id, tenant]));
   throw error;
  }
 }
 await sendTemplateEmail({ tenantId: tenant, to: booking.customerEmail, templateKey: 'booking_confirmation', variables: { business_name: 'KOKO DID THAT', customer_name: booking.customerName, service_name: booking.serviceName, appointment_time: `${new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: booking.timezone }).format(new Date(booking.startsAt))}`, reference: booking.id.slice(0, 8).toUpperCase() } }).catch(() => undefined);
 return response({ appointment: { id: booking.id, startsAt: booking.startsAt, endsAt: booking.endsAt, serviceName: booking.serviceName, depositCents: booking.amount, currency: booking.currency }, token: booking.publicRef, redirectUrl }, 201);
}
export async function publicBookingStatus(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(404, 'Booking not found');
 const { rows } = await database().query('SELECT * FROM aegis.appointment_scope($1)', [tokenHash(token)]);
 if (!rows.length) throw new ApiError(404, 'Booking not found');
 const data = await transaction(rows[0].tenant_id, async client => {
  const a = (await client.query("SELECT a.id,s.name AS \"serviceName\",a.starts_at AS \"startsAt\",a.ends_at AS \"endsAt\",a.status,a.payment_status AS \"paymentStatus\",a.deposit_cents AS \"depositCents\",b.name AS \"businessName\" FROM aegis.appointments a JOIN aegis.services s ON s.id=a.service_id AND s.tenant_id=a.tenant_id LEFT JOIN aegis.brand_settings b ON b.tenant_id=a.tenant_id WHERE a.id=$1 AND a.tenant_id=$2", [rows[0].appointment_id, rows[0].tenant_id])).rows[0];
  return a ?? null;
 });
 if (!data) throw new ApiError(404, 'Booking not found');
 return response({ appointment: data });
}
const orderInput = z.object({ items: z.array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(99) }).strict()).min(1).max(50), discountCode: z.string().trim().max(40).default(''), name: z.string().trim().min(2).max(100), email: z.email().max(254).transform(v => v.trim().toLowerCase()), phone: z.string().trim().max(40).default(''), notes: z.string().trim().max(1000).default(''), customFields: z.record(z.string().max(60), z.string().max(500)).default({}), provider: z.enum(['stripe','ziina']).optional() }).strict();
export async function publicCartQuote(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'public_cart');
 const input = await body(context.request, z.object({ items: z.array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(99) }).strict()).min(1).max(50), discountCode: z.string().trim().max(40).default('') }).strict());
 const tenant = await publicTenant(); if (!tenant) throw new ApiError(503, 'The atelier is not initialized');
 const quote = await transaction(tenant, client => quoteCart(client, tenant, input.items as CartLine[], input.discountCode));
 return response({ cart: quote });
}
export async function createPublicOrder(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'public_order');
 const input = await body(context.request, orderInput);
 const tenant = await publicTenant(); if (!tenant) throw new ApiError(503, 'The atelier is not initialized');
 const account = await optionalCustomer(context);
 const order = await transaction(tenant, async client => {
  const cart = await quoteCart(client, tenant, input.items as CartLine[], input.discountCode);
  if (cart.checkoutMode === 'request' || cart.totalCents === 0) {
   // No payment needed. Keep the order in the first configured workflow status.
  }
  const id = randomUUID(), publicToken = randomToken();
  const { rows: seq } = await client.query('SELECT count(*)::int + 1 AS n FROM aegis.orders WHERE tenant_id=$1', [tenant]);
  const number = `KDT-O-${new Date().getUTCFullYear()}-${String(seq[0].n).padStart(6, '0')}`;
  let customerId: string | null = null;
  if (account) { const { rows } = await client.query('SELECT id FROM aegis.customers WHERE tenant_id=$1 AND customer_account_id=$2 LIMIT 1', [tenant, account.customerId]); customerId = rows[0]?.id ?? null; }
  if (!customerId) { const { rows } = await client.query('SELECT id FROM aegis.customers WHERE tenant_id=$1 AND lower(email)=lower($2) LIMIT 1', [tenant, input.email]); customerId = rows[0]?.id ?? null; }
  if (!customerId) { customerId = randomUUID(); await client.query('INSERT INTO aegis.customers(id,tenant_id,name,email,phone,customer_account_id) VALUES($1,$2,$3,$4,$5,$6)', [customerId, tenant, input.name, input.email, input.phone, account?.customerId ?? null]); }
  const status = (await client.query('SELECT statuses FROM aegis.checkout_settings WHERE tenant_id=$1', [tenant])).rows[0]?.statuses?.[0] ?? 'new';
  await client.query("INSERT INTO aegis.orders(id,tenant_id,customer_id,number,status,currency,subtotal_cents,tax_cents,total_cents,deposit_cents,discount_cents,discount_code,discount_type,payment_status,customer_name,customer_email,customer_phone,notes,custom_fields,public_token_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)", [id, tenant, customerId, number, status, cart.currency, cart.subtotalCents, cart.taxCents, cart.totalCents, cart.depositCents, cart.discountCents, cart.discount?.code ?? '', cart.discount?.kind ?? '', cart.totalCents === 0 ? 'not_required' : cart.checkoutMode === 'request' ? 'not_required' : 'pending', input.name, input.email, input.phone, input.notes, JSON.stringify(input.customFields), tokenHash(publicToken)]);
  for (const item of cart.items) await client.query('INSERT INTO aegis.order_items(id,tenant_id,order_id,catalog_item_id,description,quantity,unit_price_cents,total_cents) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), tenant, id, item.id, item.name, item.quantity, item.unitPriceCents, item.totalCents]);
  await client.query("INSERT INTO aegis.order_status_events(id,tenant_id,order_id,status,note,actor_kind,actor_id) VALUES($1,$2,$3,$4,'Order placed','customer',$5)", [randomUUID(), tenant, id, status, account?.customerId ?? null]);
  if (cart.discount?.code) await client.query('UPDATE aegis.discount_codes SET usage_count=usage_count+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND upper(code)=upper($2)', [tenant, cart.discount.code]);
  await appendAudit(client, { tenantId: tenant, actorId: account?.customerId, ip: context.ip, correlationId: context.correlationId }, { action: 'order.created', resource: `order:${id}`, outcome: 'success', metadata: { totalCents: cart.totalCents, discountCode: cart.discount?.code ?? '' } });
  return { id, number, publicToken, customerId, cart, email: input.email, name: input.name };
 });
 let redirectUrl: string | undefined;
 if (order.cart.totalCents > 0 && order.cart.checkoutMode !== 'request') {
  const providers = await providerStatus(tenant);
  if (!input.provider || !providers[input.provider]) throw new ApiError(503, 'A payment provider must be configured for this checkout');
  const amount = order.cart.checkoutMode === 'deposit' ? order.cart.depositCents : order.cart.totalCents;
  const payment = await createPaymentRecord({ tenantId: tenant, customerId: order.customerId, orderId: order.id, provider: input.provider, amountCents: amount, currency: order.cart.currency, description: `Order ${order.number}` });
  const checkout = await startCheckout({ tenantId: tenant, paymentId: payment.id, provider: input.provider, successUrl: `${config().origin}/payment/return?payment=${payment.id}&token=${payment.receiptToken}&kind=order`, cancelUrl: `${config().origin}/order?cancelled=1`, customerEmail: order.email });
  redirectUrl = checkout.redirectUrl;
 }
 await sendTemplateEmail({ tenantId: tenant, to: order.email, templateKey: 'order_confirmation', variables: { business_name: 'KOKO DID THAT', customer_name: order.name, order_number: order.number, total: moneyLabel(order.cart.totalCents, order.cart.currency), status: 'Received' } }).catch(() => undefined);
 return response({ order: { id: order.id, number: order.number, totalCents: order.cart.totalCents, currency: order.cart.currency, depositCents: order.cart.depositCents, status: 'new' }, token: order.publicToken, redirectUrl }, 201);
}
export async function publicOrderStatus(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(404, 'Order not found');
 const { rows } = await database().query('SELECT * FROM aegis.order_scope($1)', [tokenHash(token)]);
 if (!rows.length) throw new ApiError(404, 'Order not found');
 const data = await transaction(rows[0].tenant_id, async client => {
  const order = (await client.query('SELECT id,number,status,currency,subtotal_cents AS "subtotalCents",tax_cents AS "taxCents",total_cents AS "totalCents",discount_cents AS "discountCents",discount_code AS "discountCode",payment_status AS "paymentStatus",customer_name AS "customerName",notes,created_at AS "createdAt" FROM aegis.orders WHERE id=$1 AND tenant_id=$2', [rows[0].order_id, rows[0].tenant_id])).rows[0];
  if (!order) return null;
  const items = (await client.query('SELECT description,quantity,unit_price_cents AS "unitPriceCents",total_cents AS "totalCents" FROM aegis.order_items WHERE order_id=$1 AND tenant_id=$2 ORDER BY description', [rows[0].order_id, rows[0].tenant_id])).rows;
  return { ...order, items };
 });
 if (!data) throw new ApiError(404, 'Order not found');
 return response({ order: data });
}
export async function publicQuote(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(404, 'Quote not found');
 const { rows } = await database().query('SELECT * FROM aegis.quote_scope($1)', [tokenHash(token)]);
 if (!rows.length) throw new ApiError(404, 'Quote not found');
 const data = await transaction(rows[0].tenant_id, async client => {
  const quote = (await client.query('SELECT q.id,q.number,q.title,q.notes,q.status,q.currency,q.subtotal_cents AS "subtotalCents",q.tax_cents AS "taxCents",q.total_cents AS "totalCents",q.deposit_cents AS "depositCents",q.expires_at AS "expiresAt",q.created_at AS "createdAt",COALESCE(NULLIF(a.preferred_name,\'\'),NULLIF(a.first_name,\'\'),c.name,\'Client\') AS "customerName",b.name AS "businessName" FROM aegis.quotes q LEFT JOIN aegis.customers c ON c.id=q.customer_id AND c.tenant_id=q.tenant_id LEFT JOIN aegis.customer_accounts a ON a.id=c.customer_account_id AND a.tenant_id=c.tenant_id LEFT JOIN aegis.brand_settings b ON b.tenant_id=q.tenant_id WHERE q.id=$1 AND q.tenant_id=$2', [rows[0].quote_id, rows[0].tenant_id])).rows[0];
  if (!quote) return null;
  const items = (await client.query('SELECT description,quantity,unit_price_cents AS "unitPriceCents",total_cents AS "totalCents" FROM aegis.quote_items WHERE quote_id=$1 AND tenant_id=$2 ORDER BY sort_order', [rows[0].quote_id, rows[0].tenant_id])).rows;
  return { ...quote, items, providers: await providerStatus(rows[0].tenant_id) };
 });
 if (!data) throw new ApiError(404, 'Quote not found');
 return response({ quote: data });
}
export async function acceptPublicQuote(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'public_quote_accept');
 const input = await body(context.request, z.object({ provider: z.enum(['stripe','ziina']).optional() }).strict());
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(404, 'Quote not found');
 const { rows } = await database().query('SELECT * FROM aegis.quote_scope($1)', [tokenHash(token)]);
 if (!rows.length) throw new ApiError(404, 'Quote not found');
 const quote = await transaction(rows[0].tenant_id, async client => (await client.query("SELECT id,customer_id,number,total_cents AS \"totalCents\",deposit_cents AS \"depositCents\",currency,status,expires_at AS \"expiresAt\" FROM aegis.quotes WHERE id=$1 AND tenant_id=$2 FOR UPDATE", [rows[0].quote_id, rows[0].tenant_id])).rows[0]);
 if (!quote) throw new ApiError(404, 'Quote not found');
 if (quote.status === 'accepted') return response({ accepted: true, alreadyAccepted: true });
 if (quote.expiresAt && new Date(quote.expiresAt).getTime() < Date.now()) throw new ApiError(410, 'This quote has expired');
 if (Number(quote.depositCents) > 0) {
  const providers = await providerStatus(rows[0].tenant_id);
  if (!input.provider || !providers[input.provider]) throw new ApiError(503, 'A payment provider must be configured to accept this quote');
  const payment = await createPaymentRecord({ tenantId: rows[0].tenant_id, customerId: quote.customer_id, quoteId: quote.id, provider: input.provider, amountCents: Number(quote.depositCents), currency: quote.currency, description: `Deposit · Quote ${quote.number}` });
  const checkout = await startCheckout({ tenantId: rows[0].tenant_id, paymentId: payment.id, provider: input.provider, successUrl: `${config().origin}/payment/return?payment=${payment.id}&token=${payment.receiptToken}&kind=quote`, cancelUrl: `${config().origin}/quote?cancelled=1` });
  return response({ accepted: false, paymentRequired: true, redirectUrl: checkout.redirectUrl });
 }
 await transaction(rows[0].tenant_id, async client => {
  await client.query("UPDATE aegis.quotes SET status='accepted',accepted_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2", [quote.id, rows[0].tenant_id]);
  await appendAudit(client, { tenantId: rows[0].tenant_id, ip: context.ip, correlationId: context.correlationId }, { action: 'quote.accepted', resource: `quote:${quote.id}`, outcome: 'success' });
 });
 return response({ accepted: true });
}
export async function publicQuotePdf(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 const document = await publicQuoteDocument(token);
 if (!document) throw new ApiError(404, 'Quote not found');
 const pdf = businessDocumentPdf(document);
 const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
 return new Response(body, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${documentFilename('quote', document.number)}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function publicInvoice(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(404, 'Invoice not found');
 const { rows } = await database().query('SELECT * FROM aegis.invoice_scope($1)', [tokenHash(token)]);
 if (!rows.length) throw new ApiError(404, 'Invoice not found');
 const data = await transaction(rows[0].tenant_id, async client => {
  const invoice = (await client.query('SELECT i.id,i.number,i.status,i.currency,i.subtotal_cents AS "subtotalCents",i.tax_cents AS "taxCents",i.total_cents AS "totalCents",i.notes,i.due_at AS "dueAt",i.issued_at AS "issuedAt",i.paid_at AS "paidAt",i.created_at AS "createdAt",COALESCE(NULLIF(a.preferred_name,\'\'),NULLIF(a.first_name,\'\'),c.name,\'Client\') AS "customerName",b.name AS "businessName" FROM aegis.invoices i LEFT JOIN aegis.customers c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id LEFT JOIN aegis.customer_accounts a ON a.id=c.customer_account_id AND a.tenant_id=c.tenant_id LEFT JOIN aegis.brand_settings b ON b.tenant_id=i.tenant_id WHERE i.id=$1 AND i.tenant_id=$2', [rows[0].invoice_id, rows[0].tenant_id])).rows[0];
  if (!invoice) return null;
  const items = (await client.query('SELECT description,quantity,unit_price_cents AS "unitPriceCents",total_cents AS "totalCents" FROM aegis.invoice_items WHERE invoice_id=$1 AND tenant_id=$2 ORDER BY sort_order', [rows[0].invoice_id, rows[0].tenant_id])).rows;
  return { ...invoice, items, providers: await providerStatus(rows[0].tenant_id) };
 });
 if (!data) throw new ApiError(404, 'Invoice not found');
 return response({ invoice: data });
}
export async function publicInvoicePdf(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 const document = await publicInvoiceDocument(token);
 if (!document) throw new ApiError(404, 'Invoice not found');
 const pdf = businessDocumentPdf(document);
 const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
 return new Response(body, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${documentFilename('invoice', document.number)}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function payPublicInvoice(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'public_invoice_pay');
 const input = await body(context.request, z.object({ provider: z.enum(['stripe','ziina']) }).strict());
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(404, 'Invoice not found');
 const { rows } = await database().query('SELECT * FROM aegis.invoice_scope($1)', [tokenHash(token)]);
 if (!rows.length) throw new ApiError(404, 'Invoice not found');
 const providers = await providerStatus(rows[0].tenant_id);
 if (!providers[input.provider]) throw new ApiError(503, 'The selected payment provider is not configured');
 const prepared = await transaction(rows[0].tenant_id, async client => {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`invoice-payment:${rows[0].invoice_id}`]);
  const invoice = (await client.query('SELECT i.id,i.customer_id AS "customerId",i.number,i.total_cents AS "totalCents",i.currency,i.status,i.due_at AS "dueAt",COALESCE(c.email,\'\') AS "customerEmail" FROM aegis.invoices i LEFT JOIN aegis.customers c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id WHERE i.id=$1 AND i.tenant_id=$2 FOR UPDATE OF i', [rows[0].invoice_id, rows[0].tenant_id])).rows[0];
  if (!invoice) return { kind: 'missing' as const };
  if (invoice.status === 'paid') return { kind: 'paid' as const };
  if (invoice.status !== 'issued') return { kind: 'not_payable' as const };
  if (Number(invoice.totalCents) <= 0) return { kind: 'zero' as const };
  const active = (await client.query("SELECT id,status,created_at AS \"createdAt\" FROM aegis.payments WHERE tenant_id=$1 AND invoice_id=$2 AND status IN ('pending','completed') ORDER BY created_at DESC LIMIT 1", [rows[0].tenant_id, invoice.id])).rows[0];
  if (active?.status === 'completed') return { kind: 'paid' as const };
  if (active) {
   const ageMinutes = (Date.now() - new Date(active.createdAt).getTime()) / 60000;
   if (ageMinutes < 30) return { kind: 'pending' as const };
   await client.query("UPDATE aegis.payments SET status='failed',updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2 AND status='pending'", [active.id, rows[0].tenant_id]);
   await appendAudit(client, { tenantId: rows[0].tenant_id, ip: context.ip, correlationId: context.correlationId }, { action: 'payment.checkout_expired', resource: `payment:${active.id}`, outcome: 'success', metadata: { invoiceId: String(invoice.id) } });
  }
  const payment = await createPaymentRecord({ tenantId: rows[0].tenant_id, customerId: invoice.customerId, invoiceId: invoice.id, provider: input.provider, amountCents: Number(invoice.totalCents), currency: invoice.currency, description: `Invoice ${invoice.number}` }, client);
  return { kind: 'ready' as const, invoice, payment };
 });
 if (prepared.kind === 'missing') throw new ApiError(404, 'Invoice not found');
 if (prepared.kind === 'paid') return response({ paid: true, alreadyPaid: true });
 if (prepared.kind === 'not_payable') throw new ApiError(409, 'This invoice is not payable');
 if (prepared.kind === 'zero') throw new ApiError(400, 'This invoice has no amount due');
 if (prepared.kind === 'pending') throw new ApiError(409, 'A payment for this invoice is already in progress. Please complete it or try again in 30 minutes.');
 const { invoice, payment } = prepared;
 let checkout;
 try {
  checkout = await startCheckout({ tenantId: rows[0].tenant_id, paymentId: payment.id, provider: input.provider, successUrl: `${config().origin}/payment/return?payment=${payment.id}&token=${payment.receiptToken}&kind=invoice&next=${encodeURIComponent(`/invoice/${token}`)}`, cancelUrl: `${config().origin}/invoice/${token}?cancelled=1`, customerEmail: invoice.customerEmail || undefined });
 } catch {
  await transaction(rows[0].tenant_id, client => client.query("UPDATE aegis.payments SET status='failed',updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2 AND status='pending'", [payment.id, rows[0].tenant_id])).catch(() => undefined);
  throw new ApiError(502, 'The payment provider could not start checkout. Please try again.');
 }
 return response({ paid: false, paymentRequired: true, redirectUrl: checkout.redirectUrl });
}
async function rawBody(request: Request, limit = 262144): Promise<string> {
 const declared = Number(request.headers.get('content-length') ?? 0); if (declared > limit) throw new ApiError(413, 'Request too large');
 if (!request.body) return '';
 const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
 while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > limit) { await reader.cancel(); throw new ApiError(413, 'Request too large'); } chunks.push(value); }
 return Buffer.concat(chunks).toString('utf8');
}
export async function stripeWebhook(context: RequestContext): Promise<Response> {
 const payload = await rawBody(context.request);
 let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
 try { event = JSON.parse(payload) as typeof event; } catch { throw new ApiError(400, 'Invalid webhook payload'); }
 const object = event.data?.object;
 const paymentId = String((object?.metadata as Record<string, unknown> | undefined)?.payment_id ?? object?.client_reference_id ?? '');
 if (!/^[0-9a-f-]{36}$/i.test(paymentId)) throw new ApiError(400, 'Unknown payment');
 const located = await transaction(await publicTenant() ?? '', async client => (await client.query('SELECT tenant_id FROM aegis.payments WHERE id=$1', [paymentId])).rows[0]);
 if (!located) throw new ApiError(400, 'Unknown payment');
 const settings = await paymentSettings(located.tenant_id);
 if (!settings?.stripeWebhookSecretEnc) throw new ApiError(503, 'Webhook not configured');
 const secret = (await import('./crypto')).decryptValue(settings.stripeWebhookSecretEnc, 'payments.stripe.webhook');
 if (!verifyStripeSignature(payload, context.request.headers.get('stripe-signature'), secret)) throw new ApiError(403, 'Invalid webhook signature');
 if (event.type === 'checkout.session.completed' && object) {
  const amount = Number(object.amount_total ?? 0), currency = String(object.currency ?? '').toUpperCase(), ref = String(object.id ?? '');
  if (amount > 0 && ref) await completePayment({ tenantId: located.tenant_id, paymentId, providerRef: ref, amountCents: amount, currency, provider: 'stripe', ip: context.ip, correlationId: context.correlationId });
 }
 return response({ received: true });
}
export async function ziinaWebhook(context: RequestContext): Promise<Response> {
 if (!ziinaIpAllowed(context.ip)) throw new ApiError(403, 'Webhook source denied');
 const payload = await rawBody(context.request);
 let event: { event?: string; data?: Record<string, unknown> };
 try { event = JSON.parse(payload) as typeof event; } catch { throw new ApiError(400, 'Invalid webhook payload'); }
 const data = event.data;
 const ref = String(data?.id ?? '');
 if (!ref) throw new ApiError(400, 'Unknown payment');
 const located = await locatePaymentByProviderRef(ref);
 if (!located) return response({ received: true });
 const settings = await paymentSettings(located.tenantId);
 if (!settings?.ziinaWebhookSecretEnc) throw new ApiError(503, 'Webhook not configured');
 const secret = (await import('./crypto')).decryptValue(settings.ziinaWebhookSecretEnc, 'payments.ziina.webhook');
 if (!verifyZiinaSignature(payload, context.request.headers.get('x-hmac-signature'), secret)) throw new ApiError(403, 'Invalid webhook signature');
 if (event.event === 'payment_intent.status.updated' && data?.status === 'completed') await completePayment({ tenantId: located.tenantId, paymentId: located.paymentId, providerRef: ref, amountCents: Number(data.amount ?? 0), currency: String(data.currency_code ?? '').toUpperCase(), provider: 'ziina', ip: context.ip, correlationId: context.correlationId });
 return response({ received: true });
}
export async function publicPaymentStatus(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 const payment = await paymentStatusByToken(token);
 if (!payment) throw new ApiError(404, 'Payment not found');
 return response({ payment });
}
export async function emailPublicReceipt(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'public_receipt_email');
 const input = await body(context.request, z.object({ token: z.string().min(20).max(200) }).strict());
 if (!/^[A-Za-z0-9_-]{43}$/.test(input.token)) throw new ApiError(404, 'Receipt not found');
 const { rows } = await database().query('SELECT tenant_id,payment_id FROM aegis.receipt_scope($1)', [tokenHash(input.token)]);
 if (!rows.length) throw new ApiError(404, 'Receipt not found');
 const record = await transaction(rows[0].tenant_id, async client => (await client.query("SELECT p.status,p.receipt_number,p.amount_cents,p.currency,c.name AS customer_name,COALESCE(c.email,'') AS customer_email FROM aegis.payments p LEFT JOIN aegis.customers c ON c.id=p.customer_id AND c.tenant_id=p.tenant_id WHERE p.id=$1 AND p.tenant_id=$2", [rows[0].payment_id, rows[0].tenant_id])).rows[0]);
 if (!record || record.status !== 'completed' || !record.customer_email) throw new ApiError(404, 'Receipt not found');
 const result = await sendTemplateEmail({ tenantId: rows[0].tenant_id, to: record.customer_email, templateKey: 'payment_receipt', variables: { business_name: 'KOKO DID THAT', customer_name: record.customer_name ?? 'Client', amount: `${String(record.currency).toUpperCase()} ${(Number(record.amount_cents) / 100).toFixed(2)}`, receipt_number: record.receipt_number ?? '', receipt_url: `${config().origin}/receipt/${input.token}` } });
 if (!result.sent) throw new ApiError(503, 'Email delivery is not configured. Please download your receipt instead.');
 return response({ ok: true });
}
export async function publicReceipt(context: RequestContext): Promise<Response> {
 const token = new URL(context.request.url).searchParams.get('token') ?? '';
 const { receiptForToken, receiptFilename } = await import('./payments');
 const result = await receiptForToken(token);
 if (!result) throw new ApiError(404, 'Receipt not found');
 const body = result.pdf.buffer.slice(result.pdf.byteOffset, result.pdf.byteOffset + result.pdf.byteLength) as ArrayBuffer;
 return new Response(body, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${receiptFilename(result.receipt.receiptNumber)}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
