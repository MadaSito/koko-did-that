import { createHash, createHmac, createSign, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { decryptValue, encryptValue } from './crypto';
import { ApiError } from './http';

export const STORAGE_PROVIDERS = ['aws_s3','wasabi','backblaze_b2','azure_blob','sharepoint','onedrive','google_drive'] as const;
export type StorageProvider = typeof STORAGE_PROVIDERS[number];
export type StorageConfig = {
 endpoint?: string; region?: string; bucket?: string; accessKeyId?: string; secretAccessKey?: string;
 accountName?: string; container?: string; accountKey?: string; sasToken?: string;
 tenantId?: string; clientId?: string; clientSecret?: string; driveId?: string; folder?: string;
 serviceAccountEmail?: string; privateKey?: string; rootFolderId?: string;
};
export type StorageConnectionRow = { id: string; name: string; provider: StorageProvider; config_enc: string; is_default: boolean; enabled: boolean };

const secretFields = new Set(['accessKeyId','secretAccessKey','accountKey','sasToken','clientSecret','privateKey']);
export function publicStorageConfig(config: StorageConfig): Record<string,string> {
 const safe: Record<string,string> = {};
 for (const [key,value] of Object.entries(config)) if (!secretFields.has(key) && typeof value === 'string' && value) safe[key] = value;
 return safe;
}
export function mergeStorageConfig(previous: StorageConfig, incoming: StorageConfig): StorageConfig {
 const merged: StorageConfig = { ...previous, ...incoming };
 for (const field of secretFields) if (!incoming[field as keyof StorageConfig]) (merged as Record<string,unknown>)[field] = previous[field as keyof StorageConfig];
 return merged;
}
export function encodeStorageConfig(config: StorageConfig, connectionId: string): string {
 return encryptValue(JSON.stringify(config), `storage.${connectionId}`);
}
export function decodeStorageConfig(configEnc: string, connectionId: string): StorageConfig {
 if (!configEnc) return {};
 try { return JSON.parse(decryptValue(configEnc, `storage.${connectionId}`)) as StorageConfig; } catch { return {}; }
}
export function storageValidation(provider: StorageProvider, c: StorageConfig): string[] {
 const missing: string[] = [];
 const need = (field: keyof StorageConfig) => { if (!String(c[field] ?? '').trim()) missing.push(field); };
 if (provider === 'aws_s3' || provider === 'wasabi' || provider === 'backblaze_b2') {
  need('endpoint'); need('region'); need('bucket'); need('accessKeyId'); need('secretAccessKey');
  if (c.endpoint && !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(c.endpoint)) missing.push('endpoint (must be an HTTPS origin)');
 } else if (provider === 'azure_blob') {
  need('accountName'); need('container'); if (!c.sasToken) need('accountKey');
 } else if (provider === 'sharepoint' || provider === 'onedrive') {
  need('tenantId'); need('clientId'); need('clientSecret'); need('driveId');
 } else if (provider === 'google_drive') {
  need('serviceAccountEmail'); need('privateKey'); need('rootFolderId');
  if (c.privateKey && !c.privateKey.includes('BEGIN PRIVATE KEY')) missing.push('privateKey (PKCS#8 PEM required)');
 }
 return missing;
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');
const sha256 = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const hmac = (key: Buffer | string, value: string, encoding: 'hex'|'base64' = 'hex') => createHmac('sha256', key).update(value).digest(encoding);
const encodeKey = (key: string) => key.split('/').map(part => encodeURIComponent(part)).join('/');

async function s3Request(config: StorageConfig, method: 'HEAD'|'PUT'|'DELETE'|'GET', key: string, body?: Buffer, contentType?: string): Promise<Response> {
 if (!config.endpoint || !config.bucket || !config.region || !config.accessKeyId || !config.secretAccessKey) throw new ApiError(400, 'S3 storage is incomplete');
 const base = new URL(config.endpoint.replace(/\/+$/,''));
 const canonicalUri = `/${config.bucket}${key ? `/${encodeKey(key)}` : ''}`;
 const url = new URL(canonicalUri, base.origin);
 const host = url.host;
 const now = new Date();
 const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g,'');
 const dateStamp = amzDate.slice(0,8);
 const payloadHash = sha256(body ?? '');
 const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
 const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
 const canonicalRequest = `${method}\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
 const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
 const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256(canonicalRequest)}`;
 const kDate = createHmac('sha256', `AWS4${config.secretAccessKey}`).update(dateStamp).digest();
 const kRegion = createHmac('sha256', kDate).update(config.region).digest();
 const kService = createHmac('sha256', kRegion).update('s3').digest();
 const kSigning = createHmac('sha256', kService).update('aws4_request').digest();
 const signature = hmac(kSigning, stringToSign);
 const headers: Record<string,string> = {
  Host: host, 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash,
  Authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
 };
 if (contentType) headers['Content-Type'] = contentType;
 return fetch(url, { method, headers, body: body as BodyInit | undefined, signal: AbortSignal.timeout(20000) });
}

function azureHeaders(config: StorageConfig, method: string, container: string, key: string, bodyLength: number, contentType = ''): Record<string,string> {
 const date = new Date().toUTCString();
 const headers: Record<string,string> = { 'x-ms-date': date, 'x-ms-version': '2023-11-03' };
 if (method === 'PUT') { headers['x-ms-blob-type'] = 'BlockBlob'; headers['Content-Length'] = String(bodyLength); headers['Content-Type'] = contentType || 'application/octet-stream'; }
 if (config.sasToken) return headers;
 if (!config.accountKey) throw new ApiError(400, 'Azure account key or SAS token is required');
 const canonicalHeaders = Object.entries(headers).filter(([k]) => k.startsWith('x-ms-')).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${k.toLowerCase()}:${v.trim()}\n`).join('');
 const canonicalResource = `/${config.accountName}/${container}/${key}`;
 const contentLength = method === 'PUT' ? String(bodyLength) : '';
 const stringToSign = `${method}\n\n\n${contentLength}\n\n${contentType}\n\n\n\n\n\n\n${canonicalHeaders}${canonicalResource}`;
 headers.Authorization = `SharedKey ${config.accountName}:${hmac(Buffer.from(config.accountKey,'base64'), stringToSign, 'base64')}`;
 return headers;
}

async function azureRequest(config: StorageConfig, method: 'PUT'|'HEAD'|'DELETE', key: string, body?: Buffer, contentType?: string): Promise<Response> {
 if (!config.accountName || !config.container) throw new ApiError(400, 'Azure Blob storage is incomplete');
 const url = new URL(`https://${config.accountName}.blob.core.windows.net/${encodeURIComponent(config.container)}${key ? `/${encodeKey(key)}` : ''}`);
 if (config.sasToken) url.search = config.sasToken.replace(/^\?/,'');
 const headers = azureHeaders(config, method, config.container, key, body?.length ?? 0, contentType);
 return fetch(url, { method, headers, body: body as BodyInit | undefined, signal: AbortSignal.timeout(20000) });
}

const tokenCache = new Map<string,{ token: string; expires: number }>();
async function graphToken(config: StorageConfig): Promise<string> {
 if (!config.tenantId || !config.clientId || !config.clientSecret) throw new ApiError(400, 'Microsoft Graph storage is incomplete');
 const cacheKey = `${config.tenantId}:${config.clientId}:${config.clientSecret.slice(-8)}`;
 const cached = tokenCache.get(cacheKey);
 if (cached && cached.expires > Date.now() + 60_000) return cached.token;
 const body = new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' });
 const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`, { method: 'POST', body, signal: AbortSignal.timeout(15000) });
 if (!res.ok) throw new ApiError(502, 'Microsoft identity platform rejected the storage credentials');
 const json = await res.json() as { access_token?: string; expires_in?: number };
 if (!json.access_token) throw new ApiError(502, 'Microsoft Graph did not return an access token');
 tokenCache.set(cacheKey, { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 });
 return json.access_token;
}
async function graphRequest(config: StorageConfig, method: 'GET'|'PUT'|'DELETE', path: string, body?: Buffer, contentType?: string): Promise<Response> {
 const token = await graphToken(config);
 return fetch(`https://graph.microsoft.com/v1.0${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(contentType ? { 'Content-Type': contentType } : {}) }, body: body as BodyInit | undefined, signal: AbortSignal.timeout(30000) });
}
function graphPath(config: StorageConfig, key: string): string {
 if (!config.driveId) throw new ApiError(400, 'A Microsoft Graph drive ID is required');
 const folder = (config.folder ?? 'KOKO-DID-THAT').replace(/^\/+|\/+$/g,'');
 return `/drives/${encodeURIComponent(config.driveId)}/root:/${encodeKey(folder ? `${folder}/${key}` : key)}:/content`;
}

async function googleToken(config: StorageConfig): Promise<string> {
 if (!config.serviceAccountEmail || !config.privateKey) throw new ApiError(400, 'Google Drive storage is incomplete');
 const cacheKey = `google:${config.serviceAccountEmail}`;
 const cached = tokenCache.get(cacheKey);
 if (cached && cached.expires > Date.now() + 60_000) return cached.token;
 const now = Math.floor(Date.now()/1000);
 const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
 const claim = b64url(JSON.stringify({ iss: config.serviceAccountEmail, scope: 'https://www.googleapis.com/auth/drive.file', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
 const signer = createSign('RSA-SHA256'); signer.update(`${header}.${claim}`); signer.end();
 const assertion = `${header}.${claim}.${signer.sign(config.privateKey.replace(/\\n/g,'\n'),'base64url')}`;
 const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(15000) });
 if (!res.ok) throw new ApiError(502, 'Google rejected the service account credentials');
 const json = await res.json() as { access_token?: string; expires_in?: number };
 if (!json.access_token) throw new ApiError(502, 'Google did not return an access token');
 tokenCache.set(cacheKey, { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 });
 return json.access_token;
}
async function googleUpload(config: StorageConfig, key: string, body: Buffer, contentType: string): Promise<{ id?: string; webViewLink?: string }> {
 const token = await googleToken(config);
 const boundary = `kdt_${randomUUID()}`;
 const metadata = JSON.stringify({ name: key.split('/').pop(), parents: config.rootFolderId ? [config.rootFolderId] : undefined });
 const multipart = Buffer.concat([
  Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`),
  body,
  Buffer.from(`\r\n--${boundary}--`),
 ]);
 const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart, signal: AbortSignal.timeout(30000) });
 if (!res.ok) throw new ApiError(502, 'Google Drive rejected the upload');
 return await res.json() as { id?: string; webViewLink?: string };
}

export type StoredObject = { key: string; provider: StorageProvider; url: string; size: number };
export async function uploadToStorage(config: StorageConfig, provider: StorageProvider, key: string, data: Buffer, contentType: string): Promise<StoredObject> {
 let url = '';
 if (provider === 'aws_s3' || provider === 'wasabi' || provider === 'backblaze_b2') {
  const res = await s3Request(config,'PUT',key,data,contentType);
  if (!res.ok) throw new ApiError(502, `S3 upload failed (${res.status})`);
  url = `${config.endpoint?.replace(/\/+$/,'')}/${config.bucket}/${encodeKey(key)}`;
 } else if (provider === 'azure_blob') {
  const res = await azureRequest(config,'PUT',key,data,contentType);
  if (!res.ok) throw new ApiError(502, `Azure Blob upload failed (${res.status})`);
  url = `https://${config.accountName}.blob.core.windows.net/${config.container}/${encodeKey(key)}`;
 } else if (provider === 'sharepoint' || provider === 'onedrive') {
  const res = await graphRequest(config,'PUT',graphPath(config,key),data,contentType);
  if (!res.ok) throw new ApiError(502, `Microsoft Graph upload failed (${res.status})`);
  const json = await res.json() as { webUrl?: string };
  url = json.webUrl ?? '';
 } else if (provider === 'google_drive') {
  const json = await googleUpload(config,key,data,contentType);
  url = json.webViewLink ?? '';
 } else throw new ApiError(400, 'Unsupported storage provider');
 return { key, provider, url, size: data.length };
}

export async function testStorage(config: StorageConfig, provider: StorageProvider): Promise<string> {
 const missing = storageValidation(provider, config);
 if (missing.length) throw new ApiError(400, `Storage configuration is missing: ${missing.join(', ')}`);
 if (provider === 'aws_s3' || provider === 'wasabi' || provider === 'backblaze_b2') {
  const res = await s3Request(config,'HEAD','');
  if (!res.ok) throw new ApiError(400, `S3 connection was rejected (${res.status})`);
  return `Connected to ${config.bucket}.`;
 }
 if (provider === 'azure_blob') {
  const res = await azureRequest(config,'HEAD','');
  if (!res.ok) throw new ApiError(400, `Azure Blob connection was rejected (${res.status})`);
  return `Connected to ${config.container}.`;
 }
 if (provider === 'sharepoint' || provider === 'onedrive') {
  const res = await graphRequest(config,'GET',`/drives/${encodeURIComponent(config.driveId ?? '')}?$select=id,name`);
  if (!res.ok) throw new ApiError(400, `Microsoft Graph connection was rejected (${res.status})`);
  const json = await res.json() as { name?: string };
  return `Connected to drive ${json.name ?? config.driveId}.`;
 }
 const token = await googleToken(config);
 const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
 if (!res.ok) throw new ApiError(400, 'Google Drive connection was rejected');
 return 'Connected to Google Drive.';
}

export async function connectionConfig(client: PoolClient, tenantId: string, id: string): Promise<{ row: StorageConnectionRow; config: StorageConfig }> {
 const row = (await client.query('SELECT id,name,provider,config_enc,is_default,enabled FROM aegis.storage_connections WHERE tenant_id=$1 AND id=$2',[tenantId,id])).rows[0] as StorageConnectionRow | undefined;
 if (!row) throw new ApiError(404,'Storage connection not found');
 return { row, config: decodeStorageConfig(row.config_enc,row.id) };
}

export async function defaultStorage(client: PoolClient, tenantId: string): Promise<{ row: StorageConnectionRow; config: StorageConfig } | null> {
 const row = (await client.query("SELECT id,name,provider,config_enc,is_default,enabled FROM aegis.storage_connections WHERE tenant_id=$1 AND enabled AND (is_default OR NOT EXISTS (SELECT 1 FROM aegis.storage_connections WHERE tenant_id=$1 AND enabled AND is_default)) ORDER BY is_default DESC,created_at LIMIT 1",[tenantId])).rows[0] as StorageConnectionRow | undefined;
 return row ? { row, config: decodeStorageConfig(row.config_enc,row.id) } : null;
}

export async function uploadToDefaultStorage(client: PoolClient, tenantId: string, key: string, data: Buffer, contentType: string): Promise<StoredObject | null> {
 const target = await defaultStorage(client,tenantId);
 if (!target) return null;
 return uploadToStorage(target.config,target.row.provider,key,data,contentType);
}

export async function deleteFromStorage(config: StorageConfig, provider: StorageProvider, key: string): Promise<void> {
 if (provider === 'aws_s3' || provider === 'wasabi' || provider === 'backblaze_b2') {
  const res = await s3Request(config,'DELETE',key); if (!res.ok && res.status !== 404) throw new ApiError(502,`S3 delete failed (${res.status})`); return;
 }
 if (provider === 'azure_blob') {
  const res = await azureRequest(config,'DELETE',key); if (!res.ok && res.status !== 404) throw new ApiError(502,`Azure Blob delete failed (${res.status})`); return;
 }
 if (provider === 'sharepoint' || provider === 'onedrive') {
  const path = graphPath(config,key).replace(/:\/content$/,'');
  const res = await graphRequest(config,'DELETE',path); if (!res.ok && res.status !== 404) throw new ApiError(502,`Microsoft Graph delete failed (${res.status})`); return;
 }
 if (provider === 'google_drive') {
  const token = await googleToken(config);
  const name = key.split('/').pop() ?? key;
  const search = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${name.replace(/'/g,"\\'")}' and trashed=false`)}&fields=files(id)`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});
  if (!search.ok) return;
  const found = await search.json() as { files?: Array<{ id?: string }> };
  for (const file of found.files ?? []) if (file.id) await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});
 }
}
