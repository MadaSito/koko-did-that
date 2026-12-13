import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { appendAudit } from './audit';
import { ApiError, bodyWithLimit, requireRole, response, type Auth, type RequestContext } from './http';
import { encryptSeed, encryptValue, newFactor, passwordHash, randomToken, tokenHash } from './crypto';
import { config } from './config';
import { exportBackup } from './backup';
import { nextBackupRun, prunePlan } from './backup-schedule';
import { sendEmail } from './email';
import { ALLOWED_EVENTS, assertPublicHttpsUrl, emitEvent, encryptWebhookSecret, newWebhookSecret, redeliverWebhook, sendTestWebhook } from './webhooks';
import { STORAGE_PROVIDERS, decodeStorageConfig, encodeStorageConfig, mergeStorageConfig, publicStorageConfig, storageValidation, testStorage, uploadToDefaultStorage, uploadToStorage, type StorageConfig, type StorageProvider } from './storage';
import { logError } from './logger';
import { personName } from './names';

const admin = (auth: Auth) => requireRole(auth,['admin']);
const text = (max: number) => z.string().trim().max(max).default('');
const uuid = () => z.uuid();
const dateValue = z.string().datetime({ offset: true }).nullable().optional();
const base64Image = z.string().min(16).max(7_000_000);
const storageConfigSchema = z.object({
 endpoint: text(300), region: text(100), bucket: text(200), accessKeyId: text(500), secretAccessKey: text(500),
 accountName: text(100), container: text(200), accountKey: text(1000), sasToken: text(2000),
 tenantId: text(100), clientId: text(200), clientSecret: text(1000), driveId: text(500), folder: text(300),
 serviceAccountEmail: text(254), privateKey: text(8000), rootFolderId: text(300),
}).strict();
const identityConfigSchema = z.object({
 issuer: text(500), clientId: text(300), clientSecret: text(1000), tenantId: text(200), redirectUri: text(500),
 authorizationEndpoint: text(500), tokenEndpoint: text(500), jwksUri: text(500), scopes: text(500),
 samlEntryPoint: text(500), samlIssuer: text(500), samlCertificate: text(12000), samlMetadataUrl: text(500),
}).strict();
const smtpConfigSchema = z.object({ host: text(255), port: z.number().int().min(1).max(65535).default(587), secure: z.boolean().default(true), user: text(255), password: text(500), from: text(254) }).strict();
const graphConfigSchema = z.object({ tenantId: text(100), clientId: text(200), clientSecret: text(1000), sender: text(254) }).strict();

function audit(client: PoolClient, auth: Auth, context: RequestContext, action: string, resource: string, metadata?: Record<string,string|number|boolean|null>) {
 return appendAudit(client,{ tenantId: auth.user.tenantId, actorId: auth.user.id, sessionId: auth.sessionId, ip: context.ip, correlationId: context.correlationId },{ action,resource,outcome:'success',metadata });
}
function slugify(value: string): string {
 return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80) || `item-${randomUUID().slice(0,8)}`;
}
function newPassword(): string { return `${randomBytes(18).toString('base64url')}aA1!`; }
function safeConfig(enc: string, key: string, secretFields: string[]): { config: Record<string,string>; hasSecret: boolean } {
 let config: Record<string,string> = {};
 try { config = JSON.parse(enc ? requireDecrypt(enc,key) : '{}') as Record<string,string>; } catch { config = {}; }
 const hasSecret = secretFields.some(field => Boolean(config[field]));
 for (const field of secretFields) delete config[field];
 return { config, hasSecret };
}
function requireDecrypt(enc: string, key: string): string {
 // Kept local so a corrupt provider secret fails closed without leaking ciphertext.
 const { decryptValue } = require('./crypto') as typeof import('./crypto');
 return decryptValue(enc,key);
}

