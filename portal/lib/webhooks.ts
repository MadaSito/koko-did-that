import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import type { PoolClient } from 'pg';
import { decryptValue, encryptValue } from './crypto';
import { ApiError } from './http';

const MAX_ATTEMPTS = 5;
const ALLOWED_EVENTS = ['order.created','order.status_changed','payment.completed','quote.sent','quote.accepted','invoice.sent','invoice.paid','customer.created','booking.created','backup.completed','test'] as const;
export type WebhookEvent = typeof ALLOWED_EVENTS[number];
export { ALLOWED_EVENTS };

function privateIp(address: string): boolean {
 if (address.includes(':')) {
  const normalized = address.toLowerCase();
  return normalized === '::1' || normalized === '::' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb') || normalized.startsWith('::ffff:127.') || normalized.startsWith('::ffff:10.') || normalized.startsWith('::ffff:192.168.');
 }
 const parts = address.split('.').map(Number);
 if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
 return parts[0] === 0 || parts[0] === 10 || parts[0] === 127 || (parts[0] === 169 && parts[1] === 254) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) || parts[0] >= 224;
}

export async function assertPublicHttpsUrl(value: string): Promise<URL> {
 let url: URL;
 try { url = new URL(value); } catch { throw new ApiError(400, 'Webhook URL is invalid'); }
 if (url.protocol !== 'https:') throw new ApiError(400, 'Webhook URLs must use HTTPS');
 if (url.username || url.password) throw new ApiError(400, 'Webhook URLs cannot contain credentials');
 if (url.port && !['443','8443'].includes(url.port)) throw new ApiError(400, 'Webhook URLs must use port 443 or 8443');
 if (url.hostname === 'localhost' || url.hostname.endsWith('.localhost') || url.hostname.endsWith('.internal') || url.hostname.endsWith('.local')) throw new ApiError(400, 'Webhook URLs cannot target private hosts');
 const addresses = await lookup(url.hostname, { all: true, verbatim: true });
 if (!addresses.length || addresses.some(a => privateIp(a.address))) throw new ApiError(400, 'Webhook URLs cannot resolve to private or reserved addresses');
 return url;
}

export function signatureFor(secret: string, timestamp: string, body: string): string {
 return `t=${timestamp},v1=${createHmac('sha256',secret).update(`${timestamp}.${body}`).digest('hex')}`;
}
export function verifySignature(secret: string, header: string, body: string): boolean {
 const parts = Object.fromEntries(header.split(',').map(part => part.split('=') as [string,string]));
 if (!parts.t || !parts.v1 || Math.abs(Date.now()/1000 - Number(parts.t)) > 300) return false;
 const expected = createHmac('sha256',secret).update(`${parts.t}.${body}`).digest('hex');
 try { return timingSafeEqual(Buffer.from(expected),Buffer.from(parts.v1)); } catch { return false; }
}

function payloadFor(event: string, data: Record<string,unknown>): string {
 return JSON.stringify({ id: randomUUID(), event, apiVersion: '2026-12-01', createdAt: new Date().toISOString(), data });
}

async function deliverOnce(endpoint: { id: string; url: string; secretEnc: string; name: string }, deliveryId: string, event: string, payload: string): Promise<{ ok: boolean; status: number | null; excerpt: string; error: string }> {
 try {
  const url = await assertPublicHttpsUrl(endpoint.url);
  const timestamp = String(Math.floor(Date.now()/1000));
  const secret = decryptValue(endpoint.secretEnc,`webhook.${endpoint.id}`);
  const res = await fetch(url, {
   method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
   headers: { 'Content-Type': 'application/json', 'User-Agent': 'KOKO-Portal-Webhook/1.2', 'X-KDT-Event': event, 'X-KDT-Delivery': deliveryId, 'X-KDT-Timestamp': timestamp, 'X-KDT-Signature': signatureFor(secret,timestamp,payload) },
   body: payload,
  });
  const text = (await res.text()).replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,500);
  return { ok: res.status >= 200 && res.status < 300, status: res.status, excerpt: text, error: res.ok ? '' : `HTTP ${res.status}` };
 } catch (error) {
  return { ok: false, status: null, excerpt: '', error: error instanceof Error ? error.message.slice(0,300) : 'Delivery failed' };
 }
}

async function runDelivery(client: PoolClient, delivery: { id: string; tenant_id: string; endpoint_id: string; event: string; payload: unknown; attempts: number }, endpoint: { id: string; url: string; secret_enc: string; name: string }): Promise<boolean> {
 const body = JSON.stringify(delivery.payload);
 const result = await deliverOnce({ id: endpoint.id, url: endpoint.url, secretEnc: endpoint.secret_enc, name: endpoint.name }, delivery.id, delivery.event, body);
 const attempts = delivery.attempts + 1;
 const next = result.ok || attempts >= MAX_ATTEMPTS ? null : new Date(Date.now() + Math.min(3600, 2 ** attempts * 30) * 1000);
 await client.query('UPDATE aegis.webhook_deliveries SET status=$1,attempts=$2,response_status=$3,response_excerpt=$4,last_error=$5,next_retry_at=$6,delivered_at=CASE WHEN $1=\'success\' THEN clock_timestamp() ELSE NULL END WHERE id=$7 AND tenant_id=$8',[result.ok?'success':'failed',attempts,result.status,result.excerpt,result.error,next,delivery.id,delivery.tenant_id]);
 return result.ok;
}

