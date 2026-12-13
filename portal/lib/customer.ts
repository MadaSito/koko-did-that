import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { config, customerSessionCookie } from './config';
import { database, transaction } from './db';
import { appendAudit } from './audit';
import { decryptValue, passwordHash, passwordMatches, randomToken, tokenHash } from './crypto';
import { ApiError, body, checkOrigin, response, type CustomerAuth, type RequestContext } from './http';
import { rateLimit } from './auth';
import { sendTemplateEmail, emailConfigured, loadEmailSettings } from './email';
import { receiptForToken } from './payments';
import { receiptForCustomer } from './payments';
import { receiptFilename } from './payments';
import { personName, storedPersonName } from './names';

const signupInput = z.object({
 firstName: z.string().trim().max(50).optional(), lastName: z.string().trim().max(50).optional(), preferredName: z.string().trim().max(50).optional(),
 // Legacy single-field clients remain accepted and are split into first/last.
 name: z.string().trim().max(100).optional(), email: z.email().max(254).transform(v => v.trim().toLowerCase()),
 phone: z.string().trim().max(40).default(''), password: z.string().min(12).max(128), terms: z.literal(true),
}).strict();
const loginInput = z.object({ email: z.email().max(254).transform(v => v.trim().toLowerCase()), password: z.string().min(1).max(128) }).strict();
const tokenInput = z.object({ token: z.string().min(20).max(200) }).strict();
const resetInput = z.object({ token: z.string().min(20).max(200), password: z.string().min(12).max(128) }).strict();
const profileInput = z.object({ firstName: z.string().trim().max(50).optional(), lastName: z.string().trim().max(50).optional(), preferredName: z.string().trim().max(50).optional(), name: z.string().trim().max(100).optional(), phone: z.string().trim().max(40).default('') }).strict();
const emailInput = z.object({ email: z.email().max(254).transform(v => v.trim().toLowerCase()) }).strict();
// Verified against when no account exists so login timing does not disclose account presence.
const DUMMY_PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$zxn7L/lHx0GXX/llYa+V+A$D2UQuJYkr7/s1O5TaExdrLjtATvABEfnlP0qcnFCFss';