export async function adminExtraData(client: PoolClient, auth: Auth) {
 const t = auth.user.tenantId;
 const categories = (await client.query(`SELECT c.id,c.name,c.slug,c.description,c.image_key AS "imageKey",c.image_url AS "imageUrl",c.sort_order AS "sortOrder",c.active,count(i.id)::int AS "itemCount" FROM aegis.catalog_categories c LEFT JOIN aegis.catalog_items i ON i.category_id=c.id AND i.tenant_id=c.tenant_id WHERE c.tenant_id=$1 GROUP BY c.id ORDER BY c.sort_order,c.name`,[t])).rows;
 const storageRows = (await client.query('SELECT id,name,provider,config_enc,enabled,is_default,status,last_tested_at,last_error FROM aegis.storage_connections WHERE tenant_id=$1 ORDER BY is_default DESC,created_at',[t])).rows;
 const storage = storageRows.map(row => {
  const safe = safeConfig(row.config_enc,`storage.${row.id}`,['accessKeyId','secretAccessKey','accountKey','sasToken','clientSecret','privateKey']);
  return { id: row.id, name: row.name, provider: row.provider, enabled: row.enabled, isDefault: row.is_default, status: row.status, lastTestedAt: row.last_tested_at, lastError: row.last_error, hasSecret: safe.hasSecret, config: safe.config };
 });
 const backup = (await client.query('SELECT storage_connection_id AS "storageConnectionId",schedule,hour_utc AS "hourUtc",day_of_week AS "dayOfWeek",day_of_month AS "dayOfMonth",retention_days AS "retentionDays",retention_count AS "retentionCount",enabled,passphrase_enc AS "passphraseEnc",last_run_at AS "lastRunAt",next_run_at AS "nextRunAt" FROM aegis.backup_settings WHERE tenant_id=$1',[t])).rows[0];
 const backupSettings = backup ? { storageConnectionId: backup.storageConnectionId, schedule: backup.schedule, hourUtc: backup.hourUtc, dayOfWeek: backup.dayOfWeek, dayOfMonth: backup.dayOfMonth, retentionDays: backup.retentionDays, retentionCount: backup.retentionCount, enabled: backup.enabled, hasPassphrase: Boolean(backup.passphraseEnc), lastRunAt: backup.lastRunAt, nextRunAt: backup.nextRunAt } : null;
 const backupRuns = (await client.query('SELECT r.id,r.backup_id AS "backupId",COALESCE(s.name,\'Local only\') AS "storageName",r.trigger,r.status,r.remote_key AS "remoteKey",r.size_bytes AS "sizeBytes",r.error,r.started_at AS "startedAt",r.completed_at AS "completedAt",r.created_at AS "createdAt" FROM aegis.backup_runs r LEFT JOIN aegis.storage_connections s ON s.id=r.storage_connection_id AND s.tenant_id=r.tenant_id WHERE r.tenant_id=$1 ORDER BY r.created_at DESC LIMIT 100',[t])).rows;
 const users = (await client.query('SELECT id,name,first_name AS "firstName",last_name AS "lastName",preferred_name AS "preferredName",COALESCE(NULLIF(preferred_name,\'\'),NULLIF(first_name,\'\'),display_name,name) AS "displayName",email,role,disabled,auth_source AS "authSource",(totp_secret<>\'\') AS "mfaEnabled",must_change_password AS "mustChangePassword",last_login_at AS "lastLoginAt",password_set_at AS "passwordSetAt",created_at AS "createdAt",external_subject AS "externalSubject" FROM aegis.users WHERE tenant_id=$1 ORDER BY created_at',[t])).rows;
 const providerRows = (await client.query('SELECT id,type,display_name,enabled,status,config_enc,domains,default_role,last_tested_at,last_error FROM aegis.identity_providers WHERE tenant_id=$1 ORDER BY type',[t])).rows;
 const identityProviders = providerRows.map(row => {
  const safe = safeConfig(row.config_enc,`identity.${row.id}`,['clientSecret']);
  return { id: row.id,type: row.type,displayName: row.display_name,enabled: row.enabled,status: row.status,domains: Array.isArray(row.domains) ? row.domains : [],defaultRole: row.default_role,hasSecret: safe.hasSecret,lastTestedAt: row.last_tested_at,lastError: row.last_error,config: safe.config };
 });
 const transportRows = (await client.query('SELECT id,slot,provider,config_enc,enabled,status,last_tested_at,last_error FROM aegis.email_transports WHERE tenant_id=$1 ORDER BY slot',[t])).rows;
 const emailTransports = transportRows.map(row => {
  const safe = safeConfig(row.config_enc,`email.transport.${row.id}`,['password','clientSecret']);
  return { id: row.id,slot: row.slot,provider: row.provider,enabled: row.enabled,status: row.status,lastTestedAt: row.last_tested_at,lastError: row.last_error,hasSecret: safe.hasSecret,config: safe.config };
 });
 const webhooks = (await client.query('SELECT id,name,url,description,events,active,created_at AS "createdAt",(secret_enc<>\'\') AS "hasSecret" FROM aegis.webhook_endpoints WHERE tenant_id=$1 ORDER BY created_at DESC',[t])).rows;
 const webhookDeliveries = (await client.query('SELECT d.id,d.endpoint_id AS "endpointId",e.name AS "endpointName",d.event,d.status,d.attempts,d.response_status AS "responseStatus",d.response_excerpt AS "responseExcerpt",d.created_at AS "createdAt",d.delivered_at AS "deliveredAt" FROM aegis.webhook_deliveries d JOIN aegis.webhook_endpoints e ON e.id=d.endpoint_id AND e.tenant_id=d.tenant_id WHERE d.tenant_id=$1 ORDER BY d.created_at DESC LIMIT 100',[t])).rows;
 const apiClients = (await client.query('SELECT id,name,key_prefix AS "keyPrefix",scopes,active,expires_at AS "expiresAt",last_used_at AS "lastUsedAt",created_at AS "createdAt" FROM aegis.api_clients WHERE tenant_id=$1 ORDER BY created_at DESC',[t])).rows;
 return { categories,storage,backupSettings,backupRuns,users,identityProviders,emailTransports,webhooks,webhookDeliveries,apiClients };
}

