import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { config } from './config';
import { database, transaction } from './db';
import { decryptValue, encryptValue, randomToken, safeEqual, sha256Hex, tokenHash } from './crypto';
import { appendAudit } from './audit';
import { logError } from './logger';
import { sendTemplateEmail } from './email';
import { receiptPdf, type ReceiptData } from './receipt';
import { emitEvent } from './webhooks';

export type Provider = 'stripe' | 'ziina';
export type PaymentSettings = {
 stripeEnabled: boolean; stripePublishableKey: string; stripeSecretEnc: string; stripeWebhookSecretEnc: string;
 ziinaEnabled: boolean; ziinaTokenEnc: string; ziinaWebhookSecretEnc: string; ziinaTestMode: boolean; currency: string;
};
export async function paymentSettings(tenantId: string): Promise<PaymentSettings | null> {
 return transaction(tenantId, async client => {
  const { rows } = await client.query('SELECT * FROM aegis.payment_settings WHERE tenant_id=$1', [tenantId]);
  const r = rows[0]; if (!r) return null;
  return { stripeEnabled: r.stripe_enabled, stripePublishableKey: r.stripe_publishable_key, stripeSecretEnc: r.stripe_secret_enc, stripeWebhookSecretEnc: r.stripe_webhook_secret_enc, ziinaEnabled: r.ziina_enabled, ziinaTokenEnc: r.ziina_token_enc, ziinaWebhookSecretEnc: r.ziina_webhook_secret_enc, ziinaTestMode: r.ziina_test_mode, currency: r.currency };
 });
}
export async function providerStatus(tenantId: string): Promise<{ stripe: boolean; ziina: boolean; currency: string }> {
 const s = await paymentSettings(tenantId);
 return { stripe: Boolean(s?.stripeEnabled && s.stripeSecretEnc && s.stripeWebhookSecretEnc), ziina: Boolean(s?.ziinaEnabled && s.ziinaTokenEnc && s.ziinaWebhookSecretEnc), currency: s?.currency ?? 'AED' };
}
export async function createPaymentRecord(input: { tenantId: string; customerId?: string | null; appointmentId?: string | null; quoteId?: string | null; orderId?: string | null; invoiceId?: string | null; provider: Provider; amountCents: number; currency: string; description: string; }, providedClient?: PoolClient): Promise<{ id: string; receiptToken: string }> {
 const id = randomUUID(), receiptToken = randomToken();
 const insert = (client: PoolClient) => client.query(
  "INSERT INTO aegis.payments(id,tenant_id,customer_id,appointment_id,quote_id,order_id,invoice_id,provider,status,amount_cents,currency,description,receipt_token_hash,receipt_token_enc) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10,$11,$12,$13)",
  [id, input.tenantId, input.customerId ?? null, input.appointmentId ?? null, input.quoteId ?? null, input.orderId ?? null, input.invoiceId ?? null, input.provider, input.amountCents, input.currency.toUpperCase(), input.description.slice(0, 240), tokenHash(receiptToken), encryptValue(receiptToken, 'payments.receipt.token')],
 );
 if (providedClient) await insert(providedClient);
 else await transaction(input.tenantId, insert);
 return { id, receiptToken };
}
export async function startCheckout(input: { tenantId: string; paymentId: string; provider: Provider; successUrl: string; cancelUrl: string; customerEmail?: string }): Promise<{ redirectUrl: string; providerRef: string }> {
 const settings = await paymentSettings(input.tenantId);
 if (!settings) throw new Error('PAYMENTS_NOT_CONFIGURED');
 if (input.provider === 'stripe') {
  if (!settings.stripeEnabled || !settings.stripeSecretEnc) throw new Error('STRIPE_NOT_CONFIGURED');
  const payment = await transaction(input.tenantId, async client => (await client.query('SELECT amount_cents,currency,description FROM aegis.payments WHERE id=$1 AND tenant_id=$2', [input.paymentId, input.tenantId])).rows[0]);
  if (!payment) throw new Error('PAYMENT_NOT_FOUND');
  const body = new URLSearchParams();
  body.set('mode', 'payment');
  body.set('success_url', input.successUrl);
  body.set('cancel_url', input.cancelUrl);
  body.set('client_reference_id', input.paymentId);
  body.set('metadata[payment_id]', input.paymentId);
  body.set('line_items[0][quantity]', '1');
  body.set('line_items[0][price_data][currency]', String(payment.currency).toLowerCase());
  body.set('line_items[0][price_data][unit_amount]', String(payment.amount_cents));
  body.set('line_items[0][price_data][product_data][name]', String(payment.description).slice(0, 120));
  if (input.customerEmail) body.set('customer_email', input.customerEmail);
  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: `Bearer ${decryptValue(settings.stripeSecretEnc, 'payments.stripe.secret')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(15000) });
  const json = await response.json() as { id?: string; url?: string; error?: { message?: string } };
  if (!response.ok || !json.url || !json.id) { logError('stripe_checkout_failed', { status: response.status }); throw new Error('STRIPE_CHECKOUT_FAILED'); }
  await transaction(input.tenantId, client => client.query('UPDATE aegis.payments SET provider_ref=$1 WHERE id=$2 AND tenant_id=$3', [json.id, input.paymentId, input.tenantId]));
  return { redirectUrl: json.url, providerRef: json.id };
 }
 if (!settings.ziinaEnabled || !settings.ziinaTokenEnc) throw new Error('ZIINA_NOT_CONFIGURED');
 const payment = await transaction(input.tenantId, async client => (await client.query('SELECT amount_cents,currency,description FROM aegis.payments WHERE id=$1 AND tenant_id=$2', [input.paymentId, input.tenantId])).rows[0]);
 if (!payment) throw new Error('PAYMENT_NOT_FOUND');
 const response = await fetch('https://api-v2.ziina.com/api/payment_intent', {
  method: 'POST', headers: { Authorization: `Bearer ${decryptValue(settings.ziinaTokenEnc, 'payments.ziina.token')}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ amount: payment.amount_cents, currency_code: payment.currency, message: String(payment.description).slice(0, 120), success_url: input.successUrl, cancel_url: input.cancelUrl, failure_url: input.cancelUrl, test: settings.ziinaTestMode, expiry: Date.now() + 30 * 60 * 1000, allow_tips: false }),
  signal: AbortSignal.timeout(15000),
 });
 const json = await response.json() as { id?: string; redirect_url?: string; embedded_url?: string; latest_error?: { message?: string } };
 if (!response.ok || !json.id || (!json.redirect_url && !json.embedded_url)) { logError('ziina_checkout_failed', { status: response.status }); throw new Error('ZIINA_CHECKOUT_FAILED'); }
 await transaction(input.tenantId, client => client.query('UPDATE aegis.payments SET provider_ref=$1 WHERE id=$2 AND tenant_id=$3', [json.id, input.paymentId, input.tenantId]));
 return { redirectUrl: (json.redirect_url ?? json.embedded_url) as string, providerRef: json.id };
}
export function verifyStripeSignature(payload: string, header: string | null, secret: string, now = Math.floor(Date.now() / 1000)): boolean {
 if (!header || !secret) return false;
 const parts = header.split(',').map(v => v.trim());
 const timestamp = Number(parts.find(v => v.startsWith('t='))?.slice(2));
 if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > 300) return false;
 const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
 return parts.filter(v => v.startsWith('v1=')).some(v => { const candidate = v.slice(3); return candidate.length === expected.length && timingSafeEqual(Buffer.from(candidate), Buffer.from(expected)); });
}
export function verifyZiinaSignature(payload: string, header: string | null, secret: string): boolean {
 if (!header || !/^[a-f0-9]{64}$/i.test(header) || !secret) return false;
 const expected = createHmac('sha256', secret).update(payload).digest('hex');
 return safeEqual(header.toLowerCase(), expected);
}
const ZIINA_IPS = new Set(['3.29.184.186', '3.29.190.95', '20.233.47.127', '13.202.161.181']);
export function ziinaIpAllowed(ip: string): boolean {
 if (process.env.ZIINA_WEBHOOK_ALLOW_ANY_IP === '1') return true;
 return ZIINA_IPS.has(ip.replace(/^::ffff:/, ''));
}
export async function locatePaymentByProviderRef(providerRef: string): Promise<{ tenantId: string; paymentId: string } | null> {
 const { rows } = await database().query('SELECT * FROM aegis.payment_scope($1)', [providerRef]);
 return rows[0] ? { tenantId: rows[0].tenant_id, paymentId: rows[0].payment_id } : null;
}
export async function completePayment(input: { tenantId: string; paymentId: string; providerRef: string; amountCents: number; currency: string; provider: Provider; ip: string; correlationId: string }): Promise<{ receiptToken?: string; receipt?: ReceiptData; alreadyCompleted: boolean; duplicate?: boolean; invoiceId?: string }> {
 const result = await transaction(input.tenantId, async client => {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`payment:${input.paymentId}`]);
  const { rows } = await client.query('SELECT p.*,c.name AS customer_name,COALESCE(c.email,\'\') AS customer_email,b.name AS business_name FROM aegis.payments p LEFT JOIN aegis.customers c ON c.id=p.customer_id AND c.tenant_id=p.tenant_id LEFT JOIN aegis.brand_settings b ON b.tenant_id=p.tenant_id WHERE p.id=$1 AND p.tenant_id=$2 FOR UPDATE OF p', [input.paymentId, input.tenantId]);
  const p = rows[0]; if (!p) throw new Error('PAYMENT_NOT_FOUND');
  if (p.status === 'completed') return { alreadyCompleted: true };
  if (BigInt(p.amount_cents) !== BigInt(input.amountCents) || String(p.currency).toUpperCase() !== input.currency.toUpperCase()) throw new Error('PAYMENT_MISMATCH');
  if (p.invoice_id) {
   const invoice = await client.query('SELECT status FROM aegis.invoices WHERE id=$1 AND tenant_id=$2 FOR UPDATE', [p.invoice_id, input.tenantId]);
   if (invoice.rows[0]?.status === 'paid') {
    await client.query("UPDATE aegis.payments SET status='duplicate',updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2 AND status='pending'", [input.paymentId, input.tenantId]);
    await appendAudit(client, { tenantId: input.tenantId, ip: input.ip, correlationId: input.correlationId }, { action: 'payment.duplicate_blocked', resource: `payment:${input.paymentId}`, outcome: 'failure', metadata: { invoiceId: String(p.invoice_id), provider: input.provider, amountCents: input.amountCents, refundRequired: true } });
    return { alreadyCompleted: true, duplicate: true };
   }
  }
  const receiptToken = p.receipt_token_enc ? decryptValue(String(p.receipt_token_enc), 'payments.receipt.token') : '';
  const { rows: seq } = await client.query("SELECT count(*)::int + 1 AS n FROM aegis.payments WHERE tenant_id=$1 AND receipt_number IS NOT NULL", [input.tenantId]);
  const receiptNumber = `KDT-R-${new Date().getUTCFullYear()}-${String(seq[0].n).padStart(6, '0')}`;
  await client.query("UPDATE aegis.payments SET status='completed',paid_at=clock_timestamp(),provider_ref=$1,receipt_number=$2,updated_at=clock_timestamp() WHERE id=$3 AND tenant_id=$4", [input.providerRef, receiptNumber, input.paymentId, input.tenantId]);
  if (p.appointment_id) await client.query("UPDATE aegis.appointments SET payment_status=CASE WHEN deposit_cents>0 AND deposit_cents< (SELECT amount_cents FROM aegis.payments WHERE id=$1) THEN 'deposit_paid' ELSE 'paid' END WHERE id=$2 AND tenant_id=$3", [input.paymentId, p.appointment_id, input.tenantId]);
  if (p.quote_id) await client.query("UPDATE aegis.quotes SET status='accepted',accepted_at=COALESCE(accepted_at,clock_timestamp()) WHERE id=$1 AND tenant_id=$2", [p.quote_id, input.tenantId]);
  if (p.invoice_id) {
   const invoice = await client.query("UPDATE aegis.invoices SET status='paid',paid_at=COALESCE(paid_at,clock_timestamp()),updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2 AND status IN ('issued','paid') RETURNING quote_id", [p.invoice_id, input.tenantId]);
   if (invoice.rows[0]?.quote_id) await client.query("UPDATE aegis.quotes SET status='accepted',accepted_at=COALESCE(accepted_at,clock_timestamp()),updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2", [invoice.rows[0].quote_id, input.tenantId]);
  }
  if (p.order_id) await client.query("UPDATE aegis.orders SET payment_status=CASE WHEN deposit_cents>0 AND deposit_cents<total_cents THEN 'deposit_paid' ELSE 'paid' END,updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2", [p.order_id, input.tenantId]);
  await appendAudit(client, { tenantId: input.tenantId, ip: input.ip, correlationId: input.correlationId }, { action: 'payment.completed', resource: `payment:${input.paymentId}`, outcome: 'success', metadata: { provider: input.provider, amountCents: input.amountCents, currency: input.currency.toUpperCase(), receiptNumber, ...(p.invoice_id ? { invoiceId: String(p.invoice_id) } : {}) } });
  return { alreadyCompleted: false, invoiceId: p.invoice_id ? String(p.invoice_id) : undefined, receiptToken: receiptToken || undefined, receipt: { businessName: p.business_name ?? 'KOKO DID THAT', receiptNumber, paidAt: new Date().toISOString().slice(0, 10), customerName: p.customer_name ?? 'Client', customerEmail: p.customer_email ?? '', description: p.description, amount: (Number(p.amount_cents) / 100).toFixed(2), currency: String(p.currency).toUpperCase(), provider: input.provider === 'stripe' ? 'Card · Stripe' : 'Ziina', paymentReference: input.providerRef } };
 });
 if (result.alreadyCompleted || !result.receipt || !result.receiptToken) return { alreadyCompleted: true, duplicate: result.duplicate };
 if (result.invoiceId) {
  await transaction(input.tenantId, client => emitEvent(client, input.tenantId, 'invoice.paid', { invoiceId: result.invoiceId, paymentId: input.paymentId, amountCents: input.amountCents, currency: input.currency.toUpperCase(), provider: input.provider })).catch(() => undefined);
 }
 if (result.receipt.customerEmail) {
  const pdf = receiptPdf(result.receipt);
  await sendTemplateEmail({ tenantId: input.tenantId, to: result.receipt.customerEmail, templateKey: 'payment_receipt', variables: { business_name: result.receipt.businessName, customer_name: result.receipt.customerName, amount: `${result.receipt.currency} ${result.receipt.amount}`, receipt_number: result.receipt.receiptNumber, receipt_url: `${config().origin}/receipt/${result.receiptToken}` }, attachments: [{ filename: `${result.receipt.receiptNumber}.pdf`, content: pdf, contentType: 'application/pdf' }] }).catch(() => undefined);
 }
 return result;
}
export async function receiptForToken(token: string): Promise<{ receipt: ReceiptData; pdf: Uint8Array } | null> {
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
 const { rows } = await database().query('SELECT * FROM aegis.receipt_scope($1)', [tokenHash(token)]);
 if (!rows.length) return null;
 const tenantId = rows[0].tenant_id as string, paymentId = rows[0].payment_id as string;
 const record = await transaction(tenantId, async client => (await client.query("SELECT p.*,c.name AS customer_name,COALESCE(c.email,'') AS customer_email,b.name AS business_name FROM aegis.payments p LEFT JOIN aegis.customers c ON c.id=p.customer_id AND c.tenant_id=p.tenant_id LEFT JOIN aegis.brand_settings b ON b.tenant_id=p.tenant_id WHERE p.id=$1 AND p.tenant_id=$2 AND p.status='completed'", [paymentId, tenantId])).rows[0]);
 if (!record) return null;
 return receiptFromRecord(record);
}
function receiptFromRecord(record: Record<string, unknown>): { receipt: ReceiptData; pdf: Uint8Array } {
 const receipt: ReceiptData = { businessName: String(record.business_name ?? 'KOKO DID THAT'), receiptNumber: String(record.receipt_number ?? ''), paidAt: new Date(String(record.paid_at)).toISOString().slice(0, 10), customerName: String(record.customer_name ?? 'Client'), customerEmail: String(record.customer_email ?? ''), description: String(record.description ?? ''), amount: (Number(record.amount_cents) / 100).toFixed(2), currency: String(record.currency).toUpperCase(), provider: record.provider === 'stripe' ? 'Card · Stripe' : 'Ziina', paymentReference: String(record.provider_ref ?? record.id) };
 return { receipt, pdf: receiptPdf(receipt) };
}
export async function receiptForCustomer(tenantId: string, paymentId: string): Promise<{ receipt: ReceiptData; pdf: Uint8Array } | null> {
 const record = await transaction(tenantId, async client => (await client.query("SELECT p.*,c.name AS customer_name,COALESCE(c.email,'') AS customer_email,b.name AS business_name FROM aegis.payments p LEFT JOIN aegis.customers c ON c.id=p.customer_id AND c.tenant_id=p.tenant_id LEFT JOIN aegis.brand_settings b ON b.tenant_id=p.tenant_id WHERE p.id=$1 AND p.tenant_id=$2 AND p.status='completed'", [paymentId, tenantId])).rows[0]);
 return record ? receiptFromRecord(record) : null;
}
export async function paymentStatusByToken(token: string): Promise<{ status: string; amountCents: number; currency: string; receiptNumber: string | null; paidAt: string | null; provider: string; description: string; orderNumber: string | null } | null> {
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
 const { rows } = await database().query('SELECT tenant_id,payment_id FROM aegis.receipt_scope($1)', [tokenHash(token)]);
 if (!rows.length) return null;
 return transaction(rows[0].tenant_id, async client => {
  const p = (await client.query("SELECT p.status,p.amount_cents AS \"amountCents\",p.currency,p.receipt_number AS \"receiptNumber\",p.paid_at AS \"paidAt\",p.provider,p.description,o.number AS \"orderNumber\" FROM aegis.payments p LEFT JOIN aegis.orders o ON o.id=p.order_id AND o.tenant_id=p.tenant_id WHERE p.id=$1 AND p.tenant_id=$2", [rows[0].payment_id, rows[0].tenant_id])).rows[0];
  if (!p) return null;
  return { status: p.status, amountCents: Number(p.amountCents), currency: p.currency, receiptNumber: p.receiptNumber, paidAt: p.paidAt, provider: p.provider, description: p.description, orderNumber: p.orderNumber };
 });
}
export function receiptFilename(receiptNumber: string): string { return `${receiptNumber.replace(/[^A-Za-z0-9-]/g, '')}.pdf`; }
export function newPaymentId(): string { return randomUUID(); }