async function tenantId(): Promise<string> {
 const { rows } = await database().query('SELECT aegis.public_tenant() AS id');
 if (!rows[0]?.id) throw new ApiError(503, 'The atelier is not initialized');
 return rows[0].id;
}
type CustomerIdentity = { id: string; name: string; firstName: string; lastName: string; preferredName: string; displayName: string; email: string; phone: string; verified: boolean };
async function issueCustomerSession(client: PoolClient, tenant: string, customerId: string, context: RequestContext): Promise<{ token: string; csrf: string; expires: Date; customer: CustomerIdentity }> {
 const token = randomToken(), csrf = randomToken(), expires = new Date(Date.now() + 7 * 24 * 3600 * 1000);
 await client.query('INSERT INTO aegis.customer_sessions(id,tenant_id,customer_id,token_hash,csrf_token,ip,user_agent,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), tenant, customerId, tokenHash(token), csrf, context.ip, (context.request.headers.get('user-agent') ?? '').slice(0, 256), expires]);
 const { rows } = await client.query('SELECT id,name,first_name AS "firstName",last_name AS "lastName",preferred_name AS "preferredName",email,phone,email_verified_at IS NOT NULL AS verified FROM aegis.customer_accounts WHERE id=$1 AND tenant_id=$2', [customerId, tenant]);
 const row = rows[0];
 return { token, csrf, expires, customer: { ...row, displayName: row.preferredName || row.firstName || row.name } };
}
export async function customerSignup(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'customer_signup');
 const input = await body(context.request, signupInput);
 const person = personName(input);
 if (!person) throw new ApiError(400, 'First name and last name are required');
 const tenant = await tenantId();
 const password = await passwordHash(input.password);
 const result = await transaction(tenant, async client => {
  const { rows: existing } = await client.query('SELECT id FROM aegis.customer_accounts WHERE tenant_id=$1 AND lower(email)=lower($2)', [tenant, input.email]);
  if (existing.length) throw new ApiError(409, 'We could not create an account with those details. Try signing in or resetting your password.');
  const id = randomUUID();
  await client.query('INSERT INTO aegis.customer_accounts(id,tenant_id,name,first_name,last_name,preferred_name,email,phone,password_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, tenant, person.name, person.firstName, person.lastName, person.preferredName, input.email, input.phone, password]);
  const { rows: customers } = await client.query('SELECT id FROM aegis.customers WHERE tenant_id=$1 AND lower(email)=lower($2) LIMIT 1', [tenant, input.email]);
  let customerId: string;
  if (customers[0]) { customerId = customers[0].id; await client.query('UPDATE aegis.customers SET customer_account_id=$1,name=$2 WHERE id=$3 AND tenant_id=$4', [id, person.name, customerId, tenant]); }
  else { customerId = randomUUID(); await client.query('INSERT INTO aegis.customers(id,tenant_id,name,email,phone,customer_account_id) VALUES($1,$2,$3,$4,$5,$6)', [customerId, tenant, person.name, input.email, input.phone, id]); }
  await appendAudit(client, { tenantId: tenant, actorId: id, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.signup', resource: `customer:${customerId}`, outcome: 'success', metadata: { consentVersion: '1.0' } });
  return issueCustomerSession(client, tenant, id, context);
 });
 const settings = await loadEmailSettings(tenant).catch(() => null);
 if (emailConfigured(settings, 'smtp') || emailConfigured(settings, 'graph')) {
  const token = randomToken();
  await transaction(tenant, async client => {
   await client.query('INSERT INTO aegis.customer_tokens(id,tenant_id,customer_id,kind,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,clock_timestamp()+interval \'24 hours\')', [randomUUID(), tenant, result.customer.id, 'verify_email', tokenHash(token)]);
   await appendAudit(client, { tenantId: tenant, actorId: result.customer.id, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.verification_requested', resource: `customer:${result.customer.id}`, outcome: 'success' });
  });
  await sendTemplateEmail({ tenantId: tenant, to: result.customer.email, templateKey: 'email_verification', variables: { business_name: 'KOKO DID THAT', customer_name: result.customer.displayName, verify_url: `${config().origin}/verify-email?token=${token}` } }).catch(() => undefined);
 }
 return response({ customer: result.customer, csrfToken: result.csrf, verificationSent: Boolean(settings && (emailConfigured(settings, 'smtp') || emailConfigured(settings, 'graph'))) }, 201, { 'Set-Cookie': customerSessionCookie(result.token, result.expires) });
}
export async function customerLogin(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'customer_login');
 const input = await body(context.request, loginInput);
 await rateLimit(context, 'customer_credentials', input.email);
 const { rows } = await database().query('SELECT * FROM aegis.customer_auth($1)', [input.email]);
 const account = rows[0];
 const passwordValid = await passwordMatches(account?.password_hash ?? DUMMY_PASSWORD_HASH, input.password);
 if (!account || account.disabled || !passwordValid) {
  if (account) await transaction(account.tenant_id, client => appendAudit(client, { tenantId: account.tenant_id, actorId: account.customer_id, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.login_failed', resource: 'customer_authentication', outcome: 'failure' }));
  throw new ApiError(401, 'Email or password is incorrect');
 }
 const result = await transaction(account.tenant_id, async client => {
  await client.query('UPDATE aegis.customer_accounts SET last_login_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2', [account.customer_id, account.tenant_id]);
  const session = await issueCustomerSession(client, account.tenant_id, account.customer_id, context);
  await appendAudit(client, { tenantId: account.tenant_id, actorId: account.customer_id, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.login', resource: 'customer_authentication', outcome: 'success' });
  return session;
 });
 return response({ customer: result.customer, csrfToken: result.csrf }, 200, { 'Set-Cookie': customerSessionCookie(result.token, result.expires) });
}
export async function withCustomer<T>(context: RequestContext, work: (client: PoolClient, auth: CustomerAuth) => Promise<T>): Promise<T> {
 const cookie = context.request.headers.get('cookie') ?? '';
 const tokens = cookie.split(';').map(v => v.trim()).filter(v => v.startsWith('kdt_customer_session='));
 if (tokens.length !== 1) throw new ApiError(401, 'Please sign in');
 const token = tokens[0].slice('kdt_customer_session='.length);
 if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(401, 'Please sign in');
 const hash = tokenHash(token);
 const { rows } = await database().query('SELECT * FROM aegis.customer_session_scope($1)', [hash]);
 if (!rows.length) throw new ApiError(401, 'Your session has expired. Please sign in again.');
 return transaction(rows[0].tenant_id, async client => {
  const { rows: s } = await client.query('SELECT s.id AS session_id,s.csrf_token,a.id,a.tenant_id,a.name,a.first_name AS "firstName",a.last_name AS "lastName",a.preferred_name AS "preferredName",a.email,a.phone,a.email_verified_at IS NOT NULL AS verified FROM aegis.customer_sessions s JOIN aegis.customer_accounts a ON a.id=s.customer_id AND a.tenant_id=s.tenant_id WHERE s.id=$1 AND s.tenant_id=$2 AND s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND NOT a.disabled FOR UPDATE OF s', [rows[0].session_id, rows[0].tenant_id, hash]);
  if (!s.length) throw new ApiError(401, 'Your session has expired. Please sign in again.');
  const a = s[0];
  return work(client, { customerId: a.id, tenantId: a.tenant_id, name: a.name, firstName: a.firstName, lastName: a.lastName, preferredName: a.preferredName, displayName: a.preferredName || a.firstName || a.name, email: a.email, csrfToken: a.csrf_token, sessionId: a.session_id });
 });
}
export async function customerLogout(client: PoolClient, auth: CustomerAuth, context: RequestContext): Promise<Response> {
 await client.query('UPDATE aegis.customer_sessions SET revoked_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2', [auth.sessionId, auth.tenantId]);
 await appendAudit(client, { tenantId: auth.tenantId, actorId: auth.customerId, sessionId: auth.sessionId, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.logout', resource: `customer_session:${auth.sessionId}`, outcome: 'success' });
 return response({ ok: true }, 200, { 'Set-Cookie': customerSessionCookie('', new Date(0)) });
}
export async function customerSession(context: RequestContext): Promise<Response> {
 return withCustomer(context, async (_client, auth) => response({ customer: { id: auth.customerId, name: auth.name, firstName: auth.firstName, lastName: auth.lastName, preferredName: auth.preferredName, displayName: auth.displayName, email: auth.email }, csrfToken: auth.csrfToken }));
}
export async function customerVerifyEmail(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'customer_verify');
 const input = await body(context.request, tokenInput);
 const hash = tokenHash(input.token);
 const { rows } = await database().query('SELECT tenant_id,customer_id FROM aegis.customer_tokens WHERE token_hash=$1 AND kind=\'verify_email\' AND consumed_at IS NULL AND expires_at>clock_timestamp()', [hash]);
 if (!rows.length) throw new ApiError(400, 'This verification link is invalid or has expired.');
 await transaction(rows[0].tenant_id, async client => {
  await client.query('UPDATE aegis.customer_tokens SET consumed_at=clock_timestamp() WHERE token_hash=$1', [hash]);
  await client.query('UPDATE aegis.customer_accounts SET email_verified_at=COALESCE(email_verified_at,clock_timestamp()),updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2', [rows[0].customer_id, rows[0].tenant_id]);
  await appendAudit(client, { tenantId: rows[0].tenant_id, actorId: rows[0].customer_id, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.email_verified', resource: `customer:${rows[0].customer_id}`, outcome: 'success' });
 });
 return response({ ok: true });
}
export async function requestPasswordReset(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'customer_reset');
 const input = await body(context.request, emailInput);
 const { rows } = await database().query('SELECT * FROM aegis.customer_auth($1)', [input.email]);
 if (rows[0]?.tenant_id) {
  const tenant = rows[0].tenant_id, customerId = rows[0].customer_id, token = randomToken();
  const customerName = await transaction(tenant, async client => {
   await client.query('INSERT INTO aegis.customer_tokens(id,tenant_id,customer_id,kind,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,clock_timestamp()+interval \'60 minutes\')', [randomUUID(), tenant, customerId, 'reset_password', tokenHash(token)]);
   await appendAudit(client, { tenantId: tenant, actorId: customerId, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.password_reset_requested', resource: `customer:${customerId}`, outcome: 'success' });
   const row = (await client.query('SELECT name,preferred_name AS "preferredName",first_name AS "firstName" FROM aegis.customer_accounts WHERE id=$1 AND tenant_id=$2', [customerId, tenant])).rows[0];
   return row ? storedPersonName({ name: row.name, first_name: row.firstName, preferred_name: row.preferredName }).displayName : 'Client';
  });
  await sendTemplateEmail({ tenantId: tenant, to: input.email, templateKey: 'password_reset', variables: { business_name: 'KOKO DID THAT', customer_name: customerName, reset_url: `${config().origin}/reset-password?token=${token}` } }).catch(() => undefined);
 }
 // Always the same response, whether or not the account exists.
 return response({ ok: true, message: 'If an account exists, a reset link has been sent.' });
}
export async function resetPassword(context: RequestContext): Promise<Response> {
 checkOrigin(context.request); await rateLimit(context, 'customer_reset_confirm');
 const input = await body(context.request, resetInput);
 const hash = tokenHash(input.token);
 const { rows } = await database().query('SELECT tenant_id,customer_id FROM aegis.customer_tokens WHERE token_hash=$1 AND kind=\'reset_password\' AND consumed_at IS NULL AND expires_at>clock_timestamp()', [hash]);
 if (!rows.length) throw new ApiError(400, 'This reset link is invalid or has expired.');
 const password = await passwordHash(input.password);
 await transaction(rows[0].tenant_id, async client => {
  await client.query('UPDATE aegis.customer_accounts SET password_hash=$1,updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3', [password, rows[0].customer_id, rows[0].tenant_id]);
  await client.query('UPDATE aegis.customer_tokens SET consumed_at=clock_timestamp() WHERE token_hash=$1', [hash]);
  await client.query('UPDATE aegis.customer_sessions SET revoked_at=clock_timestamp() WHERE customer_id=$1 AND tenant_id=$2 AND revoked_at IS NULL', [rows[0].customer_id, rows[0].tenant_id]);
  await appendAudit(client, { tenantId: rows[0].tenant_id, actorId: rows[0].customer_id, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.password_reset', resource: `customer:${rows[0].customer_id}`, outcome: 'success' });
 });
 return response({ ok: true });
}
export async function customerDashboard(client: PoolClient, auth: CustomerAuth): Promise<Response> {
 const t = auth.tenantId, c = auth.customerId;
 const accountRow = (await client.query('SELECT id,name,first_name AS "firstName",last_name AS "lastName",preferred_name AS "preferredName",email,phone,email_verified_at IS NOT NULL AS verified,created_at AS "createdAt" FROM aegis.customer_accounts WHERE id=$1 AND tenant_id=$2', [c, t])).rows[0];
 const account = accountRow ? { ...accountRow, displayName: accountRow.preferredName || accountRow.firstName || accountRow.name } : null;
 const appointments = (await client.query(`SELECT a.id,s.name AS "serviceName",a.starts_at AS "startsAt",a.ends_at AS "endsAt",a.status,a.payment_status AS "paymentStatus",a.deposit_cents AS "depositCents",a.notes FROM aegis.appointments a JOIN aegis.services s ON s.id=a.service_id AND s.tenant_id=a.tenant_id WHERE a.tenant_id=$1 AND (a.customer_account_id=$2 OR a.customer_id IN (SELECT id FROM aegis.customers WHERE tenant_id=$1 AND customer_account_id=$2)) ORDER BY a.starts_at DESC LIMIT 100`, [t, c])).rows;
 const quotes = (await client.query(`SELECT q.id,q.number,q.title,q.status,q.currency,q.total_cents AS "totalCents",q.deposit_cents AS "depositCents",q.expires_at AS "expiresAt",q.created_at AS "createdAt",COALESCE(json_agg(json_build_object('description',qi.description,'quantity',qi.quantity,'unitPriceCents',qi.unit_price_cents,'totalCents',qi.total_cents) ORDER BY qi.sort_order) FILTER (WHERE qi.id IS NOT NULL),'[]') AS items FROM aegis.quotes q LEFT JOIN aegis.quote_items qi ON qi.quote_id=q.id AND qi.tenant_id=q.tenant_id WHERE q.tenant_id=$1 AND q.customer_id IN (SELECT id FROM aegis.customers WHERE tenant_id=$1 AND customer_account_id=$2) GROUP BY q.id ORDER BY q.created_at DESC LIMIT 100`, [t, c])).rows;
 const payments = (await client.query(`SELECT p.id,p.provider,p.status,p.amount_cents AS "amountCents",p.currency,p.receipt_number AS "receiptNumber",p.paid_at AS "paidAt",p.created_at AS "createdAt" FROM aegis.payments p WHERE p.tenant_id=$1 AND p.customer_id IN (SELECT id FROM aegis.customers WHERE tenant_id=$1 AND customer_account_id=$2) ORDER BY p.created_at DESC LIMIT 100`, [t, c])).rows;
 const announcements = (await client.query("SELECT id,title,body,created_at AS \"createdAt\" FROM aegis.announcements WHERE tenant_id=$1 AND active=true AND audience IN ('all','customers') AND (starts_at IS NULL OR starts_at<=clock_timestamp()) AND (ends_at IS NULL OR ends_at>=clock_timestamp()) ORDER BY created_at DESC LIMIT 20", [t])).rows;
 return response({ account, appointments, quotes, payments, announcements });
}
export async function updateCustomerProfile(client: PoolClient, auth: CustomerAuth, context: RequestContext): Promise<Response> {
 const input = await body(context.request, profileInput);
 const person = personName(input);
 if (!person) throw new ApiError(400, 'First name and last name are required');
 await client.query('UPDATE aegis.customer_accounts SET name=$1,first_name=$2,last_name=$3,preferred_name=$4,phone=$5,updated_at=clock_timestamp() WHERE id=$6 AND tenant_id=$7', [person.name, person.firstName, person.lastName, person.preferredName, input.phone, auth.customerId, auth.tenantId]);
 await client.query('UPDATE aegis.customers SET name=$1,phone=$2 WHERE tenant_id=$3 AND customer_account_id=$4', [person.name, input.phone, auth.tenantId, auth.customerId]);
 await appendAudit(client, { tenantId: auth.tenantId, actorId: auth.customerId, sessionId: auth.sessionId, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.profile_updated', resource: `customer:${auth.customerId}`, outcome: 'success' });
 return response({ ok: true });
}
export async function emailCustomerReceipt(client: PoolClient, auth: CustomerAuth, context: RequestContext, paymentId: string): Promise<Response> {
 const { rows } = await client.query("SELECT p.receipt_token_enc,p.receipt_number,p.amount_cents,p.currency,c.name AS customer_name,COALESCE(c.email,'') AS customer_email FROM aegis.payments p LEFT JOIN aegis.customers c ON c.id=p.customer_id AND c.tenant_id=p.tenant_id WHERE p.id=$1 AND p.tenant_id=$2 AND p.status='completed' AND p.customer_id IN (SELECT id FROM aegis.customers WHERE tenant_id=$2 AND customer_account_id=$3)", [paymentId, auth.tenantId, auth.customerId]);
 const payment = rows[0];
 if (!payment?.receipt_token_enc || !payment.customer_email) throw new ApiError(404, 'Receipt not found');
 const token = decryptValue(String(payment.receipt_token_enc), 'payments.receipt.token');
 const receipt = await receiptForToken(token);
 const result = await sendTemplateEmail({ tenantId: auth.tenantId, to: payment.customer_email, templateKey: 'payment_receipt', variables: { business_name: 'KOKO DID THAT', customer_name: payment.customer_name ?? 'Client', amount: `${String(payment.currency).toUpperCase()} ${(Number(payment.amount_cents) / 100).toFixed(2)}`, receipt_number: payment.receipt_number ?? '', receipt_url: `${config().origin}/receipt/${token}` }, ...(receipt ? { attachments: [{ filename: `${receipt.receipt.receiptNumber}.pdf`, content: receipt.pdf, contentType: 'application/pdf' }] } : {}) });
 if (!result.sent) throw new ApiError(503, 'Email delivery is not configured. Please download your receipt instead.');
 await appendAudit(client, { tenantId: auth.tenantId, actorId: auth.customerId, sessionId: auth.sessionId, ip: context.ip, correlationId: context.correlationId }, { action: 'customer.receipt_emailed', resource: `payment:${paymentId}`, outcome: 'success' });
 return response({ ok: true });
}
export async function customerReceipt(client: PoolClient, auth: CustomerAuth, paymentId: string): Promise<Response> {
 const { rows } = await client.query("SELECT p.id FROM aegis.payments p WHERE p.id=$1 AND p.tenant_id=$2 AND p.status='completed' AND p.customer_id IN (SELECT id FROM aegis.customers WHERE tenant_id=$2 AND customer_account_id=$3)", [paymentId, auth.tenantId, auth.customerId]);
 if (!rows.length) throw new ApiError(404, 'Receipt not found');
 const result = await receiptForCustomer(auth.tenantId, paymentId);
 if (!result) throw new ApiError(404, 'Receipt not found');
 const body = result.pdf.buffer.slice(result.pdf.byteOffset, result.pdf.byteOffset + result.pdf.byteLength) as ArrayBuffer;
 return new Response(body, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${receiptFilename(result.receipt.receiptNumber)}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