export async function adminExtraAction(client: PoolClient, auth: Auth, context: RequestContext, action: string, d: Record<string,unknown>): Promise<Response | null> {
 const t = auth.user.tenantId;
 switch (action) {
  case 'category.save': {
   admin(auth);
   const input = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2).max(100), slug: text(80), description: text(1000), imageUrl: text(500), imageKey: text(300), sortOrder: z.number().int().min(0).max(999).default(0), active: z.boolean().default(true) }).strict().parse(d);
   const slug = slugify(input.slug || input.name);
   if (input.id) {
    const result = await client.query('UPDATE aegis.catalog_categories SET name=$1,slug=$2,description=$3,image_url=$4,image_key=$5,sort_order=$6,active=$7,updated_at=clock_timestamp() WHERE id=$8 AND tenant_id=$9',[input.name,slug,input.description,input.imageUrl,input.imageKey,input.sortOrder,input.active,input.id,t]);
    if (!result.rowCount) throw new ApiError(404,'Category not found');
    await audit(client,auth,context,'catalog.category_updated',`category:${input.id}`); return response({ id: input.id, slug });
   }
   const id = randomUUID();
   await client.query('INSERT INTO aegis.catalog_categories(id,tenant_id,name,slug,description,image_url,image_key,sort_order,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,t,input.name,slug,input.description,input.imageUrl,input.imageKey,input.sortOrder,input.active]);
   await audit(client,auth,context,'catalog.category_created',`category:${id}`); return response({ id, slug },201);
  }
  case 'category.delete': {
   admin(auth); const id = uuid().parse(d.id);
   const used = await client.query('SELECT count(*)::int AS n FROM aegis.catalog_items WHERE tenant_id=$1 AND category_id=$2',[t,id]);
   if (used.rows[0].n > 0) throw new ApiError(409,'Move or remove the products in this category before deleting it');
   const result = await client.query('DELETE FROM aegis.catalog_categories WHERE id=$1 AND tenant_id=$2',[id,t]);
   if (!result.rowCount) throw new ApiError(404,'Category not found');
   await audit(client,auth,context,'catalog.category_deleted',`category:${id}`); return response({ ok: true });
  }
  case 'media.upload': {
   admin(auth);
   const input = z.object({ filename: z.string().trim().min(1).max(180), contentType: z.enum(['image/jpeg','image/png','image/webp','image/gif']), data: base64Image }).strict().parse(d);
   const encoded = input.data.includes(',') ? input.data.slice(input.data.indexOf(',')+1) : input.data;
   if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new ApiError(400,'Image payload is invalid');
   const buffer = Buffer.from(encoded,'base64');
   if (buffer.length < 32 || buffer.length > 3_500_000) throw new ApiError(400,'Images must be between 32 bytes and 3.5 MB');
   const magic = input.contentType === 'image/png' ? buffer.subarray(0,4).equals(Buffer.from([0x89,0x50,0x4e,0x47])) : input.contentType === 'image/jpeg' ? buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff : input.contentType === 'image/gif' ? buffer.subarray(0,3).toString() === 'GIF' : buffer.subarray(0,4).toString() === 'RIFF' && buffer.subarray(8,12).toString() === 'WEBP';
   if (!magic) throw new ApiError(400,'The uploaded file is not a valid image of the declared type');
   const { createHash } = await import('node:crypto');
   const id = randomUUID(), sha256 = createHash('sha256').update(buffer).digest('hex');
   await client.query('INSERT INTO aegis.media_assets(id,tenant_id,filename,content_type,size_bytes,sha256,data,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,t,input.filename.replace(/[^\w.\- ]/g,'_'),input.contentType,buffer.length,sha256,buffer,auth.user.id]);
   await audit(client,auth,context,'catalog.image_uploaded',`media:${id}`,{ bytes: buffer.length });
   let mirror: { provider: string; key: string } | null = null;
   try { const stored = await uploadToDefaultStorage(client,t,`media/${id}/${input.filename.replace(/[^\w.\- ]/g,'_')}`,buffer,input.contentType); if (stored) mirror = { provider: stored.provider, key: stored.key }; }
   catch (error) { logError('catalog_image_cloud_mirror_failed',{ tenantId:t,mediaId:id,error:error instanceof Error?error.message:'unknown' }); }
   return response({ id, url: `/api/v1/media/${id}`, key: `media/${id}`, size: buffer.length, sha256, mirror },201);
  }
  case 'storage.save': {
   admin(auth);
   const input = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2).max(100), provider: z.enum(STORAGE_PROVIDERS), enabled: z.boolean().default(true), isDefault: z.boolean().default(false), config: storageConfigSchema }).strict().parse(d);
   const id = input.id ?? randomUUID();
   let previous: StorageConfig = {};
   if (input.id) {
    const row = (await client.query('SELECT config_enc,provider FROM aegis.storage_connections WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0];
    if (!row) throw new ApiError(404,'Storage connection not found');
    previous = decodeStorageConfig(row.config_enc,id);
   }
   const merged = mergeStorageConfig(previous,input.config as StorageConfig);
   const missing = storageValidation(input.provider,merged);
   if (missing.length) throw new ApiError(400,`Storage configuration is incomplete: ${missing.join(', ')}`);
   if (input.isDefault) await client.query('UPDATE aegis.storage_connections SET is_default=false WHERE tenant_id=$1',[t]);
   if (input.id) {
    await client.query('UPDATE aegis.storage_connections SET name=$1,provider=$2,config_enc=$3,enabled=$4,is_default=$5,status=\'untested\',updated_at=clock_timestamp() WHERE id=$6 AND tenant_id=$7',[input.name,input.provider,encodeStorageConfig(merged,id),input.enabled,input.isDefault,id,t]);
   } else {
    const count = Number((await client.query('SELECT count(*) AS n FROM aegis.storage_connections WHERE tenant_id=$1',[t])).rows[0].n);
    await client.query('INSERT INTO aegis.storage_connections(id,tenant_id,name,provider,config_enc,enabled,is_default,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,t,input.name,input.provider,encodeStorageConfig(merged,id),input.enabled,input.isDefault || count===0,auth.user.id]);
   }
   await audit(client,auth,context,'storage.connection_saved',`storage:${id}`,{ provider: input.provider, isDefault: input.isDefault });
   return response({ id },input.id ? 200 : 201);
  }
  case 'storage.test': {
   admin(auth); const id = uuid().parse(d.id);
   const row = (await client.query('SELECT id,name,provider,config_enc FROM aegis.storage_connections WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0];
   if (!row) throw new ApiError(404,'Storage connection not found');
   try {
    const message = await testStorage(decodeStorageConfig(row.config_enc,id),row.provider as StorageProvider);
    await client.query("UPDATE aegis.storage_connections SET status='ok',last_tested_at=clock_timestamp(),last_error='' WHERE id=$1 AND tenant_id=$2",[id,t]);
    await audit(client,auth,context,'storage.connection_tested',`storage:${id}`,{ ok: true }); return response({ ok: true, message });
   } catch (error) {
    const message = error instanceof Error ? error.message : 'Storage test failed';
    await client.query("UPDATE aegis.storage_connections SET status='error',last_tested_at=clock_timestamp(),last_error=$1 WHERE id=$2 AND tenant_id=$3",[message.slice(0,500),id,t]);
    await audit(client,auth,context,'storage.connection_tested',`storage:${id}`,{ ok: false }); throw new ApiError(400,message);
   }
  }
  case 'storage.default': {
   admin(auth); const id = uuid().parse(d.id);
   await client.query('UPDATE aegis.storage_connections SET is_default=false WHERE tenant_id=$1',[t]);
   const result = await client.query('UPDATE aegis.storage_connections SET is_default=true,enabled=true,updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2',[id,t]);
   if (!result.rowCount) throw new ApiError(404,'Storage connection not found');
   await audit(client,auth,context,'storage.default_changed',`storage:${id}`); return response({ ok: true });
  }
  case 'storage.delete': {
   admin(auth); const id = uuid().parse(d.id);
   const result = await client.query('DELETE FROM aegis.storage_connections WHERE id=$1 AND tenant_id=$2',[id,t]);
   if (!result.rowCount) throw new ApiError(404,'Storage connection not found');
   await audit(client,auth,context,'storage.connection_deleted',`storage:${id}`); return response({ ok: true });
  }
  case 'backup.settings.save': {
   admin(auth);
   const input = z.object({ storageConnectionId: z.uuid().nullable().optional(), schedule: z.enum(['manual','daily','weekly','monthly']), hourUtc: z.number().int().min(0).max(23), dayOfWeek: z.number().int().min(0).max(6), dayOfMonth: z.number().int().min(1).max(28), retentionDays: z.number().int().min(1).max(3650), retentionCount: z.number().int().min(1).max(365), enabled: z.boolean(), passphrase: z.string().min(12).max(200).optional() }).strict().parse(d);
   if (input.storageConnectionId) { const found = await client.query('SELECT id FROM aegis.storage_connections WHERE id=$1 AND tenant_id=$2 AND enabled',[input.storageConnectionId,t]); if (!found.rowCount) throw new ApiError(400,'Select an enabled storage destination'); }
   const existing = (await client.query('SELECT passphrase_enc FROM aegis.backup_settings WHERE tenant_id=$1',[t])).rows[0];
   const passphraseEnc = input.passphrase ? encryptValue(input.passphrase,'backup.passphrase') : existing?.passphrase_enc ?? '';
   if (input.enabled && !passphraseEnc) throw new ApiError(400,'Set a backup passphrase before enabling scheduled backups');
   const next = input.enabled ? nextBackupRun(input) : null;
   await client.query('INSERT INTO aegis.backup_settings(tenant_id,storage_connection_id,schedule,hour_utc,day_of_week,day_of_month,retention_days,retention_count,enabled,passphrase_enc,next_run_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(tenant_id) DO UPDATE SET storage_connection_id=$2,schedule=$3,hour_utc=$4,day_of_week=$5,day_of_month=$6,retention_days=$7,retention_count=$8,enabled=$9,passphrase_enc=$10,next_run_at=$11,updated_at=clock_timestamp()',[t,input.storageConnectionId ?? null,input.schedule,input.hourUtc,input.dayOfWeek,input.dayOfMonth,input.retentionDays,input.retentionCount,input.enabled,passphraseEnc,next]);
   await audit(client,auth,context,'backup.settings_updated','backup_settings',{ schedule: input.schedule, enabled: input.enabled, retentionDays: input.retentionDays }); return response({ ok: true, nextRunAt: next?.toISOString() ?? null });
  }
  case 'backup.run': {
   admin(auth);
   const settings = (await client.query('SELECT storage_connection_id,passphrase_enc,retention_days,retention_count FROM aegis.backup_settings WHERE tenant_id=$1',[t])).rows[0];
   if (!settings?.passphrase_enc) throw new ApiError(400,'Set a backup passphrase in backup settings first');
   const { decryptValue } = await import('./crypto');
   const passphrase = decryptValue(settings.passphrase_enc,'backup.passphrase');
   const result = await exportBackup(t,passphrase);
   const filename = `koko-backup-${new Date().toISOString().slice(0,10)}-${randomUUID().slice(0,8)}.json`;
   const backupId = randomUUID(), runId = randomUUID();
   await client.query('INSERT INTO aegis.backups(id,tenant_id,filename,size_bytes,checksum,version,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[backupId,t,filename,result.size,result.checksum,result.payload.version,text(300).parse(d.note ?? 'Manual backup'),auth.user.id]);
   await client.query("INSERT INTO aegis.backup_runs(id,tenant_id,backup_id,storage_connection_id,trigger,status,size_bytes,checksum,started_at) VALUES($1,$2,$3,$4,'manual','running',$5,$6,clock_timestamp())",[runId,t,backupId,settings.storage_connection_id,result.size,result.checksum]);
   let remoteKey = '', storageName = 'Local only';
   try {
    if (settings.storage_connection_id) {
     const row = (await client.query('SELECT id,name,provider,config_enc FROM aegis.storage_connections WHERE id=$1 AND tenant_id=$2 AND enabled',[settings.storage_connection_id,t])).rows[0];
     if (!row) throw new ApiError(400,'The selected storage destination is no longer available');
     const stored = await uploadToStorage(decodeStorageConfig(row.config_enc,row.id),row.provider as StorageProvider,`backups/${filename}`,Buffer.from(result.envelope),'application/json');
     remoteKey = stored.key; storageName = row.name;
    }
    await client.query("UPDATE aegis.backup_runs SET status='completed',remote_key=$1,completed_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3",[remoteKey,runId,t]);
    await client.query('UPDATE aegis.backup_settings SET last_run_at=clock_timestamp(),next_run_at=CASE WHEN enabled THEN next_run_at ELSE NULL END WHERE tenant_id=$1',[t]);
    await audit(client,auth,context,'backup.completed',`backup:${backupId}`,{ size: result.size, remote: Boolean(remoteKey), storage: storageName });
    await emitEvent(client,t,'backup.completed',{ backupId, filename, size: result.size, remote: Boolean(remoteKey), storage: storageName });
    return response({ ok: true, backupId, filename, size: result.size, checksum: result.checksum, remoteKey, storageName },201);
   } catch (error) {
    const message = error instanceof Error ? error.message : 'Backup upload failed';
    await client.query("UPDATE aegis.backup_runs SET status='failed',error=$1,completed_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3",[message.slice(0,500),runId,t]);
    await audit(client,auth,context,'backup.failed',`backup:${backupId}`,{ error: message.slice(0,200) });
    throw new ApiError(502,`Backup was created locally but upload failed: ${message}`);
   }
  }

  case 'users.create': {
   admin(auth);
   const input = z.object({ firstName: z.string().trim().max(50).optional(), lastName: z.string().trim().max(50).optional(), preferredName: z.string().trim().max(50).optional(), name: z.string().trim().max(100).optional(), email: z.email().max(254).transform(v=>v.trim().toLowerCase()), role: z.enum(['admin','security','member']), password: z.string().min(12).max(128).optional(), sendInvite: z.boolean().default(true) }).strict().parse(d);
   const person = personName(input);
   if (!person) throw new ApiError(400, 'First name and last name are required');
   const exists = await client.query('SELECT 1 FROM aegis.users WHERE tenant_id=$1 AND lower(email)=lower($2)',[t,input.email]);
   if (exists.rowCount) throw new ApiError(409,'A user with that email already exists');
   const id = randomUUID(), password = input.password ?? newPassword(), factor = newFactor(input.email);
   await client.query('INSERT INTO aegis.users(id,tenant_id,name,first_name,last_name,preferred_name,display_name,email,password_hash,totp_secret,last_totp_counter,role,disabled,auth_source,must_change_password,password_set_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,-1,$11,false,\'local\',true,clock_timestamp(),$12)',[id,t,person.name,person.firstName,person.lastName,person.preferredName,person.displayName,input.email,await passwordHash(password),encryptSeed(factor.secret),input.role,auth.user.id]);
   let resetUrl: string | null = null;
   if (input.sendInvite) {
    const token = randomToken(); resetUrl = `${config().origin}/workspace/reset-password?token=${encodeURIComponent(token)}`;
    await client.query("INSERT INTO aegis.staff_tokens(id,tenant_id,user_id,kind,token_hash,expires_at,created_by) VALUES($1,$2,$3,'invite',$4,clock_timestamp()+interval '72 hours',$5)",[randomUUID(),t,id,tokenHash(token),auth.user.id]);
    await sendEmail({ tenantId:t,to:input.email,subject:'Your KOKO DID THAT portal account',html:`<p>Hello ${person.displayName},</p><p>An account has been created for you. Set your password using the secure link below. Your administrator will provide your one-time authenticator secret separately.</p><p><a href="${resetUrl}">Set your password</a></p><p>This link expires in 72 hours.</p>`,text:`Set your password: ${resetUrl}`,templateKey:'staff_invite' }).catch(()=>undefined);
   }
   await audit(client,auth,context,'user.created',`user:${id}`,{ role: input.role, invite: input.sendInvite });
   return response({ id, email: input.email, password, totpSecret: factor.secret, totpUri: factor.uri, resetUrl },201);
  }
  case 'users.update': {
   admin(auth);
   const input = z.object({ id: z.uuid(), firstName: z.string().trim().max(50).optional(), lastName: z.string().trim().max(50).optional(), preferredName: z.string().trim().max(50).optional(), name: z.string().trim().max(100).optional(), role: z.enum(['admin','security','member']).optional(), disabled: z.boolean().optional() }).strict().parse(d);
   const target = (await client.query('SELECT id,name,first_name AS "firstName",last_name AS "lastName",preferred_name AS "preferredName",role,disabled FROM aegis.users WHERE id=$1 AND tenant_id=$2',[input.id,t])).rows[0];
   if (!target) throw new ApiError(404,'User not found');
   if (input.id === auth.user.id && (input.disabled === true || (input.role && input.role !== 'admin'))) throw new ApiError(400,'You cannot disable or demote your own administrator account');
   if ((input.disabled === true || (input.role && input.role !== 'admin')) && target.role === 'admin') {
    const admins = await client.query("SELECT count(*)::int AS n FROM aegis.users WHERE tenant_id=$1 AND role='admin' AND NOT disabled",[t]);
    if (admins.rows[0].n <= 1) throw new ApiError(400,'At least one active administrator is required');
   }
   let person: ReturnType<typeof personName> = null;
   if (input.firstName !== undefined || input.lastName !== undefined || input.preferredName !== undefined || input.name !== undefined) {
    person = personName({
     firstName: input.firstName !== undefined ? input.firstName : target.firstName,
     lastName: input.lastName !== undefined ? input.lastName : target.lastName,
     preferredName: input.preferredName !== undefined ? input.preferredName : target.preferredName,
     name: input.name ?? target.name,
    });
    if (!person) throw new ApiError(400, 'First name and last name are required');
   }
   await client.query('UPDATE aegis.users SET name=COALESCE($1,name),first_name=COALESCE($2,first_name),last_name=COALESCE($3,last_name),preferred_name=COALESCE($4,preferred_name),display_name=COALESCE($5,display_name),role=COALESCE($6,role),disabled=COALESCE($7,disabled),updated_at=clock_timestamp() WHERE id=$8 AND tenant_id=$9',[person?.name ?? null,person?.firstName ?? null,person?.lastName ?? null,person?.preferredName ?? null,person?.displayName ?? null,input.role ?? null,input.disabled ?? null,input.id,t]);
   if (input.disabled === true) await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL',[input.id,t]);
   await audit(client,auth,context,'user.updated',`user:${input.id}`,{ role: input.role ?? target.role, disabled: input.disabled ?? target.disabled }); return response({ ok: true });
  }
  case 'users.password': {
   admin(auth);
   const input = z.object({ id: z.uuid(), password: z.string().min(12).max(128).optional() }).strict().parse(d);
   const target = await client.query('SELECT id,email FROM aegis.users WHERE id=$1 AND tenant_id=$2',[input.id,t]);
   if (!target.rowCount) throw new ApiError(404,'User not found');
   const password = input.password ?? newPassword();
   await client.query('UPDATE aegis.users SET password_hash=$1,must_change_password=true,password_set_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3',[await passwordHash(password),input.id,t]);
   await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL',[input.id,t]);
   await audit(client,auth,context,'user.password_set',`user:${input.id}`); return response({ ok: true, password });
  }
  case 'users.reset_link': {
   admin(auth); const id = uuid().parse(d.id);
   const target = (await client.query('SELECT id,name,email FROM aegis.users WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0];
   if (!target) throw new ApiError(404,'User not found');
   await client.query("UPDATE aegis.staff_tokens SET consumed_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND kind IN ('reset_password','invite') AND consumed_at IS NULL",[id,t]);
   const token = randomToken(), url = `${config().origin}/workspace/reset-password?token=${encodeURIComponent(token)}`;
   await client.query("INSERT INTO aegis.staff_tokens(id,tenant_id,user_id,kind,token_hash,expires_at,created_by) VALUES($1,$2,$3,'reset_password',$4,clock_timestamp()+interval '60 minutes',$5)",[randomUUID(),t,id,tokenHash(token),auth.user.id]);
   const result = await sendEmail({ tenantId:t,to:target.email,subject:'Reset your KOKO DID THAT password',html:`<p>Hello ${target.name},</p><p>Use the secure link below to reset your portal password. It expires in 60 minutes.</p><p><a href="${url}">Reset password</a></p>`,text:`Reset your password: ${url}`,templateKey:'staff_password_reset' });
   await audit(client,auth,context,'user.reset_link_created',`user:${id}`,{ emailSent: result.sent });
   return response({ ok:true,url,emailSent:result.sent,errorCode:result.errorCode ?? null });
  }
  case 'users.switch_auth': {
   admin(auth);
   const input = z.object({ id: z.uuid(), authSource: z.enum(['local','entra','google','oidc','saml']), externalSubject: text(300), externalIssuer: text(500) }).strict().parse(d);
   const target = (await client.query('SELECT id,role FROM aegis.users WHERE id=$1 AND tenant_id=$2',[input.id,t])).rows[0];
   if (!target) throw new ApiError(404,'User not found');
   if (input.id === auth.user.id && input.authSource !== 'local') throw new ApiError(400,'Switch your own account last, using another administrator session');
   if (input.authSource !== 'local') {
    if (!input.externalSubject) throw new ApiError(400,'An external subject is required for federated accounts');
    const provider = await client.query("SELECT id FROM aegis.identity_providers WHERE tenant_id=$1 AND type=$2 AND enabled",[t,input.authSource]);
    if (!provider.rowCount) throw new ApiError(400,'Configure and enable that identity provider first');
   }
   await client.query('UPDATE aegis.users SET auth_source=$1,external_subject=$2,external_issuer=$3,updated_at=clock_timestamp() WHERE id=$4 AND tenant_id=$5',[input.authSource,input.authSource==='local'?'':input.externalSubject,input.authSource==='local'?'':input.externalIssuer,input.id,t]);
   await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL',[input.id,t]);
   await audit(client,auth,context,'user.auth_source_changed',`user:${input.id}`,{ authSource: input.authSource }); return response({ ok: true });
  }
  case 'users.revoke_sessions': {
   admin(auth); const id = uuid().parse(d.id);
   const result = await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL',[id,t]);
   await audit(client,auth,context,'user.sessions_revoked',`user:${id}`,{ sessions: result.rowCount ?? 0 }); return response({ ok: true, revoked: result.rowCount ?? 0 });
  }
  case 'users.delete': {
   admin(auth); const id = uuid().parse(d.id);
   if (id === auth.user.id) throw new ApiError(400,'You cannot delete your own account');
   const target = (await client.query('SELECT role FROM aegis.users WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0];
   if (!target) throw new ApiError(404,'User not found');
   if (target.role === 'admin') { const admins = await client.query("SELECT count(*)::int AS n FROM aegis.users WHERE tenant_id=$1 AND role='admin' AND NOT disabled",[t]); if (admins.rows[0].n <= 1) throw new ApiError(400,'At least one active administrator is required'); }
   await client.query('DELETE FROM aegis.challenges WHERE user_id=$1 AND tenant_id=$2',[id,t]);
   await client.query('DELETE FROM aegis.staff_tokens WHERE user_id=$1 AND tenant_id=$2',[id,t]);
   await client.query('DELETE FROM aegis.sessions WHERE user_id=$1 AND tenant_id=$2',[id,t]);
   await client.query('DELETE FROM aegis.users WHERE id=$1 AND tenant_id=$2',[id,t]);
   await audit(client,auth,context,'user.deleted',`user:${id}`); return response({ ok: true });
  }
  case 'identity.save': {
   admin(auth);
   const input = z.object({ id: z.uuid().optional(), type: z.enum(['entra','google','oidc','saml']), displayName: z.string().trim().min(2).max(100), enabled: z.boolean().default(false), defaultRole: z.enum(['admin','security','member']).default('member'), domains: z.array(z.string().trim().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i)).max(50).default([]), config: identityConfigSchema }).strict().parse(d);
   const id = input.id ?? randomUUID();
   let previous: Record<string,string> = {};
   if (input.id) { const row = (await client.query('SELECT config_enc FROM aegis.identity_providers WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0]; if (!row) throw new ApiError(404,'Identity provider not found'); try { previous = JSON.parse(row.config_enc ? requireDecrypt(row.config_enc,`identity.${id}`) : '{}') as Record<string,string>; } catch { previous = {}; } }
   const merged: Record<string,string> = { ...previous, ...(input.config as Record<string,string>) };
   if (!merged.clientSecret && previous.clientSecret) merged.clientSecret = previous.clientSecret;
   const required = input.type === 'saml' ? ['samlEntryPoint','samlIssuer','samlCertificate'] : input.type === 'entra' ? ['tenantId','clientId','clientSecret','redirectUri'] : ['issuer','clientId','clientSecret','redirectUri'];
   const missing = required.filter(field => !String(merged[field] ?? '').trim());
   if (missing.length) throw new ApiError(400,`Identity provider configuration is incomplete: ${missing.join(', ')}`);
   if (input.enabled && input.type !== 'saml' && !/^https:\/\//.test(String(merged.issuer ?? merged.redirectUri ?? ''))) throw new ApiError(400,'OIDC endpoints must use HTTPS');
   const configEnc = encryptValue(JSON.stringify(merged),`identity.${id}`);
   if (input.id) await client.query('UPDATE aegis.identity_providers SET display_name=$1,enabled=$2,config_enc=$3,domains=$4,default_role=$5,status=\'configured\',updated_at=clock_timestamp() WHERE id=$6 AND tenant_id=$7',[input.displayName,input.enabled,configEnc,JSON.stringify(input.domains),input.defaultRole,id,t]);
   else await client.query('INSERT INTO aegis.identity_providers(id,tenant_id,name,type,display_name,enabled,config_enc,domains,default_role,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,\'configured\')',[id,t,input.displayName,input.type,input.displayName,input.enabled,configEnc,JSON.stringify(input.domains),input.defaultRole]);
   await audit(client,auth,context,'identity.provider_saved',`provider:${id}`,{ type: input.type, enabled: input.enabled }); return response({ id },input.id?200:201);
  }
  case 'identity.test': {
   admin(auth); const id = uuid().parse(d.id);
   const row = (await client.query('SELECT id,type,config_enc FROM aegis.identity_providers WHERE id=$1 AND tenant_id=$2',[id,t])).rows[0];
   if (!row) throw new ApiError(404,'Identity provider not found');
   let config: Record<string,string> = {}; try { config = JSON.parse(requireDecrypt(row.config_enc,`identity.${id}`)) as Record<string,string>; } catch { throw new ApiError(400,'Provider configuration cannot be decrypted'); }
   try {
    if (row.type === 'saml') {
     if (!String(config.samlCertificate ?? '').includes('BEGIN CERTIFICATE')) throw new Error('A PEM signing certificate is required');
     await assertPublicHttpsUrl(String(config.samlEntryPoint ?? ''));
     if (config.samlMetadataUrl) await assertPublicHttpsUrl(String(config.samlMetadataUrl));
    } else {
     const issuer = row.type === 'entra' ? `https://login.microsoftonline.com/${config.tenantId}/v2.0` : row.type === 'google' ? 'https://accounts.google.com' : config.issuer;
     await assertPublicHttpsUrl(String(issuer));
     const discovery = await fetch(`${String(issuer).replace(/\/+$/,'')}/.well-known/openid-configuration`,{ signal: AbortSignal.timeout(10000), redirect:'error' });
     if (!discovery.ok) throw new Error(`Discovery endpoint returned HTTP ${discovery.status}`);
     const meta = await discovery.json() as { authorization_endpoint?: string; token_endpoint?: string; jwks_uri?: string };
     if (!meta.authorization_endpoint || !meta.token_endpoint || !meta.jwks_uri) throw new Error('Discovery document is missing required endpoints');
    }
    await client.query("UPDATE aegis.identity_providers SET status='configured',last_tested_at=clock_timestamp(),last_error='' WHERE id=$1 AND tenant_id=$2",[id,t]);
    await audit(client,auth,context,'identity.provider_tested',`provider:${id}`,{ ok:true }); return response({ ok:true,message:'Provider configuration validated.' });
   } catch (error) {
    const message = error instanceof Error ? error.message : 'Provider test failed';
    await client.query("UPDATE aegis.identity_providers SET status='error',last_tested_at=clock_timestamp(),last_error=$1 WHERE id=$2 AND tenant_id=$3",[message.slice(0,500),id,t]);
    await audit(client,auth,context,'identity.provider_tested',`provider:${id}`,{ ok:false }); throw new ApiError(400,message);
   }
  }
  case 'identity.delete': {
   admin(auth); const id = uuid().parse(d.id);
   const used = await client.query("SELECT count(*)::int AS n FROM aegis.users u JOIN aegis.identity_providers p ON p.type=u.auth_source AND p.tenant_id=u.tenant_id WHERE p.id=$1 AND u.tenant_id=$2 AND u.auth_source<>'local'",[id,t]);
   if (used.rows[0].n) throw new ApiError(409,'Move federated users to another provider before deleting it');
   await client.query('DELETE FROM aegis.identity_providers WHERE id=$1 AND tenant_id=$2',[id,t]);
   await audit(client,auth,context,'identity.provider_deleted',`provider:${id}`); return response({ ok:true });
  }
  case 'email.transport.save': {
   admin(auth);
   const input = z.object({ slot: z.enum(['primary','secondary']), provider: z.enum(['smtp','graph']), enabled: z.boolean().default(true), config: z.record(z.string(),z.unknown()) }).strict().parse(d);
   const id = randomUUID();
   const existing = (await client.query('SELECT id,config_enc FROM aegis.email_transports WHERE tenant_id=$1 AND slot=$2',[t,input.slot])).rows[0];
   let previous: Record<string,unknown> = {}; if (existing?.config_enc) { try { previous = JSON.parse(requireDecrypt(existing.config_enc,`email.transport.${existing.id}`)) as Record<string,unknown>; } catch { previous = {}; } }
   const parsed = input.provider === 'smtp' ? smtpConfigSchema.parse(input.config) : graphConfigSchema.parse(input.config);
   const merged: Record<string,unknown> = { ...previous, ...parsed };
   for (const field of ['password','clientSecret']) if (!(parsed as Record<string,unknown>)[field] && previous[field]) merged[field] = previous[field];
   if (input.provider === 'smtp' && (!merged.host || !merged.from)) throw new ApiError(400,'SMTP host and From address are required');
   if (input.provider === 'graph' && (!merged.tenantId || !merged.clientId || !merged.clientSecret || !merged.sender)) throw new ApiError(400,'Graph tenant, client, secret and sender are required');
   const transportId = existing?.id ?? id;
   if (existing) await client.query('UPDATE aegis.email_transports SET provider=$1,config_enc=$2,enabled=$3,status=\'untested\',updated_at=clock_timestamp() WHERE id=$4 AND tenant_id=$5',[input.provider,encryptValue(JSON.stringify(merged),`email.transport.${transportId}`),input.enabled,transportId,t]);
   else await client.query('INSERT INTO aegis.email_transports(id,tenant_id,slot,provider,config_enc,enabled) VALUES($1,$2,$3,$4,$5,$6)',[transportId,t,input.slot,input.provider,encryptValue(JSON.stringify(merged),`email.transport.${transportId}`),input.enabled]);
   await audit(client,auth,context,'email.transport_saved',`transport:${input.slot}`,{ provider: input.provider, enabled: input.enabled }); return response({ id: transportId });
  }
  case 'email.transport.test': {
   admin(auth);
   const input = z.object({ slot: z.enum(['primary','secondary']), to: z.email() }).strict().parse(d);
   const row = (await client.query('SELECT id,provider,config_enc,enabled FROM aegis.email_transports WHERE tenant_id=$1 AND slot=$2',[t,input.slot])).rows[0];
   if (!row || !row.enabled) throw new ApiError(400,'That email transport is not enabled');
   const { sendTransportTest } = await import('./email');
   const result = await sendTransportTest(t,input.slot,input.to);
   await client.query("UPDATE aegis.email_transports SET status=$1,last_tested_at=clock_timestamp(),last_error=$2 WHERE id=$3 AND tenant_id=$4",[result.sent?'ok':'error',result.sent?'':String(result.errorCode ?? 'delivery failed'),row.id,t]);
   await audit(client,auth,context,'email.transport_tested',`transport:${input.slot}`,{ sent: result.sent });
   if (!result.sent) throw new ApiError(502,`Email delivery failed (${result.errorCode ?? 'unknown'})`);
   return response({ ok:true, provider: result.provider });
  }
  case 'webhook.save': {
   admin(auth);
   const input = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2).max(100), url: z.url().max(1000), description: text(300), events: z.array(z.enum(ALLOWED_EVENTS)).min(1).max(20), active: z.boolean().default(true) }).strict().parse(d);
   await assertPublicHttpsUrl(input.url);
   const id = input.id ?? randomUUID();
   let secret: string | null = null;
   if (input.id) {
    const exists = await client.query('SELECT 1 FROM aegis.webhook_endpoints WHERE id=$1 AND tenant_id=$2',[id,t]); if (!exists.rowCount) throw new ApiError(404,'Webhook endpoint not found');
    await client.query('UPDATE aegis.webhook_endpoints SET name=$1,url=$2,description=$3,events=$4,active=$5,updated_at=clock_timestamp() WHERE id=$6 AND tenant_id=$7',[input.name,input.url,input.description,JSON.stringify(input.events),input.active,id,t]);
   } else {
    secret = newWebhookSecret();
    await client.query('INSERT INTO aegis.webhook_endpoints(id,tenant_id,name,url,description,secret_enc,events,active,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,t,input.name,input.url,input.description,encryptWebhookSecret(secret,id),JSON.stringify(input.events),input.active,auth.user.id]);
   }
   await audit(client,auth,context,'webhook.endpoint_saved',`webhook:${id}`,{ active: input.active }); return response({ id, secret },input.id?200:201);
  }
  case 'webhook.rotate': {
   admin(auth); const id = uuid().parse(d.id);
   const secret = newWebhookSecret();
   const result = await client.query('UPDATE aegis.webhook_endpoints SET secret_enc=$1,updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3',[encryptWebhookSecret(secret,id),id,t]);
   if (!result.rowCount) throw new ApiError(404,'Webhook endpoint not found');
   await audit(client,auth,context,'webhook.secret_rotated',`webhook:${id}`); return response({ ok:true,secret });
  }
  case 'webhook.delete': {
   admin(auth); const id = uuid().parse(d.id);
   await client.query('DELETE FROM aegis.webhook_endpoints WHERE id=$1 AND tenant_id=$2',[id,t]);
   await audit(client,auth,context,'webhook.endpoint_deleted',`webhook:${id}`); return response({ ok:true });
  }
  case 'webhook.test': {
   admin(auth); const id = uuid().parse(d.id);
   const result = await sendTestWebhook(client,t,id);
   await audit(client,auth,context,'webhook.test_delivery',`webhook:${id}`,{ ok:result.ok,status:result.status }); return response({ ok:result.ok,status:result.status,error:result.error });
  }
  case 'webhook.redeliver': {
   admin(auth); const id = uuid().parse(d.id);
   const result = await redeliverWebhook(client,t,id);
   await audit(client,auth,context,'webhook.delivery_resent',`webhook_delivery:${id}`,{ ok:result.ok,status:result.status,newDeliveryId:result.deliveryId });
   return response({ ok:result.ok,status:result.status,error:result.error,deliveryId:result.deliveryId });
  }
  case 'apiclient.create': {
   admin(auth);
   const input = z.object({ name: z.string().trim().min(2).max(100), scopes: z.array(z.enum(['catalog:read','orders:read','orders:write','customers:read'])).min(1).max(10), expiresAt: dateValue }).strict().parse(d);
   const id = randomUUID(), key = `kdt_live_${randomToken()}`, prefix = key.slice(0,16);
   await client.query('INSERT INTO aegis.api_clients(id,tenant_id,name,key_prefix,key_hash,scopes,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,t,input.name,prefix,tokenHash(key),JSON.stringify(input.scopes),input.expiresAt ?? null,auth.user.id]);
   await audit(client,auth,context,'api_client.created',`api_client:${id}`,{ scopes: input.scopes.length }); return response({ id,key,prefix },201);
  }
  case 'apiclient.revoke': {
   admin(auth); const id = uuid().parse(d.id);
   await client.query('UPDATE aegis.api_clients SET active=false,revoked_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2',[id,t]);
   await audit(client,auth,context,'api_client.revoked',`api_client:${id}`); return response({ ok:true });
  }
  default: return null;
 }
}
