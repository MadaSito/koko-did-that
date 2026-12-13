import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { appendAudit } from './audit';
import { ApiError, bodyWithLimit, requireRole, response, uuid, type Auth, type RequestContext } from './http';
import { decryptValue, encryptValue, randomToken, tokenHash } from './crypto';
import { config } from './config';
import { sendEmail, sendTemplateEmail } from './email';
import { exportBackup, decryptBackup, restoreBackup, backupSummary } from './backup';
import { translationKeys } from './i18n';
import { providerStatus } from './payments';
import { adminExtraAction, adminExtraData } from './admin-extra';
import { businessDocumentPdf, documentFilename } from './documents';
import { invoiceDocumentForClient, invoicePublicUrl, quoteDocumentForClient } from './document-service';

const role = (auth: Auth) => requireRole(auth, ['admin']);
const opsRole = (auth: Auth) => requireRole(auth, ['admin', 'member']);
const mask = (value: string) => value ? '••••••••' : '';
const dateValue = z.string().datetime({ offset: true }).nullable().optional();
const optionalText = (max: number) => z.string().trim().max(max).default('');
const moneyCents = z.number().int().min(0).max(100_000_000);
function pdfResponse(pdf: Uint8Array, filename: string): Response {
 const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
 return new Response(body, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function growthData(client: PoolClient, auth: Auth) {
 const t = auth.user.tenantId;
 const slides = (await client.query('SELECT id,eyebrow,title,body,image_url AS "imageUrl",cta_label AS "ctaLabel",cta_url AS "ctaUrl",sort_order AS "sortOrder",active,starts_at AS "startsAt",ends_at AS "endsAt" FROM aegis.login_slides WHERE tenant_id=$1 ORDER BY sort_order,created_at', [t])).rows;
 const booking = (await client.query('SELECT interval_minutes AS "intervalMinutes",buffer_minutes AS "bufferMinutes",lead_time_minutes AS "leadTimeMinutes",max_advance_days AS "maxAdvanceDays",deposit_required AS "depositRequired",deposit_type AS "depositType",deposit_value AS "depositValue",currency,public_availability AS "publicAvailability",timezone FROM aegis.booking_settings WHERE tenant_id=$1', [t])).rows[0] ?? null;
 const windows = (await client.query('SELECT id,weekday,start_time AS "startTime",end_time AS "endTime",active FROM aegis.availability_windows WHERE tenant_id=$1 ORDER BY weekday,start_time', [t])).rows;
 const exceptions = (await client.query('SELECT id,date,closed,start_time AS "startTime",end_time AS "endTime",note FROM aegis.availability_exceptions WHERE tenant_id=$1 ORDER BY date DESC LIMIT 200', [t])).rows;
 const slots = (await client.query('SELECT id,date,start_time AS "startTime",end_time AS "endTime",service_id AS "serviceId",capacity,active FROM aegis.availability_slots WHERE tenant_id=$1 ORDER BY date,start_time LIMIT 500', [t])).rows;
 const quotes = (await client.query(`SELECT q.id,q.number,q.title,q.notes,q.status,q.currency,q.subtotal_cents AS "subtotalCents",q.tax_cents AS "taxCents",q.total_cents AS "totalCents",q.deposit_cents AS "depositCents",q.expires_at AS "expiresAt",q.sent_at AS "sentAt",q.created_at AS "createdAt",COALESCE(c.name,'') AS "customerName",COALESCE(c.email,'') AS "customerEmail",q.customer_id AS "customerId",i.id AS "invoiceId",COALESCE(i.number,'') AS "invoiceNumber",COALESCE(i.status,'') AS "invoiceStatus",COALESCE(json_agg(json_build_object('id',qi.id,'description',qi.description,'quantity',qi.quantity,'unitPriceCents',qi.unit_price_cents,'totalCents',qi.total_cents) ORDER BY qi.sort_order) FILTER (WHERE qi.id IS NOT NULL),'[]') AS items FROM aegis.quotes q LEFT JOIN aegis.customers c ON c.id=q.customer_id AND c.tenant_id=q.tenant_id LEFT JOIN aegis.quote_items qi ON qi.quote_id=q.id AND qi.tenant_id=q.tenant_id LEFT JOIN aegis.invoices i ON i.quote_id=q.id AND i.tenant_id=q.tenant_id WHERE q.tenant_id=$1 GROUP BY q.id,c.name,c.email,i.id ORDER BY q.created_at DESC LIMIT 500`, [t])).rows;
 const payments = (await client.query('SELECT id,provider,status,amount_cents AS "amountCents",currency,description,receipt_number AS "receiptNumber",paid_at AS "paidAt",created_at AS "createdAt" FROM aegis.payments WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500', [t])).rows;
 const payment = (await client.query('SELECT stripe_enabled AS "stripeEnabled",stripe_publishable_key AS "stripePublishableKey",stripe_secret_enc AS "stripeSecretEnc",stripe_webhook_secret_enc AS "stripeWebhookSecretEnc",ziina_enabled AS "ziinaEnabled",ziina_token_enc AS "ziinaTokenEnc",ziina_webhook_secret_enc AS "ziinaWebhookSecretEnc",ziina_test_mode AS "ziinaTestMode",currency FROM aegis.payment_settings WHERE tenant_id=$1', [t])).rows[0];
 const paymentSettings = payment ? { stripeEnabled: payment.stripeEnabled, stripePublishableKey: payment.stripePublishableKey, hasStripeSecret: Boolean(payment.stripeSecretEnc), hasStripeWebhook: Boolean(payment.stripeWebhookSecretEnc), ziinaEnabled: payment.ziinaEnabled, hasZiinaToken: Boolean(payment.ziinaTokenEnc), hasZiinaWebhook: Boolean(payment.ziinaWebhookSecretEnc), ziinaTestMode: payment.ziinaTestMode, currency: payment.currency } : null;
 const email = (await client.query('SELECT primary_provider AS "primaryProvider",secondary_provider AS "secondaryProvider",smtp_host AS "smtpHost",smtp_port AS "smtpPort",smtp_secure AS "smtpSecure",smtp_user AS "smtpUser",smtp_password_enc AS "smtpPasswordEnc",smtp_from AS "smtpFrom",graph_tenant_id AS "graphTenantId",graph_client_id AS "graphClientId",graph_client_secret_enc AS "graphClientSecretEnc",graph_sender AS "graphSender" FROM aegis.email_settings WHERE tenant_id=$1', [t])).rows[0];
 const emailSettings = email ? { primaryProvider: email.primaryProvider, secondaryProvider: email.secondaryProvider, smtpHost: email.smtpHost, smtpPort: email.smtpPort, smtpSecure: email.smtpSecure, smtpUser: email.smtpUser, hasSmtpPassword: Boolean(email.smtpPasswordEnc), smtpFrom: email.smtpFrom, graphTenantId: email.graphTenantId, graphClientId: email.graphClientId, hasGraphSecret: Boolean(email.graphClientSecretEnc), graphSender: email.graphSender } : null;
 const templates = (await client.query('SELECT id,key,name,subject,html,text,active,updated_at AS "updatedAt" FROM aegis.email_templates WHERE tenant_id=$1 ORDER BY name', [t])).rows;
 const emailLog = (await client.query('SELECT id,template_key AS "templateKey",recipient,subject,provider,status,error_code AS "errorCode",attempts,created_at AS "createdAt",sent_at AS "sentAt" FROM aegis.email_log WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 300', [t])).rows;
 const announcements = (await client.query('SELECT id,title,body,audience,active,starts_at AS "startsAt",ends_at AS "endsAt",created_at AS "createdAt" FROM aegis.announcements WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200', [t])).rows;
 const backups = (await client.query('SELECT id,filename,size_bytes AS "sizeBytes",checksum,version,note,created_at AS "createdAt" FROM aegis.backups WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100', [t])).rows;
 const catalog = (await client.query('SELECT id,name,description,kind,price_cents AS "priceCents",currency,active,sort_order AS "sortOrder" FROM aegis.catalog_items WHERE tenant_id=$1 ORDER BY sort_order,name', [t])).rows;
 const checkout = (await client.query('SELECT orders_enabled AS "ordersEnabled",checkout_mode AS "checkoutMode",tax_rate AS "taxRate",deposit_percent AS "depositPercent",min_order_cents AS "minOrderCents",success_message AS "successMessage",statuses,custom_fields AS "customFields" FROM aegis.checkout_settings WHERE tenant_id=$1', [t])).rows[0] ?? null;
 const discounts = (await client.query('SELECT id,code,kind,value,min_order_cents AS "minOrderCents",starts_at AS "startsAt",ends_at AS "endsAt",usage_limit AS "usageLimit",usage_count AS "usageCount",active,note FROM aegis.discount_codes WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 300', [t])).rows;
 const orders = (await client.query(`SELECT o.id,o.number,o.status,o.currency,o.subtotal_cents AS "subtotalCents",o.tax_cents AS "taxCents",o.total_cents AS "totalCents",o.discount_cents AS "discountCents",o.discount_code AS "discountCode",o.deposit_cents AS "depositCents",o.payment_status AS "paymentStatus",o.customer_name AS "customerName",o.customer_email AS "customerEmail",o.created_at AS "createdAt",COALESCE(json_agg(json_build_object('description',oi.description,'quantity',oi.quantity,'totalCents',oi.total_cents) ORDER BY oi.description) FILTER (WHERE oi.id IS NOT NULL),'[]') AS items FROM aegis.orders o LEFT JOIN aegis.order_items oi ON oi.order_id=o.id AND oi.tenant_id=o.tenant_id WHERE o.tenant_id=$1 GROUP BY o.id ORDER BY o.created_at DESC LIMIT 500`, [t])).rows;
 const tenantSettings = (await client.query('SELECT locale,locale_overrides AS "localeOverrides" FROM aegis.tenant_settings WHERE tenant_id=$1', [t])).rows[0] ?? { locale: 'en', localeOverrides: {} };
 return { slides, booking, windows, exceptions, slots, quotes, payments, paymentSettings, emailSettings, templates, emailLog, announcements, backups, catalog, checkout, discounts, orders, tenantSettings, ...(await adminExtraData(client, auth)) };
}
export async function adminAction(client: PoolClient, auth: Auth, context: RequestContext): Promise<Response> {
 const envelope = await bodyWithLimit(context.request, z.object({ action: z.string().trim().min(3).max(60), data: z.record(z.string(), z.unknown()).default({}) }).strict(), 8 * 1024 * 1024);
 const d = envelope.data as Record<string, unknown>;
 const t = auth.user.tenantId;
 const audit = (action: string, resource: string, metadata?: Record<string, string|number|boolean|null>) => appendAudit(client, { tenantId: t, actorId: auth.user.id, sessionId: auth.sessionId, ip: context.ip, correlationId: context.correlationId }, { action, resource, outcome: 'success', metadata });
 switch (envelope.action) {
  case 'slides.save': {
   role(auth);
   const input = z.object({ id: z.uuid().optional(), eyebrow: optionalText(80), title: z.string().trim().min(2).max(140), body: optionalText(500), imageUrl: optionalText(500), ctaLabel: optionalText(60), ctaUrl: optionalText(500), sortOrder: z.number().int().min(0).max(999).default(0), active: z.boolean().default(true), startsAt: dateValue, endsAt: dateValue }).strict().parse(d);
   const imageUrl = input.imageUrl ? safeUrl(input.imageUrl) : '', ctaUrl = input.ctaUrl ? safeUrl(input.ctaUrl) : '';
   if (input.id) { uuid(input.id); const result = await client.query('UPDATE aegis.login_slides SET eyebrow=$1,title=$2,body=$3,image_url=$4,cta_label=$5,cta_url=$6,sort_order=$7,active=$8,starts_at=$9,ends_at=$10,updated_at=clock_timestamp() WHERE id=$11 AND tenant_id=$12', [input.eyebrow,input.title,input.body,imageUrl,input.ctaLabel,ctaUrl,input.sortOrder,input.active,input.startsAt ?? null,input.endsAt ?? null,input.id,t]); if (!result.rowCount) throw new ApiError(404, 'Slide not found'); await audit('slide.updated', `slide:${input.id}`); return response({ id: input.id }); }
   const id = randomUUID(); await client.query('INSERT INTO aegis.login_slides(id,tenant_id,eyebrow,title,body,image_url,cta_label,cta_url,sort_order,active,starts_at,ends_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [id,t,input.eyebrow,input.title,input.body,imageUrl,input.ctaLabel,ctaUrl,input.sortOrder,input.active,input.startsAt ?? null,input.endsAt ?? null]); await audit('slide.created', `slide:${id}`); return response({ id }, 201);
  }
  case 'slides.delete': { role(auth); const id = uuid(String(d.id ?? '')); const r = await client.query('DELETE FROM aegis.login_slides WHERE id=$1 AND tenant_id=$2', [id,t]); if (!r.rowCount) throw new ApiError(404, 'Slide not found'); await audit('slide.deleted', `slide:${id}`); return response({ ok: true }); }
  case 'booking.save': {
   role(auth);
   const input = z.object({ intervalMinutes: z.number().int().min(5).max(480), bufferMinutes: z.number().int().min(0).max(240), leadTimeMinutes: z.number().int().min(0).max(20160), maxAdvanceDays: z.number().int().min(1).max(730), depositRequired: z.boolean(), depositType: z.enum(['percentage','fixed']), depositValue: z.number().min(0).max(100000), currency: z.string().regex(/^[A-Z]{3}$/), publicAvailability: z.boolean(), timezone: z.string().min(3).max(64) }).strict().parse(d);
   await client.query('INSERT INTO aegis.booking_settings(tenant_id,interval_minutes,buffer_minutes,lead_time_minutes,max_advance_days,deposit_required,deposit_type,deposit_value,currency,public_availability,timezone) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(tenant_id) DO UPDATE SET interval_minutes=$2,buffer_minutes=$3,lead_time_minutes=$4,max_advance_days=$5,deposit_required=$6,deposit_type=$7,deposit_value=$8,currency=$9,public_availability=$10,timezone=$11,updated_at=clock_timestamp()', [t,input.intervalMinutes,input.bufferMinutes,input.leadTimeMinutes,input.maxAdvanceDays,input.depositRequired,input.depositType,input.depositValue,input.currency,input.publicAvailability,input.timezone]);
   await audit('booking.settings_updated', 'booking_settings'); return response({ ok: true });
  }
  case 'availability.save': {
   role(auth);
   const input = z.object({ type: z.enum(['window','exception','slot']), id: z.uuid().optional(), weekday: z.number().int().min(0).max(6).optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(), endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(), closed: z.boolean().optional(), serviceId: z.uuid().nullable().optional(), capacity: z.number().int().min(1).max(100).optional(), active: z.boolean().default(true), note: optionalText(200) }).strict().parse(d);
   if (input.type === 'window') { if (input.weekday === undefined || !input.startTime || !input.endTime || input.startTime >= input.endTime) throw new ApiError(400, 'A weekday, start time and later end time are required'); if (input.id) await client.query('UPDATE aegis.availability_windows SET weekday=$1,start_time=$2,end_time=$3,active=$4 WHERE id=$5 AND tenant_id=$6',[input.weekday,input.startTime,input.endTime,input.active,input.id,t]); else await client.query('INSERT INTO aegis.availability_windows(id,tenant_id,weekday,start_time,end_time,active) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),t,input.weekday,input.startTime,input.endTime,input.active]); }
   else if (input.type === 'exception') { if (!input.date || !input.startTime || !input.endTime || input.startTime >= input.endTime) throw new ApiError(400, 'A date and valid time range are required'); if (input.id) await client.query('UPDATE aegis.availability_exceptions SET date=$1,closed=$2,start_time=$3,end_time=$4,note=$5 WHERE id=$6 AND tenant_id=$7',[input.date,input.closed ?? false,input.startTime,input.endTime,input.note,input.id,t]); else await client.query('INSERT INTO aegis.availability_exceptions(id,tenant_id,date,closed,start_time,end_time,note) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),t,input.date,input.closed ?? false,input.startTime,input.endTime,input.note]); }
   else { if (!input.date || !input.startTime || !input.endTime || input.startTime >= input.endTime) throw new ApiError(400, 'A date and valid time range are required'); if (input.id) await client.query('UPDATE aegis.availability_slots SET date=$1,start_time=$2,end_time=$3,service_id=$4,capacity=$5,active=$6 WHERE id=$7 AND tenant_id=$8',[input.date,input.startTime,input.endTime,input.serviceId ?? null,input.capacity ?? 1,input.active,input.id,t]); else await client.query('INSERT INTO aegis.availability_slots(id,tenant_id,date,start_time,end_time,service_id,capacity,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),t,input.date,input.startTime,input.endTime,input.serviceId ?? null,input.capacity ?? 1,input.active]); }
   await audit('availability.saved', `availability:${input.type}`); return response({ ok: true });
  }
  case 'availability.delete': { role(auth); const type = String(d.type ?? ''), id = uuid(String(d.id ?? '')); if (!['window','exception','slot'].includes(type)) throw new ApiError(400, 'Invalid availability type'); const table = type === 'window' ? 'availability_windows' : type === 'exception' ? 'availability_exceptions' : 'availability_slots'; const r = await client.query(`DELETE FROM aegis.${table} WHERE id=$1 AND tenant_id=$2`, [id,t]); if (!r.rowCount) throw new ApiError(404, 'Availability record not found'); await audit('availability.deleted', `availability:${id}`); return response({ ok: true }); }
  case 'quote.save': {
   opsRole(auth);
   const input = z.object({ id: z.uuid().optional(), customerId: z.uuid().optional(), customerName: z.string().trim().min(2).max(100), customerEmail: z.email().max(254).transform(v => v.trim().toLowerCase()), title: z.string().trim().min(2).max(160), notes: optionalText(2000), currency: z.string().regex(/^[A-Z]{3}$/), items: z.array(z.object({ description: z.string().trim().min(1).max(300), quantity: z.number().positive().max(1000), unitPriceCents: moneyCents }).strict()).min(1).max(50), taxRate: z.number().min(0).max(100).default(0), depositPercent: z.number().min(0).max(100).default(0), expiresAt: dateValue }).strict().parse(d);
   let customerId = input.customerId;
   if (customerId) { const found = await client.query('SELECT id FROM aegis.customers WHERE id=$1 AND tenant_id=$2', [customerId,t]); if (!found.rowCount) throw new ApiError(404, 'Customer not found'); }
   else { const found = await client.query('SELECT id FROM aegis.customers WHERE tenant_id=$1 AND lower(email)=lower($2) LIMIT 1', [t,input.customerEmail]); if (found.rows[0]) customerId = found.rows[0].id; else { customerId = randomUUID(); await client.query('INSERT INTO aegis.customers(id,tenant_id,name,email) VALUES($1,$2,$3,$4)', [customerId,t,input.customerName,input.customerEmail]); } }
   const subtotal = input.items.reduce((sum,item) => sum + Math.round(item.quantity * item.unitPriceCents), 0);
   const tax = Math.round(subtotal * input.taxRate / 100), total = subtotal + tax, deposit = Math.round(total * input.depositPercent / 100);
   if (input.id) {
    const existing = await client.query("SELECT status FROM aegis.quotes WHERE id=$1 AND tenant_id=$2", [input.id,t]); if (!existing.rowCount) throw new ApiError(404, 'Quote not found'); if (!['draft','sent'].includes(existing.rows[0].status)) throw new ApiError(409, 'Accepted or declined quotes cannot be edited');
    await client.query('UPDATE aegis.quotes SET customer_id=$1,title=$2,notes=$3,currency=$4,subtotal_cents=$5,tax_cents=$6,total_cents=$7,deposit_cents=$8,expires_at=$9,updated_at=clock_timestamp() WHERE id=$10 AND tenant_id=$11',[customerId,input.title,input.notes,input.currency,subtotal,tax,total,deposit,input.expiresAt ?? null,input.id,t]);
    await client.query('DELETE FROM aegis.quote_items WHERE quote_id=$1 AND tenant_id=$2', [input.id,t]);
    for (const [index,item] of input.items.entries()) await client.query('INSERT INTO aegis.quote_items(id,tenant_id,quote_id,description,quantity,unit_price_cents,total_cents,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),t,input.id,item.description,item.quantity,item.unitPriceCents,Math.round(item.quantity*item.unitPriceCents),index]);
    await audit('quote.updated', `quote:${input.id}`, { totalCents: total }); return response({ id: input.id, totalCents: total });
   }
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`quote-number:${t}`]);
   const { rows: seq } = await client.query('SELECT count(*)::int + 1 AS n FROM aegis.quotes WHERE tenant_id=$1', [t]);
   const id = randomUUID(), number = `KDT-Q-${new Date().getUTCFullYear()}-${String(seq[0].n).padStart(6, '0')}`, publicToken = randomToken();
   await client.query('INSERT INTO aegis.quotes(id,tenant_id,customer_id,number,title,notes,status,currency,subtotal_cents,tax_cents,total_cents,deposit_cents,public_token_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6,\'draft\',$7,$8,$9,$10,$11,$12,$13)',[id,t,customerId,number,input.title,input.notes,input.currency,subtotal,tax,total,deposit,tokenHash(publicToken),input.expiresAt ?? null]);
   for (const [index,item] of input.items.entries()) await client.query('INSERT INTO aegis.quote_items(id,tenant_id,quote_id,description,quantity,unit_price_cents,total_cents,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),t,id,item.description,item.quantity,item.unitPriceCents,Math.round(item.quantity*item.unitPriceCents),index]);
   await audit('quote.created', `quote:${id}`, { totalCents: total }); return response({ id, number, totalCents: total, publicToken }, 201);
  }
  case 'quote.pdf': {
   opsRole(auth); const id = uuid(String(d.id ?? ''));
   const document = await quoteDocumentForClient(client, t, id);
   if (!document) throw new ApiError(404, 'Quote not found');
   await audit('quote.pdf_generated', `quote:${id}`);
   return pdfResponse(businessDocumentPdf(document), documentFilename('quote', document.number));
  }
  case 'quote.send': {
   opsRole(auth); const id = uuid(String(d.id ?? ''));
   const quote = (await client.query('SELECT q.id,q.number,q.title,q.currency,q.total_cents AS "totalCents",q.expires_at AS "expiresAt",q.status,COALESCE(NULLIF(a.preferred_name,\'\'),NULLIF(a.first_name,\'\'),c.name) AS "customerName",c.email AS "customerEmail" FROM aegis.quotes q JOIN aegis.customers c ON c.id=q.customer_id AND c.tenant_id=q.tenant_id LEFT JOIN aegis.customer_accounts a ON a.id=c.customer_account_id AND a.tenant_id=c.tenant_id WHERE q.id=$1 AND q.tenant_id=$2', [id,t])).rows[0];
   if (!quote) throw new ApiError(404, 'Quote not found'); if (!quote.customerEmail) throw new ApiError(400, 'The customer has no email address');
   const token = randomToken(); await client.query("UPDATE aegis.quotes SET public_token_hash=$1,status='sent',sent_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3", [tokenHash(token),id,t]);
   const quoteUrl = `${config().origin}/quote/${token}`;
   const document = await quoteDocumentForClient(client, t, id, quoteUrl);
   if (!document) throw new ApiError(404, 'Quote not found');
   const pdf = businessDocumentPdf(document);
   const result = await sendTemplateEmail({ tenantId: t, to: quote.customerEmail, templateKey: 'quote_sent', variables: { business_name: document.brand.businessName, customer_name: quote.customerName, quote_number: quote.number, total: `${quote.currency} ${(Number(quote.totalCents)/100).toFixed(2)}`, expires_at: quote.expiresAt ? new Date(quote.expiresAt).toLocaleDateString('en', { dateStyle: 'medium' }) : 'No expiry', quote_url: quoteUrl }, attachments: [{ filename: documentFilename('quote', String(quote.number)), content: pdf, contentType: 'application/pdf' }] });
   await audit('quote.sent', `quote:${id}`, { emailSent: result.sent, provider: result.provider ?? 'none', pdfAttached: true });
   return response({ ok: true, emailSent: result.sent, errorCode: result.errorCode ?? null, quoteUrl, pdfAttached: true });
  }
  case 'quote.invoice': {
   opsRole(auth); const id = uuid(String(d.id ?? ''));
   const dueDays = z.number().int().min(0).max(365).default(14).parse(d.dueDays ?? 14);
   const quote = (await client.query('SELECT q.id,q.customer_id AS "customerId",q.number,q.title,q.notes,q.currency,q.subtotal_cents AS "subtotalCents",q.tax_cents AS "taxCents",q.total_cents AS "totalCents",q.status FROM aegis.quotes q WHERE q.id=$1 AND q.tenant_id=$2 FOR UPDATE', [id,t])).rows[0];
   if (!quote) throw new ApiError(404, 'Quote not found');
   if (!['sent','accepted'].includes(String(quote.status))) throw new ApiError(409, 'Send or accept the quote before creating an invoice');
   if (Number(quote.totalCents) <= 0) throw new ApiError(400, 'An invoice requires a positive total');
   const existing = (await client.query('SELECT id,number,public_token_enc FROM aegis.invoices WHERE quote_id=$1 AND tenant_id=$2', [id,t])).rows[0];
   if (existing) return response({ alreadyExists: true, invoiceId: existing.id, invoiceNumber: existing.number, invoiceUrl: invoicePublicUrl(existing.public_token_enc, existing.id) });
   const invoiceId = randomUUID(), token = randomToken();
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`invoice-number:${t}`]);
   const { rows: seq } = await client.query('SELECT count(*)::int + 1 AS n FROM aegis.invoices WHERE tenant_id=$1', [t]);
   const number = `KDT-I-${new Date().getUTCFullYear()}-${String(seq[0].n).padStart(6, '0')}`;
   await client.query("INSERT INTO aegis.invoices(id,tenant_id,customer_id,quote_id,number,total_cents,subtotal_cents,tax_cents,currency,status,due_at,notes,public_token_hash,public_token_enc,issued_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'issued',clock_timestamp()+make_interval(days=>$10),$11,$12,$13,clock_timestamp(),$14)", [invoiceId,t,quote.customerId,id,number,quote.totalCents,quote.subtotalCents,quote.taxCents,quote.currency,dueDays,quote.notes,tokenHash(token),encryptValue(token,`invoice.public.token.${invoiceId}`),auth.user.id]);
   await client.query('INSERT INTO aegis.invoice_items(id,tenant_id,invoice_id,description,quantity,unit_price_cents,total_cents,sort_order) SELECT gen_random_uuid(),tenant_id,$1,description,quantity,unit_price_cents,total_cents,sort_order FROM aegis.quote_items WHERE quote_id=$2 AND tenant_id=$3 ORDER BY sort_order', [invoiceId,id,t]);
   const invoiceUrl = `${config().origin}/invoice/${token}`;
   await audit('invoice.created', `invoice:${invoiceId}`, { quoteNumber: String(quote.number), totalCents: Number(quote.totalCents), dueDays });
   return response({ invoiceId, invoiceNumber: number, invoiceUrl }, 201);
  }
  case 'invoice.send': {
   opsRole(auth); const id = uuid(String(d.id ?? ''));
   const invoice = (await client.query('SELECT i.id,i.number,i.status,i.currency,i.total_cents AS "totalCents",i.due_at AS "dueAt",i.public_token_enc,COALESCE(NULLIF(a.preferred_name,\'\'),NULLIF(a.first_name,\'\'),c.name) AS "customerName",COALESCE(c.email,\'\') AS "customerEmail" FROM aegis.invoices i JOIN aegis.customers c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id LEFT JOIN aegis.customer_accounts a ON a.id=c.customer_account_id AND a.tenant_id=c.tenant_id WHERE i.id=$1 AND i.tenant_id=$2 FOR UPDATE OF i', [id,t])).rows[0];
   if (!invoice) throw new ApiError(404, 'Invoice not found');
   if (String(invoice.status) === 'paid') throw new ApiError(409, 'Paid invoices cannot be resent');
   if (!invoice.customerEmail) throw new ApiError(400, 'The customer has no email address');
   let token = '';
   try { token = invoice.public_token_enc ? decryptValue(String(invoice.public_token_enc), `invoice.public.token.${id}`) : ''; } catch { token = ''; }
   if (!token) {
    token = randomToken();
    await client.query('UPDATE aegis.invoices SET public_token_hash=$1,public_token_enc=$2,updated_at=clock_timestamp() WHERE id=$3 AND tenant_id=$4', [tokenHash(token), encryptValue(token, `invoice.public.token.${id}`), id, t]);
   }
   const invoiceUrl = `${config().origin}/invoice/${token}`;
   const document = await invoiceDocumentForClient(client, t, id, invoiceUrl);
   if (!document) throw new ApiError(404, 'Invoice not found');
   const result = await sendTemplateEmail({ tenantId: t, to: invoice.customerEmail, templateKey: 'invoice_sent', variables: { business_name: document.brand.businessName, customer_name: invoice.customerName, invoice_number: invoice.number, total: `${invoice.currency} ${(Number(invoice.totalCents)/100).toFixed(2)}`, due_at: invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en', { dateStyle: 'medium' }) : 'On receipt', invoice_url: invoiceUrl }, attachments: [{ filename: documentFilename('invoice', String(invoice.number)), content: businessDocumentPdf(document), contentType: 'application/pdf' }] });
   await client.query('UPDATE aegis.invoices SET sent_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2', [id,t]);
   await audit('invoice.sent', `invoice:${id}`, { emailSent: result.sent, provider: result.provider ?? 'none', pdfAttached: true });
   return response({ ok: true, emailSent: result.sent, errorCode: result.errorCode ?? null, invoiceUrl, pdfAttached: true });
  }
  case 'invoice.pdf': {
   opsRole(auth); const id = uuid(String(d.id ?? ''));
   const document = await invoiceDocumentForClient(client, t, id);
   if (!document) throw new ApiError(404, 'Invoice not found');
   await audit('invoice.pdf_generated', `invoice:${id}`);
   return pdfResponse(businessDocumentPdf(document), documentFilename('invoice', document.number));
  }
  case 'invoice.link': {
   opsRole(auth); const id = uuid(String(d.id ?? ''));
   const invoice = (await client.query('SELECT id,number,public_token_enc FROM aegis.invoices WHERE id=$1 AND tenant_id=$2', [id,t])).rows[0];
   if (!invoice) throw new ApiError(404, 'Invoice not found');
   const url = invoicePublicUrl(String(invoice.public_token_enc ?? ''), id);
   if (!url) throw new ApiError(409, 'Email the invoice once to create its secure payment link');
   return response({ invoiceId: id, invoiceNumber: invoice.number, invoiceUrl: url });
  }
  case 'quote.status': {
   opsRole(auth); const id = uuid(String(d.id ?? '')), status = z.enum(['draft','sent','accepted','declined','expired']).parse(d.status);
   const r = await client.query('UPDATE aegis.quotes SET status=$1,updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3',[status,id,t]); if (!r.rowCount) throw new ApiError(404, 'Quote not found'); await audit('quote.status_changed', `quote:${id}`, { status }); return response({ ok: true });
  }
  case 'payment.save': {
   role(auth);
   const input = z.object({ stripeEnabled: z.boolean(), stripePublishableKey: optionalText(200), stripeSecret: optionalText(300), stripeWebhookSecret: optionalText(300), ziinaEnabled: z.boolean(), ziinaToken: optionalText(500), ziinaWebhookSecret: optionalText(300), ziinaTestMode: z.boolean(), currency: z.string().regex(/^[A-Z]{3}$/) }).strict().parse(d);
   if (input.stripePublishableKey && !/^pk_(test|live)_[A-Za-z0-9]{8,}$/.test(input.stripePublishableKey)) throw new ApiError(400, 'Stripe publishable key format is invalid');
   if (input.stripeSecret && !/^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/.test(input.stripeSecret)) throw new ApiError(400, 'Stripe secret key format is invalid');
   if (input.stripeWebhookSecret && !/^whsec_[A-Za-z0-9]{8,}$/.test(input.stripeWebhookSecret)) throw new ApiError(400, 'Stripe webhook secret format is invalid');
   if (input.ziinaToken && input.ziinaToken.length < 16) throw new ApiError(400, 'Ziina token is too short');
   if (input.ziinaWebhookSecret && input.ziinaWebhookSecret.length < 16) throw new ApiError(400, 'Ziina webhook secret is too short');
   const existing = (await client.query('SELECT * FROM aegis.payment_settings WHERE tenant_id=$1',[t])).rows[0];
   await client.query('INSERT INTO aegis.payment_settings(tenant_id,stripe_enabled,stripe_publishable_key,stripe_secret_enc,stripe_webhook_secret_enc,ziina_enabled,ziina_token_enc,ziina_webhook_secret_enc,ziina_test_mode,currency) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(tenant_id) DO UPDATE SET stripe_enabled=$2,stripe_publishable_key=$3,stripe_secret_enc=CASE WHEN $4=\'\' THEN payment_settings.stripe_secret_enc ELSE $4 END,stripe_webhook_secret_enc=CASE WHEN $5=\'\' THEN payment_settings.stripe_webhook_secret_enc ELSE $5 END,ziina_enabled=$6,ziina_token_enc=CASE WHEN $7=\'\' THEN payment_settings.ziina_token_enc ELSE $7 END,ziina_webhook_secret_enc=CASE WHEN $8=\'\' THEN payment_settings.ziina_webhook_secret_enc ELSE $8 END,ziina_test_mode=$9,currency=$10,updated_at=clock_timestamp()',[t,input.stripeEnabled,input.stripePublishableKey,input.stripeSecret?encryptValue(input.stripeSecret,'payments.stripe.secret'):'',input.stripeWebhookSecret?encryptValue(input.stripeWebhookSecret,'payments.stripe.webhook'):'',input.ziinaEnabled,input.ziinaToken?encryptValue(input.ziinaToken,'payments.ziina.token'):'',input.ziinaWebhookSecret?encryptValue(input.ziinaWebhookSecret,'payments.ziina.webhook'):'',input.ziinaTestMode,input.currency]);
   await audit('payment.settings_updated', 'payment_settings', { stripeEnabled: input.stripeEnabled, ziinaEnabled: input.ziinaEnabled, existing: Boolean(existing) });
   return response({ ok: true });
  }
  case 'payment.test': {
   role(auth); const provider = z.enum(['stripe','ziina']).parse(d.provider);
   const status = await providerStatus(t); if (!status[provider]) throw new ApiError(400, `${provider} is not configured`);
   if (provider === 'stripe') {
    const { decryptValue } = await import('./crypto'); const row = (await client.query('SELECT stripe_secret_enc FROM aegis.payment_settings WHERE tenant_id=$1',[t])).rows[0];
    const res = await fetch('https://api.stripe.com/v1/balance', { headers: { Authorization: `Bearer ${decryptValue(row.stripe_secret_enc,'payments.stripe.secret')}` }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new ApiError(400, 'Stripe rejected the configured credentials');
    await audit('payment.provider_tested', 'payment_settings', { provider }); return response({ ok: true, message: 'Stripe credentials accepted.' });
   }
   await audit('payment.provider_tested', 'payment_settings', { provider }); return response({ ok: true, message: 'Ziina credentials are saved. Ziina does not expose a read-only test endpoint; create a test-mode checkout to verify.' });
  }
  case 'email.save': {
   role(auth);
   const input = z.object({ primaryProvider: z.enum(['smtp','graph']), secondaryProvider: z.enum(['smtp','graph']).nullable(), smtpHost: optionalText(255), smtpPort: z.number().int().min(1).max(65535), smtpSecure: z.boolean(), smtpUser: optionalText(255), smtpPassword: optionalText(500), smtpFrom: optionalText(254), graphTenantId: optionalText(64), graphClientId: optionalText(64), graphClientSecret: optionalText(500), graphSender: optionalText(254) }).strict().parse(d);
   if (input.secondaryProvider && input.secondaryProvider === input.primaryProvider) throw new ApiError(400, 'Primary and secondary providers must be different');
   if (input.smtpFrom && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(input.smtpFrom)) throw new ApiError(400, 'SMTP From address is invalid');
   if (input.graphSender && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(input.graphSender)) throw new ApiError(400, 'Graph sender address is invalid');
   await client.query('INSERT INTO aegis.email_settings(tenant_id,primary_provider,secondary_provider,smtp_host,smtp_port,smtp_secure,smtp_user,smtp_password_enc,smtp_from,graph_tenant_id,graph_client_id,graph_client_secret_enc,graph_sender) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(tenant_id) DO UPDATE SET primary_provider=$2,secondary_provider=$3,smtp_host=$4,smtp_port=$5,smtp_secure=$6,smtp_user=$7,smtp_password_enc=CASE WHEN $8=\'\' THEN email_settings.smtp_password_enc ELSE $8 END,smtp_from=$9,graph_tenant_id=$10,graph_client_id=$11,graph_client_secret_enc=CASE WHEN $12=\'\' THEN email_settings.graph_client_secret_enc ELSE $12 END,graph_sender=$13,updated_at=clock_timestamp()',[t,input.primaryProvider,input.secondaryProvider,input.smtpHost,input.smtpPort,input.smtpSecure,input.smtpUser,input.smtpPassword?encryptValue(input.smtpPassword,'email.smtp.password'):'',input.smtpFrom,input.graphTenantId,input.graphClientId,input.graphClientSecret?encryptValue(input.graphClientSecret,'email.graph.secret'):'',input.graphSender]);
   await audit('email.settings_updated', 'email_settings', { primary: input.primaryProvider, secondary: input.secondaryProvider ?? 'none' }); return response({ ok: true });
  }
  case 'email.test': {
   role(auth); const to = z.email().parse(d.to); const result = await sendEmail({ tenantId: t, to, subject: 'KOKO portal email test', html: '<p>This is a test message from your KOKO DID THAT portal. Email delivery is configured correctly.</p>', text: 'This is a test message from your KOKO DID THAT portal. Email delivery is configured correctly.', templateKey: 'test' });
   await audit('email.test_sent', 'email_settings', { sent: result.sent, provider: result.provider ?? 'none' });
   if (!result.sent) throw new ApiError(502, `Email delivery failed (${result.errorCode ?? 'unknown'}). Check the email log.`);
   return response({ ok: true, provider: result.provider });
  }
  case 'template.save': {
   role(auth); const input = z.object({ id: z.uuid().optional(), key: z.string().regex(/^[a-z0-9_]{3,50}$/), name: z.string().trim().min(2).max(100), subject: z.string().trim().min(2).max(200), html: z.string().min(20).max(100000), text: z.string().min(10).max(50000), active: z.boolean().default(true) }).strict().parse(d);
   const html = sanitizeEmailHtml(input.html);
   if (input.id) { const r = await client.query('UPDATE aegis.email_templates SET key=$1,name=$2,subject=$3,html=$4,text=$5,active=$6,updated_at=clock_timestamp() WHERE id=$7 AND tenant_id=$8',[input.key,input.name,input.subject,html,input.text,input.active,input.id,t]); if (!r.rowCount) throw new ApiError(404, 'Template not found'); }
   else await client.query('INSERT INTO aegis.email_templates(id,tenant_id,key,name,subject,html,text,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(tenant_id,key) DO UPDATE SET name=$4,subject=$5,html=$6,text=$7,active=$8,updated_at=clock_timestamp()',[randomUUID(),t,input.key,input.name,input.subject,html,input.text,input.active]);
   await audit('email.template_saved', `template:${input.key}`); return response({ ok: true });
  }
  case 'template.delete': { role(auth); const id = uuid(String(d.id ?? '')); const r = await client.query('DELETE FROM aegis.email_templates WHERE id=$1 AND tenant_id=$2',[id,t]); if (!r.rowCount) throw new ApiError(404, 'Template not found'); await audit('email.template_deleted', `template:${id}`); return response({ ok: true }); }
  case 'announcement.save': {
   role(auth); const input = z.object({ id: z.uuid().optional(), title: z.string().trim().min(2).max(160), body: z.string().trim().min(2).max(4000), audience: z.enum(['all','customers','staff']), active: z.boolean().default(true), startsAt: dateValue, endsAt: dateValue }).strict().parse(d);
   if (input.id) { const r = await client.query('UPDATE aegis.announcements SET title=$1,body=$2,audience=$3,active=$4,starts_at=$5,ends_at=$6,updated_at=clock_timestamp() WHERE id=$7 AND tenant_id=$8',[input.title,input.body,input.audience,input.active,input.startsAt ?? null,input.endsAt ?? null,input.id,t]); if (!r.rowCount) throw new ApiError(404, 'Announcement not found'); }
   else await client.query('INSERT INTO aegis.announcements(id,tenant_id,title,body,audience,active,starts_at,ends_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),t,input.title,input.body,input.audience,input.active,input.startsAt ?? null,input.endsAt ?? null]);
   await audit('announcement.saved', 'announcement'); return response({ ok: true });
  }
  case 'announcement.delete': { role(auth); const id = uuid(String(d.id ?? '')); const r = await client.query('DELETE FROM aegis.announcements WHERE id=$1 AND tenant_id=$2',[id,t]); if (!r.rowCount) throw new ApiError(404, 'Announcement not found'); await audit('announcement.deleted', `announcement:${id}`); return response({ ok: true }); }
  case 'catalog.save': {
   role(auth); const input = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2).max(160), description: optionalText(1000), kind: z.enum(['product','service','custom']), priceCents: moneyCents, currency: z.string().regex(/^[A-Z]{3}$/), active: z.boolean().default(true), sortOrder: z.number().int().min(0).max(999).default(0), categoryId: z.uuid().nullable().optional(), slug: optionalText(80), imageUrl: optionalText(500), imageKey: optionalText(300), sku: optionalText(80) }).strict().parse(d);
   if (input.categoryId) { const category = await client.query('SELECT id FROM aegis.catalog_categories WHERE id=$1 AND tenant_id=$2',[input.categoryId,t]); if (!category.rowCount) throw new ApiError(400,'Category not found'); }
   const slug = (input.slug || input.name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80) || `item-${randomUUID().slice(0,8)}`;
   if (input.id) { const r = await client.query('UPDATE aegis.catalog_items SET name=$1,description=$2,kind=$3,price_cents=$4,currency=$5,active=$6,sort_order=$7,category_id=$8,slug=$9,image_url=$10,image_key=$11,sku=$12,updated_at=clock_timestamp() WHERE id=$13 AND tenant_id=$14',[input.name,input.description,input.kind,input.priceCents,input.currency,input.active,input.sortOrder,input.categoryId ?? null,slug,input.imageUrl,input.imageKey,input.sku,input.id,t]); if (!r.rowCount) throw new ApiError(404, 'Catalog item not found'); }
   else await client.query('INSERT INTO aegis.catalog_items(id,tenant_id,name,description,kind,price_cents,currency,active,sort_order,category_id,slug,image_url,image_key,sku) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[randomUUID(),t,input.name,input.description,input.kind,input.priceCents,input.currency,input.active,input.sortOrder,input.categoryId ?? null,slug,input.imageUrl,input.imageKey,input.sku]);
   await audit('catalog.saved', 'catalog', { category: input.categoryId ?? 'none' }); return response({ ok: true, slug });
  }
  case 'catalog.delete': { role(auth); const id = uuid(String(d.id ?? '')); const r = await client.query('DELETE FROM aegis.catalog_items WHERE id=$1 AND tenant_id=$2',[id,t]); if (!r.rowCount) throw new ApiError(404, 'Catalog item not found'); await audit('catalog.deleted', `catalog:${id}`); return response({ ok: true }); }
  case 'checkout.save': {
   role(auth); const input = z.object({ ordersEnabled: z.boolean(), checkoutMode: z.enum(['request','payment','deposit']), taxRate: z.number().min(0).max(100), depositPercent: z.number().min(1).max(100), minOrderCents: moneyCents, successMessage: z.string().trim().min(2).max(1000), statuses: z.array(z.string().trim().min(1).max(40)).min(1).max(12), customFields: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{2,40}$/), label: z.string().trim().min(1).max(80), type: z.enum(['text','textarea','select','checkbox']), required: z.boolean(), options: z.array(z.string().max(80)).max(30).optional() }).strict()).max(12) }).strict().parse(d);
   await client.query('INSERT INTO aegis.checkout_settings(tenant_id,orders_enabled,checkout_mode,tax_rate,deposit_percent,min_order_cents,success_message,statuses,custom_fields) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(tenant_id) DO UPDATE SET orders_enabled=$2,checkout_mode=$3,tax_rate=$4,deposit_percent=$5,min_order_cents=$6,success_message=$7,statuses=$8,custom_fields=$9,updated_at=clock_timestamp()',[t,input.ordersEnabled,input.checkoutMode,input.taxRate,input.depositPercent,input.minOrderCents,input.successMessage,JSON.stringify(input.statuses),JSON.stringify(input.customFields)]);
   await audit('checkout.settings_updated', 'checkout_settings'); return response({ ok: true });
  }
  case 'discount.save': {
   role(auth); const input = z.object({ id: z.uuid().optional(), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/), kind: z.enum(['fixed_cart','percentage','free']), value: z.number().min(0).max(1000000), minOrderCents: moneyCents.default(0), startsAt: dateValue, endsAt: dateValue, usageLimit: z.number().int().positive().max(1000000).nullable(), active: z.boolean().default(true), note: optionalText(300) }).strict().parse(d);
   if (input.kind === 'percentage' && (input.value <= 0 || input.value > 100)) throw new ApiError(400, 'Percentage discounts must be between 1 and 100');
   if (input.kind === 'fixed_cart' && input.value <= 0) throw new ApiError(400, 'Fixed cart price must be greater than zero');
   if (input.kind === 'free' && input.value !== 0) throw new ApiError(400, 'Complimentary carts must have a value of zero');
   if (input.startsAt && input.endsAt && input.startsAt >= input.endsAt) throw new ApiError(400, 'The end date must be after the start date');
   if (input.id) { const r = await client.query('UPDATE aegis.discount_codes SET code=$1,kind=$2,value=$3,min_order_cents=$4,starts_at=$5,ends_at=$6,usage_limit=$7,active=$8,note=$9,updated_at=clock_timestamp() WHERE id=$10 AND tenant_id=$11',[input.code,input.kind,input.value,input.minOrderCents,input.startsAt ?? null,input.endsAt ?? null,input.usageLimit,input.active,input.note,input.id,t]); if (!r.rowCount) throw new ApiError(404, 'Discount not found'); }
   else await client.query('INSERT INTO aegis.discount_codes(id,tenant_id,code,kind,value,min_order_cents,starts_at,ends_at,usage_limit,active,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[randomUUID(),t,input.code,input.kind,input.value,input.minOrderCents,input.startsAt ?? null,input.endsAt ?? null,input.usageLimit,input.active,input.note]);
   await audit('discount.saved', `discount:${input.code}`, { kind: input.kind }); return response({ ok: true });
  }
  case 'discount.delete': { role(auth); const id = uuid(String(d.id ?? '')); const r = await client.query('DELETE FROM aegis.discount_codes WHERE id=$1 AND tenant_id=$2',[id,t]); if (!r.rowCount) throw new ApiError(404, 'Discount not found'); await audit('discount.deleted', `discount:${id}`); return response({ ok: true }); }
  case 'order.status': {
   opsRole(auth); const id = uuid(String(d.id ?? '')), status = z.string().trim().min(1).max(40).parse(d.status), note = optionalText(300).parse(d.note ?? '');
   const settings = (await client.query('SELECT statuses FROM aegis.checkout_settings WHERE tenant_id=$1',[t])).rows[0]; const allowed = Array.isArray(settings?.statuses) ? settings.statuses as string[] : ['new','confirmed','in_progress','ready','completed','cancelled'];
   if (!allowed.includes(status)) throw new ApiError(400, 'Status is not part of the configured workflow');
   const order = (await client.query('SELECT id,number,customer_name AS "customerName",customer_email AS "customerEmail",currency,total_cents AS "totalCents" FROM aegis.orders WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0]; if (!order) throw new ApiError(404, 'Order not found');
   await client.query('UPDATE aegis.orders SET status=$1,updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3',[status,id,t]);
   await client.query('INSERT INTO aegis.order_status_events(id,tenant_id,order_id,status,note,actor_kind,actor_id) VALUES($1,$2,$3,$4,$5,\'staff\',$6)',[randomUUID(),t,id,status,note,auth.user.id]);
   await audit('order.status_changed', `order:${id}`, { status });
   if (d.notify === true && order.customerEmail) await sendEmail({ tenantId: t, to: order.customerEmail, subject: `Order ${order.number} is now ${status.replaceAll('_',' ')}`, html: `<p>Hello ${order.customerName.replace(/[<>&]/g,'')},</p><p>Your order ${order.number} is now <strong>${status.replaceAll('_',' ')}</strong>.</p>`, text: `Hello ${order.customerName},\n\nYour order ${order.number} is now ${status.replaceAll('_',' ')}.` }).catch(() => undefined);
   return response({ ok: true });
  }
  case 'backup.export': {
   role(auth); const passphrase = z.string().min(12).max(256).parse(d.passphrase);
   const result = await exportBackup(t, passphrase); const filename = `koko-backup-${new Date().toISOString().slice(0,10)}-${randomUUID().slice(0,8)}.json`;
   await client.query('INSERT INTO aegis.backups(id,tenant_id,filename,size_bytes,checksum,version,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),t,filename,result.size,result.checksum,result.payload.version,optionalText(300).parse(d.note ?? ''),auth.user.id]);
   await audit('backup.exported', 'backup', { size: result.size, version: result.payload.version });
   return new Response(result.envelope, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  case 'backup.import': {
   role(auth); const passphrase = z.string().min(12).max(256).parse(d.passphrase), archive = d.archive, dryRun = Boolean(d.dryRun), confirm = String(d.confirm ?? '');
   const payload = decryptBackup(archive, passphrase);
   const result = await restoreBackup({ tenantId: t, actorId: auth.user.id, sessionId: auth.sessionId, ip: context.ip, correlationId: context.correlationId, payload, dryRun, confirm: dryRun ? 'RESTORE' : confirm });
   if (!dryRun) await audit('backup.imported', 'backup', { version: payload.version });
   return response({ ...result, summary: backupSummary(payload) });
  }
  case 'locale.save': {
   role(auth); const input = z.object({ code: z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/), label: z.string().trim().min(2).max(60), native: z.string().trim().min(1).max(60), dir: z.enum(['ltr','rtl']), dictionary: z.record(z.string().max(80), z.string().max(1000)) }).strict().parse(d);
   for (const key of Object.keys(input.dictionary)) if (!(translationKeys as string[]).includes(key)) throw new ApiError(400, `Unknown translation key: ${key}`);
   const current = (await client.query('SELECT locale_overrides AS o FROM aegis.tenant_settings WHERE tenant_id=$1',[t])).rows[0]?.o ?? {};
   const next = { ...current, [input.code]: { label: input.label, native: input.native, dir: input.dir, dictionary: input.dictionary } };
   await client.query('INSERT INTO aegis.tenant_settings(tenant_id,locale_overrides) VALUES($1,$2) ON CONFLICT(tenant_id) DO UPDATE SET locale_overrides=$2,updated_at=clock_timestamp()',[t,JSON.stringify(next)]);
   await audit('locale.saved', `locale:${input.code}`); return response({ ok: true });
  }
 }
 const extra = await adminExtraAction(client, auth, context, envelope.action, d);
 if (extra) return extra;
 throw new ApiError(400, 'Unknown admin action');
}
function safeUrl(value: string): string {
 if (/^\/(?!\/)[A-Za-z0-9/_?=&.%+-]*$/.test(value)) return value;
 try { const url = new URL(value); if (url.protocol === 'https:' && !url.username && !url.password) return url.toString(); } catch { /* invalid */ }
 throw new ApiError(400, 'Links must be HTTPS URLs or site-relative paths');
}
export function sanitizeEmailHtml(value: string): string {
 return value.replace(/<\s*(script|iframe|object|embed|form|link|meta)[\s\S]*?>[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/<\s*(script|iframe|object|embed|form|link|meta)[^>]*\/?>/gi, '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*(\2)/gi, '$1="#"');
}