export async function emitEvent(client: PoolClient, tenantId: string, event: WebhookEvent, data: Record<string,unknown>): Promise<number> {
 const endpoints = (await client.query("SELECT id,url,secret_enc,name FROM aegis.webhook_endpoints WHERE tenant_id=$1 AND active AND (events ? $2 OR events ? '*')",[tenantId,event])).rows;
 let sent = 0;
 for (const endpoint of endpoints) {
  const id = randomUUID();
  const payload = JSON.parse(payloadFor(event,data));
  await client.query('INSERT INTO aegis.webhook_deliveries(id,tenant_id,endpoint_id,event,payload,status,attempts) VALUES($1,$2,$3,$4,$5,\'pending\',0)',[id,tenantId,endpoint.id,event,payload]);
  if (await runDelivery(client,{ id,tenant_id:tenantId,endpoint_id:endpoint.id,event,payload,attempts:0 },endpoint)) sent++;
 }
 return sent;
}

export async function sendTestWebhook(client: PoolClient, tenantId: string, endpointId: string): Promise<{ ok: boolean; status: number | null; error: string }> {
 const endpoint = (await client.query('SELECT id,url,secret_enc,name FROM aegis.webhook_endpoints WHERE tenant_id=$1 AND id=$2',[tenantId,endpointId])).rows[0];
 if (!endpoint) throw new ApiError(404,'Webhook endpoint not found');
 const id = randomUUID(), payload = JSON.parse(payloadFor('test',{ message: 'KOKO portal test delivery', endpoint: endpoint.name }));
 await client.query('INSERT INTO aegis.webhook_deliveries(id,tenant_id,endpoint_id,event,payload,status,attempts) VALUES($1,$2,$3,\'test\',$4,\'pending\',0)',[id,tenantId,endpointId,payload]);
 const result = await deliverOnce({ id: endpoint.id,url:endpoint.url,secretEnc:endpoint.secret_enc,name:endpoint.name },id,'test',JSON.stringify(payload));
 await client.query('UPDATE aegis.webhook_deliveries SET status=$1,attempts=1,response_status=$2,response_excerpt=$3,last_error=$4,delivered_at=CASE WHEN $1=\'success\' THEN clock_timestamp() ELSE NULL END WHERE id=$5 AND tenant_id=$6',[result.ok?'success':'failed',result.status,result.excerpt,result.error,id,tenantId]);
 return result;
}

export async function redeliverWebhook(client: PoolClient, tenantId: string, deliveryId: string): Promise<{ ok: boolean; status: number | null; error: string; deliveryId: string }> {
 const row = (await client.query(`SELECT d.id,d.event,d.payload,d.status,e.id AS endpoint_id,e.url,e.secret_enc,e.name
  FROM aegis.webhook_deliveries d JOIN aegis.webhook_endpoints e ON e.id=d.endpoint_id AND e.tenant_id=d.tenant_id
  WHERE d.id=$1 AND d.tenant_id=$2`,[deliveryId,tenantId])).rows[0];
 if (!row) throw new ApiError(404,'Webhook delivery not found');
 if (row.status !== 'failed') throw new ApiError(400,'Only failed deliveries can be resent');
 const id = randomUUID();
 await client.query('INSERT INTO aegis.webhook_deliveries(id,tenant_id,endpoint_id,event,payload,status,attempts) VALUES($1,$2,$3,$4,$5,\'pending\',0)',[id,tenantId,row.endpoint_id,row.event,row.payload]);
 const result = await deliverOnce({ id: row.endpoint_id,url:row.url,secretEnc:row.secret_enc,name:row.name },id,row.event,JSON.stringify(row.payload));
 await client.query('UPDATE aegis.webhook_deliveries SET status=$1,attempts=1,response_status=$2,response_excerpt=$3,last_error=$4,delivered_at=CASE WHEN $1=\'success\' THEN clock_timestamp() ELSE NULL END WHERE id=$5 AND tenant_id=$6',[result.ok?'success':'failed',result.status,result.excerpt,result.error,id,tenantId]);
 return { ...result, deliveryId: id };
}

export async function processWebhookRetries(client: PoolClient): Promise<number> {
 const rows = (await client.query("SELECT d.id,d.tenant_id,d.endpoint_id,d.event,d.payload,d.attempts,e.url,e.secret_enc,e.name FROM aegis.webhook_deliveries d JOIN aegis.webhook_endpoints e ON e.id=d.endpoint_id AND e.tenant_id=d.tenant_id WHERE d.status='pending' AND d.attempts>0 AND d.attempts<5 AND d.next_retry_at<=clock_timestamp() ORDER BY d.next_retry_at LIMIT 50")).rows;
 for (const row of rows) await runDelivery(client,row,{ id: row.endpoint_id,url:row.url,secret_enc:row.secret_enc,name:row.name });
 return rows.length;
}

export function newWebhookSecret(): string { return `whsec_${randomUUID().replace(/-/g,'')}${randomUUID().replace(/-/g,'')}`; }
export function encryptWebhookSecret(secret: string, endpointId: string): string { return encryptValue(secret,`webhook.${endpointId}`); }
