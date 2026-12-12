import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { transaction } from './db';
import { decryptArchive, encryptArchive, sha256Hex, type EncryptedArchive } from './crypto';
import { appendAudit } from './audit';
import { ApiError } from './http';

export const BACKUP_VERSION = '1.1';
type Row = Record<string, unknown>;
export type BackupPayload = {
 format: 'kdt-portal-backup'; version: string; exportedAt: string; tenantId: string;
 data: Record<string, Row[] | Row | null>; counts: Record<string, number>;
};
type TableSpec = { table: string; columns: string[]; tenant?: boolean; json?: string[] };
const TABLES: TableSpec[] = [
 { table: 'customer_accounts', columns: ['id','name','email','phone','password_hash','email_verified_at','last_login_at','disabled','created_at','updated_at'] },
 { table: 'services', columns: ['id','name','description','duration_minutes','price_cents','currency','active','created_at','category','deposit_required','deposit_type','deposit_value','booking_interval_minutes','buffer_minutes'] },
 { table: 'catalog_categories', columns: ['id','name','slug','description','image_key','image_url','sort_order','active','created_at','updated_at'] },
 { table: 'catalog_items', columns: ['id','name','description','kind','price_cents','currency','active','sort_order','category_id','slug','image_key','image_url','sku','created_at','updated_at'] },
 { table: 'customers', columns: ['id','name','email','phone','created_at','customer_account_id'] },
 { table: 'appointments', columns: ['id','customer_id','service_id','starts_at','ends_at','status','created_at','customer_account_id','notes','deposit_cents','payment_status','public_ref'] },
 { table: 'quotes', columns: ['id','customer_id','number','title','notes','status','currency','subtotal_cents','tax_cents','total_cents','deposit_cents','public_token_hash','expires_at','sent_at','accepted_at','created_at','updated_at'] },
 { table: 'quote_items', columns: ['id','quote_id','description','quantity','unit_price_cents','total_cents','sort_order'] },
 { table: 'orders', columns: ['id','customer_id','number','status','currency','subtotal_cents','tax_cents','total_cents','deposit_cents','discount_cents','discount_code','discount_type','payment_status','customer_name','customer_email','customer_phone','notes','custom_fields','public_token_hash','created_at','updated_at'], json: ['custom_fields'] },
 { table: 'order_items', columns: ['id','order_id','catalog_item_id','description','quantity','unit_price_cents','total_cents'] },
 { table: 'order_status_events', columns: ['id','order_id','status','note','actor_kind','actor_id','created_at'] },
 { table: 'payments', columns: ['id','customer_id','appointment_id','quote_id','order_id','provider','provider_ref','status','amount_cents','currency','description','receipt_number','receipt_token_hash','paid_at','created_at','updated_at'] },
 { table: 'login_slides', columns: ['id','eyebrow','title','body','image_url','cta_label','cta_url','sort_order','active','starts_at','ends_at','created_at','updated_at'] },
 { table: 'announcements', columns: ['id','title','body','audience','active','starts_at','ends_at','created_at','updated_at'] },
 { table: 'email_templates', columns: ['id','key','name','subject','html','text','active','updated_at'] },
 { table: 'availability_windows', columns: ['id','weekday','start_time','end_time','active'] },
 { table: 'availability_exceptions', columns: ['id','date','closed','start_time','end_time','note'] },
 { table: 'availability_slots', columns: ['id','date','start_time','end_time','service_id','capacity','active'] },
 { table: 'discount_codes', columns: ['id','code','kind','value','min_order_cents','starts_at','ends_at','usage_limit','usage_count','active','note','created_at','updated_at'] },
];
const SETTINGS_TABLES: TableSpec[] = [
 { table: 'tenant_settings', columns: ['locale','locale_overrides','metadata'], tenant: true, json: ['locale_overrides','metadata'] },
 { table: 'booking_settings', columns: ['interval_minutes','buffer_minutes','lead_time_minutes','max_advance_days','deposit_required','deposit_type','deposit_value','currency','public_availability','timezone'], tenant: true },
 { table: 'checkout_settings', columns: ['orders_enabled','checkout_mode','tax_rate','deposit_percent','min_order_cents','success_message','statuses','custom_fields'], tenant: true, json: ['statuses','custom_fields'] },
];
export async function exportBackup(tenantId: string, passphrase: string): Promise<{ envelope: string; checksum: string; size: number; payload: BackupPayload }> {
 const payload = await transaction(tenantId, async client => {
  const data: BackupPayload['data'] = {}; const counts: Record<string, number> = {};
  for (const spec of TABLES) {
   const { rows } = await client.query(`SELECT ${spec.columns.join(',')} FROM aegis.${spec.table} WHERE tenant_id=$1 ORDER BY 1`, [tenantId]);
   data[spec.table] = rows; counts[spec.table] = rows.length;
  }
  for (const spec of SETTINGS_TABLES) {
   const { rows } = await client.query(`SELECT ${spec.columns.join(',')} FROM aegis.${spec.table} WHERE tenant_id=$1`, [tenantId]);
   data[spec.table] = rows[0] ?? null; counts[spec.table] = rows.length;
  }
  data.media_assets = (await client.query("SELECT id,filename,content_type,size_bytes,sha256,encode(data,'base64') AS data,created_at FROM aegis.media_assets WHERE tenant_id=$1 ORDER BY created_at",[tenantId])).rows;
  counts.media_assets = data.media_assets.length;
  data.brand = (await client.query('SELECT name,primary_color,secondary_color,accent_color,primary_foreground,secondary_foreground,accent_foreground FROM aegis.brand_settings WHERE tenant_id=$1', [tenantId])).rows[0] ?? null;
  const payment = (await client.query('SELECT stripe_enabled,stripe_publishable_key,ziina_enabled,ziina_test_mode,currency FROM aegis.payment_settings WHERE tenant_id=$1', [tenantId])).rows[0] ?? null;
  const email = (await client.query('SELECT primary_provider,secondary_provider,smtp_host,smtp_port,smtp_secure,smtp_user,smtp_from,graph_tenant_id,graph_client_id,graph_sender FROM aegis.email_settings WHERE tenant_id=$1', [tenantId])).rows[0] ?? null;
  data.configuration = { payment, email, note: 'Provider secrets are intentionally excluded. Re-enter secrets after restore.' };
  counts.configuration = 1;
  const tenant = (await client.query('SELECT name FROM aegis.tenants WHERE id=$1', [tenantId])).rows[0];
  return { format: 'kdt-portal-backup' as const, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tenantId, tenantName: tenant?.name ?? 'KOKO DID THAT', data, counts } as BackupPayload & { tenantName: string };
 });
 const json = JSON.stringify(payload);
 const encrypted = encryptArchive(json, passphrase);
 const envelope = JSON.stringify({ format: 'kdt-encrypted-backup', version: BACKUP_VERSION, checksum: sha256Hex(json), archive: encrypted });
 return { envelope, checksum: sha256Hex(json), size: Buffer.byteLength(envelope), payload };
}
function parseEnvelope(value: unknown): { archive: EncryptedArchive; checksum: string } {
 if (!value || typeof value !== 'object') throw new ApiError(400, 'Invalid backup envelope');
 const envelope = value as Record<string, unknown>;
 if (envelope.format !== 'kdt-encrypted-backup' || envelope.version !== BACKUP_VERSION || typeof envelope.checksum !== 'string' || !envelope.archive || typeof envelope.archive !== 'object') throw new ApiError(400, 'Unsupported backup format or version');
 return { archive: envelope.archive as EncryptedArchive, checksum: envelope.checksum };
}
export function decryptBackup(value: unknown, passphrase: string): BackupPayload {
 const { archive, checksum } = parseEnvelope(value);
 let json: string;
 try { json = decryptArchive(archive, passphrase); } catch { throw new ApiError(400, 'Backup passphrase is incorrect or the archive is damaged'); }
 if (sha256Hex(json) !== checksum) throw new ApiError(400, 'Backup checksum mismatch');
 let payload: BackupPayload;
 try { payload = JSON.parse(json) as BackupPayload; } catch { throw new ApiError(400, 'Backup content is not valid JSON'); }
 if (payload.format !== 'kdt-portal-backup' || payload.version !== BACKUP_VERSION || typeof payload.tenantId !== 'string' || !payload.data) throw new ApiError(400, 'Unsupported backup content');
 const settings = new Set(SETTINGS_TABLES.map(spec => spec.table));
 for (const spec of [...TABLES, ...SETTINGS_TABLES]) {
  const value = payload.data[spec.table];
  if (value === null || value === undefined) continue;
  const valid = settings.has(spec.table) ? typeof value === 'object' && !Array.isArray(value) : Array.isArray(value);
  if (!valid) throw new ApiError(400, `Backup section ${spec.table} is invalid`);
 }
 return payload;
}
export function backupSummary(payload: BackupPayload): { version: string; exportedAt: string; counts: Record<string, number>; warnings: string[] } {
 const warnings = ['Provider secrets are not included and must be re-entered after a restore.', 'Staff accounts, sessions and the audit chain are not part of this business-data backup.'];
 return { version: payload.version, exportedAt: payload.exportedAt, counts: payload.counts, warnings };
}
function safeRows(value: unknown): Row[] {
 if (value === null || value === undefined) return [];
 if (!Array.isArray(value)) throw new ApiError(400, 'Invalid backup section');
 return value.filter((row): row is Row => Boolean(row) && typeof row === 'object' && !Array.isArray(row));
}
async function insertRows(client: PoolClient, tenantId: string, spec: TableSpec, value: unknown): Promise<number> {
 const rows = safeRows(value);
 for (const row of rows) {
  const columns = ['id','tenant_id',...spec.columns];
  const values = [String(row.id ?? randomUUID()), tenantId, ...spec.columns.map(column => {
   const v = row[column];
   if (spec.json?.includes(column)) return v === undefined || v === null ? (column === 'custom_fields' ? '{}' : '{}') : JSON.stringify(v);
   return v === undefined ? null : v;
  })];
  const placeholders = values.map((_, i) => `$${i + 1}`).join(',');
  await client.query(`INSERT INTO aegis.${spec.table}(${columns.join(',')}) VALUES(${placeholders})`, values);
 }
 return rows.length;
}
export async function restoreBackup(input: { tenantId: string; actorId: string; sessionId: string; ip: string; correlationId: string; payload: BackupPayload; dryRun: boolean; confirm: string }): Promise<{ dryRun: boolean; restored: Record<string, number>; warnings: string[] }> {
 if (input.confirm !== 'RESTORE') throw new ApiError(400, 'Type RESTORE to confirm');
 const warnings = backupSummary(input.payload).warnings;
 if (input.payload.tenantId !== input.tenantId) warnings.push('The archive was created by a different workspace identifier. Records will be mapped into this workspace; provider credentials and public URLs must be reviewed after restore.');
 if (input.dryRun) return { dryRun: true, restored: input.payload.counts, warnings };
 const restored = await transaction(input.tenantId, async client => {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`restore:${input.tenantId}`]);
  for (const table of ['media_assets','order_status_events','order_items','orders','discount_codes','quote_items','quotes','payments','appointments','customers','catalog_items','catalog_categories','availability_slots','availability_exceptions','availability_windows','email_templates','announcements','login_slides','customer_accounts','services']) {
   await client.query(`DELETE FROM aegis.${table} WHERE tenant_id=$1`, [input.tenantId]);
  }
  const result: Record<string, number> = {};
  for (const spec of TABLES) result[spec.table] = await insertRows(client, input.tenantId, spec, input.payload.data[spec.table]);
  for (const row of safeRows(input.payload.data.media_assets)) {
   await client.query('INSERT INTO aegis.media_assets(id,tenant_id,filename,content_type,size_bytes,sha256,data,created_at) VALUES($1,$2,$3,$4,$5,$6,decode($7,\'base64\'),COALESCE($8,clock_timestamp()))',[String(row.id ?? randomUUID()),input.tenantId,String(row.filename ?? 'image'),String(row.content_type ?? 'image/png'),Number(row.size_bytes ?? 0),String(row.sha256 ?? ''),String(row.data ?? ''),row.created_at ?? null]);
  }
  result.media_assets = safeRows(input.payload.data.media_assets).length;
  for (const spec of SETTINGS_TABLES) {
   const value = input.payload.data[spec.table];
   if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
   const row = value as Row;
   const columns = spec.columns, values = [input.tenantId, ...columns.map(column => spec.json?.includes(column) ? JSON.stringify(row[column] ?? (column === 'statuses' ? [] : {})) : row[column] ?? null)];
   const updates = columns.map((column, i) => `${column}=$${i + 2}`).join(',');
   await client.query(`INSERT INTO aegis.${spec.table}(tenant_id,${columns.join(',')}) VALUES(${values.map((_, i) => `$${i + 1}`).join(',')}) ON CONFLICT(tenant_id) DO UPDATE SET ${updates}`, values);
  }
  const brand = input.payload.data.brand as Row | null;
  if (brand) await client.query('UPDATE aegis.brand_settings SET name=$1,primary_color=$2,secondary_color=$3,accent_color=$4,primary_foreground=$5,secondary_foreground=$6,accent_foreground=$7,updated_at=clock_timestamp() WHERE tenant_id=$8', [brand.name,brand.primary_color,brand.secondary_color,brand.accent_color,brand.primary_foreground,brand.secondary_foreground,brand.accent_foreground,input.tenantId]);
  const configuration = input.payload.data.configuration as { payment?: Row; email?: Row } | undefined;
  if (configuration?.payment) { const p = configuration.payment; await client.query('UPDATE aegis.payment_settings SET stripe_enabled=$1,stripe_publishable_key=$2,ziina_enabled=$3,ziina_test_mode=$4,currency=$5,updated_at=clock_timestamp() WHERE tenant_id=$6', [Boolean(p.stripe_enabled),String(p.stripe_publishable_key??''),Boolean(p.ziina_enabled),Boolean(p.ziina_test_mode),String(p.currency??'AED'),input.tenantId]); }
  if (configuration?.email) { const e = configuration.email; await client.query('UPDATE aegis.email_settings SET primary_provider=$1,secondary_provider=$2,smtp_host=$3,smtp_port=$4,smtp_secure=$5,smtp_user=$6,smtp_from=$7,graph_tenant_id=$8,graph_client_id=$9,graph_sender=$10,updated_at=clock_timestamp() WHERE tenant_id=$11', [e.primary_provider??'smtp',e.secondary_provider??null,e.smtp_host??'',Number(e.smtp_port??587),Boolean(e.smtp_secure),e.smtp_user??'',e.smtp_from??'',e.graph_tenant_id??'',e.graph_client_id??'',e.graph_sender??'',input.tenantId]); }
  await appendAudit(client, { tenantId: input.tenantId, actorId: input.actorId, sessionId: input.sessionId, ip: input.ip, correlationId: input.correlationId }, { action: 'backup.restored', resource: 'backup', outcome: 'success', metadata: { version: input.payload.version, sourceTenantId: input.payload.tenantId, targetTenantId: input.tenantId, customers: result.customers ?? 0, orders: result.orders ?? 0 } });
  return result;
 });
 return { dryRun: false, restored, warnings };
}
