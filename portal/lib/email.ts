import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import type { PoolClient } from 'pg';
import { database, transaction } from './db';
import { decryptValue, encryptValue } from './crypto';
import { logError, logInfo } from './logger';

export type EmailProvider = 'smtp' | 'graph';
export type EmailSettings = {
 tenantId: string; primaryProvider: EmailProvider; secondaryProvider: EmailProvider | null;
 smtpHost: string; smtpPort: number; smtpSecure: boolean; smtpUser: string; smtpPasswordEnc: string; smtpFrom: string;
 graphTenantId: string; graphClientId: string; graphClientSecretEnc: string; graphSender: string;
};
export type EmailAttachment = { filename: string; content: Uint8Array; contentType: string };
type Delivery = { provider: EmailProvider; to: string; subject: string; html: string; text: string; from: string; attachments?: EmailAttachment[] };
const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[^\s@<>]{2,63}$/;

export function validEmail(value: string): boolean { return value.length <= 254 && EMAIL_RE.test(value); }
export function escapeHtml(value: string): string {
 return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}
export function renderTemplate(template: string, variables: Record<string, string | number | null | undefined>, html = false): string {
 return template.replace(/\{\{\s*([a-z0-9_]{1,40})\s*\}\}/gi, (_match, key: string) => {
  const value = variables[key] ?? '';
  return html ? escapeHtml(String(value)) : String(value);
 });
}
export function defaultTemplates(tenantName = 'KOKO DID THAT') {
 const shell = (heading: string, intro: string, body: string, cta = '') => `<!doctype html><html><body style="margin:0;background:#f5f1ea;font-family:Georgia,'Times New Roman',serif;color:#1d1d1b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f1ea;padding:32px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e6ded1"><tr><td style="padding:28px 32px;border-bottom:1px solid #e6ded1;font-family:Arial,sans-serif;letter-spacing:4px;font-size:13px;color:#8a6a2f">${escapeHtml(tenantName)}</td></tr><tr><td style="padding:36px 32px"><h1 style="font-size:28px;line-height:1.2;margin:0 0 16px;font-weight:400">${escapeHtml(heading)}</h1><p style="font-size:15px;line-height:1.7;color:#5b554c;margin:0 0 22px">${escapeHtml(intro)}</p>${body}${cta}</td></tr><tr><td style="padding:20px 32px;background:#faf8f4;font-family:Arial,sans-serif;font-size:11px;color:#7b7367">Sent securely by ${escapeHtml(tenantName)}. If you did not expect this message, you can ignore it.</td></tr></table></td></tr></table></body></html>`;
 return [
  { key: 'customer_welcome', name: 'Customer welcome', subject: 'Welcome to {{business_name}}', text: 'Hello {{customer_name}},\n\nYour account is ready. You can now book appointments, view quotes and download receipts.\n\n{{business_name}}', html: shell('Welcome, {{customer_name}}.', 'Your account is ready. Book appointments, review quotes and keep every receipt in one place.', '<p style="font-size:14px;color:#5b554c">Use the button below to open your account.</p>', '<a href="{{account_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px">Open my account</a>') },
  { key: 'email_verification', name: 'Email verification', subject: 'Verify your email for {{business_name}}', text: 'Hello {{customer_name}},\n\nVerify your email: {{verify_url}}\n\nThis link expires in 24 hours.', html: shell('One quick check.', 'Verify your email address to secure your account and enable booking payments.', '<p style="font-size:14px;color:#5b554c">This link expires in 24 hours.</p>', '<a href="{{verify_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px">Verify my email</a>') },
  { key: 'password_reset', name: 'Password reset', subject: 'Reset your {{business_name}} password', text: 'Hello {{customer_name}},\n\nReset your password: {{reset_url}}\n\nThis link expires in 60 minutes. If you did not request it, ignore this email.', html: shell('Reset your password.', 'We received a request to reset your account password. This link expires in 60 minutes.', '<p style="font-size:14px;color:#5b554c">If you did not request a reset, no action is needed.</p>', '<a href="{{reset_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px">Choose a new password</a>') },
  { key: 'booking_confirmation', name: 'Booking confirmation', subject: 'Your {{business_name}} appointment', text: 'Hello {{customer_name}},\n\nYour appointment for {{service_name}} is confirmed for {{appointment_time}}.\n\nReference: {{reference}}', html: shell('Your appointment is confirmed.', '{{service_name}} with {{business_name}}.', '<table role="presentation" cellspacing="0" cellpadding="0" style="font-family:Arial,sans-serif;font-size:14px;color:#3f3a33"><tr><td style="padding:6px 0;color:#7b7367">When</td><td style="padding:6px 0 6px 24px">{{appointment_time}}</td></tr><tr><td style="padding:6px 0;color:#7b7367">Reference</td><td style="padding:6px 0 6px 24px">{{reference}}</td></tr></table>', '') },
  { key: 'quote_sent', name: 'Quote sent', subject: 'Your quote {{quote_number}} from {{business_name}}', text: 'Hello {{customer_name}},\n\nYour quote {{quote_number}} is ready: {{quote_url}}\n\nTotal: {{total}}\nValid until: {{expires_at}}', html: shell('Your quote is ready.', 'Quote {{quote_number}} has been prepared for you.', '<p style="font-family:Arial,sans-serif;font-size:24px;color:#1d1d1b;margin:0 0 18px">{{total}}</p><p style="font-size:14px;color:#5b554c">Valid until {{expires_at}}.</p>', '<a href="{{quote_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px">Review and accept</a>') },
  { key: 'invoice_sent', name: 'Invoice sent', subject: 'Invoice {{invoice_number}} from {{business_name}}', text: 'Hello {{customer_name}},\n\nInvoice {{invoice_number}} has been issued for {{total}}.\nDue: {{due_at}}\nView and pay: {{invoice_url}}\n\nA branded PDF is attached for your records.', html: shell('Your invoice is ready.', 'Invoice {{invoice_number}} has been issued for {{total}}.', '<p style="font-size:14px;color:#5b554c">Due {{due_at}}. A branded PDF is attached for your records.</p>', '<a href="{{invoice_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px">View and pay invoice</a>') },
  { key: 'payment_receipt', name: 'Payment receipt', subject: 'Receipt {{receipt_number}} from {{business_name}}', text: 'Hello {{customer_name}},\n\nThank you. Your payment of {{amount}} has been received.\nReceipt: {{receipt_number}}\nDownload: {{receipt_url}}', html: shell('Payment received.', 'Thank you. Your receipt is ready.', '<p style="font-family:Arial,sans-serif;font-size:24px;color:#1d1d1b;margin:0 0 6px">{{amount}}</p><p style="font-size:13px;color:#7b7367">Receipt {{receipt_number}}</p>', '<a href="{{receipt_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px">Download receipt</a>') },
  { key: 'order_confirmation', name: 'Order confirmation', subject: 'Order {{order_number}} received by {{business_name}}', text: 'Hello {{customer_name}},\n\nWe have received order {{order_number}}.\nTotal: {{total}}\nStatus: {{status}}', html: shell('Your order is with us.', 'Order {{order_number}} has been received and is now in our atelier workflow.', '<p style="font-family:Arial,sans-serif;font-size:22px;color:#1d1d1b;margin:0 0 6px">{{total}}</p><p style="font-size:13px;color:#7b7367">Current status: {{status}}</p>', '') },
  { key: 'announcement', name: 'Announcement', subject: '{{title}} — {{business_name}}', text: '{{body}}\n\n{{business_name}}', html: shell('{{title}}', '{{body}}', '', '') },
 ];
}

export async function ensureEmailTemplates(client: PoolClient, tenantId: string, tenantName?: string): Promise<void> {
 const name = tenantName || (await client.query('SELECT name FROM aegis.brand_settings WHERE tenant_id=$1', [tenantId])).rows[0]?.name || 'KOKO DID THAT';
 for (const template of defaultTemplates(String(name))) {
  await client.query('INSERT INTO aegis.email_templates(id,tenant_id,key,name,subject,html,text) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(tenant_id,key) DO NOTHING', [randomUUID(), tenantId, template.key, template.name, template.subject, template.html, template.text]);
 }
}
export async function loadEmailSettings(tenantId: string): Promise<EmailSettings | null> {
 return transaction(tenantId, async client => {
  const { rows } = await client.query('SELECT * FROM aegis.email_settings WHERE tenant_id=$1', [tenantId]);
  const r = rows[0]; if (!r) return null;
  return { tenantId, primaryProvider: r.primary_provider, secondaryProvider: r.secondary_provider, smtpHost: r.smtp_host, smtpPort: r.smtp_port, smtpSecure: r.smtp_secure, smtpUser: r.smtp_user, smtpPasswordEnc: r.smtp_password_enc, smtpFrom: r.smtp_from, graphTenantId: r.graph_tenant_id, graphClientId: r.graph_client_id, graphClientSecretEnc: r.graph_client_secret_enc, graphSender: r.graph_sender };
 });
}
export function emailConfigured(settings: EmailSettings | null, provider: EmailProvider): boolean {
 if (!settings) return false;
 if (provider === 'smtp') return Boolean(settings.smtpHost && settings.smtpFrom && validEmail(settings.smtpFrom));
 return Boolean(settings.graphTenantId && settings.graphClientId && settings.graphClientSecretEnc && settings.graphSender && validEmail(settings.graphSender));
}
async function smtpSend(settings: EmailSettings, message: Delivery): Promise<string> {
 if (!emailConfigured(settings, 'smtp')) throw new Error('SMTP_NOT_CONFIGURED');
 if (/^(localhost|127\.|0\.0\.0\.0|\[?::1\]?$|169\.254\.169\.254|metadata\.google\.internal)/i.test(settings.smtpHost)) throw new Error('SMTP_HOST_BLOCKED');
 const transport = nodemailer.createTransport({
  host: settings.smtpHost, port: settings.smtpPort, secure: settings.smtpSecure,
  auth: settings.smtpUser ? { user: settings.smtpUser, pass: decryptValue(settings.smtpPasswordEnc, 'email.smtp.password') } : undefined,
  connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000, tls: { minVersion: 'TLSv1.2' },
 });
 const result = await transport.sendMail({ from: message.from, to: message.to, subject: message.subject, html: message.html, text: message.text, attachments: message.attachments?.map(a => ({ filename: a.filename, content: Buffer.from(a.content), contentType: a.contentType })) });
 return String(result.messageId ?? 'smtp-accepted');
}
async function graphToken(settings: EmailSettings): Promise<string> {
 if (!emailConfigured(settings, 'graph')) throw new Error('GRAPH_NOT_CONFIGURED');
 if (!/^[a-f0-9-]{36}$/i.test(settings.graphTenantId) || !/^[a-f0-9-]{36}$/i.test(settings.graphClientId)) throw new Error('GRAPH_INVALID_ID');
 const body = new URLSearchParams({ client_id: settings.graphClientId, client_secret: decryptValue(settings.graphClientSecretEnc, 'email.graph.secret'), scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' });
 const response = await fetch(`https://login.microsoftonline.com/${settings.graphTenantId}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(10000) });
 if (!response.ok) throw new Error('GRAPH_TOKEN_FAILED');
 const json = await response.json() as { access_token?: string };
 if (!json.access_token) throw new Error('GRAPH_TOKEN_FAILED');
 return json.access_token;
}
async function graphSend(settings: EmailSettings, message: Delivery): Promise<string> {
 const token = await graphToken(settings);
 const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(settings.graphSender)}/sendMail`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ message: { subject: message.subject, body: { contentType: 'HTML', content: message.html }, toRecipients: [{ emailAddress: { address: message.to } }], ...(message.attachments?.length ? { attachments: message.attachments.map(a => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.filename, contentType: a.contentType, contentBytes: Buffer.from(a.content).toString('base64') })) } : {}) }, saveToSentItems: true }),
  signal: AbortSignal.timeout(15000),
 });
 if (response.status !== 202) throw new Error(`GRAPH_SEND_FAILED_${response.status}`);
 return `graph-${Date.now()}`;
}
export type SendResult = { sent: boolean; provider?: EmailProvider; attempts: number; errorCode?: string };
export type StoredEmailTransport = { id: string; slot: 'primary'|'secondary'; provider: EmailProvider; configEnc: string; enabled: boolean };
export async function loadEmailTransports(tenantId: string): Promise<StoredEmailTransport[]> {
 return transaction(tenantId, async client => (await client.query("SELECT id,slot,provider,config_enc,enabled FROM aegis.email_transports WHERE tenant_id=$1 AND enabled ORDER BY CASE slot WHEN 'primary' THEN 0 ELSE 1 END",[tenantId])).rows.map(row => ({ id: row.id, slot: row.slot, provider: row.provider, configEnc: row.config_enc, enabled: row.enabled })));
}
function settingsFromTransport(tenantId: string, transport: StoredEmailTransport): EmailSettings {
 let config: Record<string,unknown> = {};
 try { config = JSON.parse(decryptValue(transport.configEnc,`email.transport.${transport.id}`)) as Record<string,unknown>; } catch { config = {}; }
 const value = (key: string) => String(config[key] ?? '');
 const provider = transport.provider;
 return {
  tenantId, primaryProvider: provider, secondaryProvider: null,
  smtpHost: value('host'), smtpPort: Number(config.port ?? 587), smtpSecure: Boolean(config.secure ?? true), smtpUser: value('user'),
  smtpPasswordEnc: value('password') ? encryptValue(value('password'),'email.smtp.password') : '', smtpFrom: value('from'),
  graphTenantId: value('tenantId'), graphClientId: value('clientId'), graphClientSecretEnc: value('clientSecret') ? encryptValue(value('clientSecret'),'email.graph.secret') : '', graphSender: value('sender'),
 };
}
async function deliverWithSettings(settings: EmailSettings, providers: EmailProvider[], input: { tenantId: string; to: string; subject: string; html: string; text: string; templateKey?: string; fromName?: string; attachments?: EmailAttachment[] }): Promise<SendResult> {
 let attempts = 0, lastCode = 'EMAIL_NOT_CONFIGURED';
 for (const provider of providers) {
  if (!emailConfigured(settings, provider)) { lastCode = `${provider.toUpperCase()}_NOT_CONFIGURED`; continue; }
  attempts += 1;
  const id = randomUUID();
  await transaction(input.tenantId, client => client.query("INSERT INTO aegis.email_log(id,tenant_id,template_key,recipient,subject,provider,status,attempts) VALUES($1,$2,$3,$4,$5,$6,'queued',1)", [id, input.tenantId, input.templateKey ?? '', input.to, input.subject, provider]));
  try {
   const from = provider === 'smtp' ? (input.fromName ? `"${input.fromName.replace(/["\r\n]/g, '')}" <${settings.smtpFrom}>` : settings.smtpFrom) : settings.graphSender;
   const messageId = provider === 'smtp' ? await smtpSend(settings, { provider, to: input.to, subject: input.subject, html: input.html, text: input.text, from, attachments: input.attachments }) : await graphSend(settings, { provider, to: input.to, subject: input.subject, html: input.html, text: input.text, from, attachments: input.attachments });
   await transaction(input.tenantId, client => client.query("UPDATE aegis.email_log SET status='sent',message_id=$1,sent_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3", [messageId.slice(0, 200), id, input.tenantId]));
   logInfo('email_delivered', { provider, template: input.templateKey ?? 'direct', attempts });
   return { sent: true, provider, attempts };
  } catch (error) {
   lastCode = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message.slice(0, 80) : 'DELIVERY_FAILED';
   await transaction(input.tenantId, client => client.query("UPDATE aegis.email_log SET status='failed',error_code=$1 WHERE id=$2 AND tenant_id=$3", [lastCode, id, input.tenantId]));
   logError('email_delivery_failed', { provider, template: input.templateKey ?? 'direct', code: lastCode });
  }
 }
 return { sent: false, attempts, errorCode: lastCode };
}
export async function sendEmail(input: { tenantId: string; to: string; subject: string; html: string; text: string; templateKey?: string; fromName?: string; attachments?: EmailAttachment[] }): Promise<SendResult> {
 if (!validEmail(input.to)) return { sent: false, attempts: 0, errorCode: 'INVALID_RECIPIENT' };
 const transports = await loadEmailTransports(input.tenantId);
 if (transports.length) {
  let attempts = 0, lastCode = 'EMAIL_NOT_CONFIGURED';
  for (const transport of transports) {
   const result = await deliverWithSettings(settingsFromTransport(input.tenantId,transport),[transport.provider],input);
   attempts += result.attempts; if (result.sent) return { ...result, attempts };
   lastCode = result.errorCode ?? lastCode;
  }
  return { sent: false, attempts, errorCode: lastCode };
 }
 const settings = await loadEmailSettings(input.tenantId);
 if (!settings) return { sent: false, attempts: 0, errorCode: 'EMAIL_NOT_CONFIGURED' };
 const providers = [settings.primaryProvider, settings.secondaryProvider].filter((v, i, a): v is EmailProvider => Boolean(v) && a.indexOf(v) === i);
 return deliverWithSettings(settings, providers, input);
}
export async function sendTransportTest(tenantId: string, slot: 'primary'|'secondary', to: string): Promise<SendResult> {
 if (!validEmail(to)) return { sent:false, attempts:0, errorCode:'INVALID_RECIPIENT' };
 const transport = (await loadEmailTransports(tenantId)).find(item => item.slot === slot);
 if (!transport) return { sent:false, attempts:0, errorCode:'TRANSPORT_NOT_ENABLED' };
 return deliverWithSettings(settingsFromTransport(tenantId,transport),[transport.provider],{ tenantId,to,subject:'KOKO DID THAT email transport test',html:'<p>This is a test message from your KOKO DID THAT portal. This transport is configured correctly.</p>',text:'This is a test message from your KOKO DID THAT portal. This transport is configured correctly.',templateKey:'transport_test' });
}
export async function sendTemplateEmail(input: { tenantId: string; to: string; templateKey: string; variables: Record<string, string | number | null | undefined>; fromName?: string; attachments?: EmailAttachment[] }): Promise<SendResult> {
 const template = await transaction(input.tenantId, async client => {
  let row = (await client.query('SELECT key,subject,html,text,active FROM aegis.email_templates WHERE tenant_id=$1 AND key=$2', [input.tenantId, input.templateKey])).rows[0];
  if (!row) {
   await ensureEmailTemplates(client, input.tenantId);
   row = (await client.query('SELECT key,subject,html,text,active FROM aegis.email_templates WHERE tenant_id=$1 AND key=$2', [input.tenantId, input.templateKey])).rows[0];
  }
  return row;
 });
 if (!template || !template.active) return { sent: false, attempts: 0, errorCode: 'TEMPLATE_NOT_FOUND' };
 return sendEmail({ tenantId: input.tenantId, to: input.to, subject: renderTemplate(template.subject, input.variables), html: renderTemplate(template.html, input.variables, true), text: renderTemplate(template.text, input.variables), templateKey: input.templateKey, fromName: input.fromName, attachments: input.attachments });
}
export async function emailDiagnostics(tenantId: string) {
 const settings = await loadEmailSettings(tenantId);
 return { primary: settings?.primaryProvider ?? null, secondary: settings?.secondaryProvider ?? null, smtpConfigured: emailConfigured(settings, 'smtp'), graphConfigured: emailConfigured(settings, 'graph'), anyConfigured: emailConfigured(settings, 'smtp') || emailConfigured(settings, 'graph') };
}
