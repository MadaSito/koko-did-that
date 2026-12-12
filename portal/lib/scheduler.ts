import { randomUUID } from 'node:crypto';
import { database, transaction } from './db';
import { decryptValue } from './crypto';
import { exportBackup } from './backup';
import { appendAudit } from './audit';
import { logError, logInfo } from './logger';
import { decodeStorageConfig, deleteFromStorage, uploadToStorage, type StorageProvider } from './storage';
import { nextBackupRun, prunePlan } from './backup-schedule';
import { emitEvent, processWebhookRetries } from './webhooks';

let running = false;
let started = false;
async function runDueBackup(tenantId: string): Promise<void> {
 const settings = await transaction(tenantId, async client => {
  const { rows } = await client.query('SELECT storage_connection_id,passphrase_enc,schedule,hour_utc,day_of_week,day_of_month,retention_days,retention_count,enabled,next_run_at FROM aegis.backup_settings WHERE tenant_id=$1 FOR UPDATE',[tenantId]);
  const row = rows[0];
  if (!row || !row.enabled || !row.next_run_at || new Date(row.next_run_at) > new Date()) return null;
  await client.query('UPDATE aegis.backup_settings SET next_run_at=$1,last_run_at=clock_timestamp(),updated_at=clock_timestamp() WHERE tenant_id=$2',[nextBackupRun({ schedule:row.schedule,hourUtc:row.hour_utc,dayOfWeek:row.day_of_week,dayOfMonth:row.day_of_month }),tenantId]);
  return row;
 });
 if (!settings?.passphrase_enc) return;
 const passphrase = decryptValue(settings.passphrase_enc,'backup.passphrase');
 const result = await exportBackup(tenantId,passphrase);
 const filename = `koko-backup-${new Date().toISOString().slice(0,10)}-${randomUUID().slice(0,8)}.json`;
 const backupId = randomUUID(), runId = randomUUID();
 let remoteKey = '', storageName = 'Local only', storageStatus = 'completed', error = '';
 try {
  if (settings.storage_connection_id) {
   const target = (await transaction(tenantId, client => client.query('SELECT id,name,provider,config_enc FROM aegis.storage_connections WHERE id=$1 AND tenant_id=$2 AND enabled',[settings.storage_connection_id,tenantId]))).rows[0];
   if (!target) throw new Error('Selected storage destination is unavailable');
   const stored = await uploadToStorage(decodeStorageConfig(target.config_enc,target.id),target.provider as StorageProvider,`backups/${filename}`,Buffer.from(result.envelope),'application/json');
   remoteKey = stored.key; storageName = target.name;
  }
 } catch (reason) {
  storageStatus = 'failed'; error = reason instanceof Error ? reason.message.slice(0,500) : 'Upload failed';
  logError('scheduled_backup_upload_failed',{ tenantId, error });
 }
 await transaction(tenantId, async client => {
  await client.query('INSERT INTO aegis.backups(id,tenant_id,filename,size_bytes,checksum,version,note) VALUES($1,$2,$3,$4,$5,$6,$7)',[backupId,tenantId,filename,result.size,result.checksum,result.payload.version,'Scheduled encrypted backup']);
  await client.query('INSERT INTO aegis.backup_runs(id,tenant_id,backup_id,storage_connection_id,trigger,status,remote_key,size_bytes,checksum,error,started_at,completed_at) VALUES($1,$2,$3,$4,\'scheduled\',$5,$6,$7,$8,$9,clock_timestamp(),clock_timestamp())',[runId,tenantId,backupId,settings.storage_connection_id,storageStatus,remoteKey,result.size,result.checksum,error]);
  await appendAudit(client,{tenantId,ip:'127.0.0.1',correlationId:randomUUID()},{action:storageStatus==='completed'?'backup.scheduled_completed':'backup.scheduled_failed',resource:`backup:${backupId}`,outcome:storageStatus==='completed'?'success':'failure',metadata:{ size:result.size, remote:Boolean(remoteKey), storage:storageName }});
  if (storageStatus === 'completed') await emitEvent(client,tenantId,'backup.completed',{ backupId, filename, size:result.size, remote:Boolean(remoteKey), storage:storageName });
 });
 if (storageStatus === 'completed') logInfo('scheduled_backup_completed',{tenantId,size:result.size,remote:Boolean(remoteKey)});
 await pruneRetention(tenantId,Number(settings.retention_days),Number(settings.retention_count));
}
async function pruneRetention(tenantId: string, retentionDays: number, retentionCount: number): Promise<void> {
 const runs = (await transaction(tenantId, client => client.query("SELECT r.id,r.backup_id,r.remote_key,r.created_at,r.storage_connection_id,s.provider,s.config_enc FROM aegis.backup_runs r LEFT JOIN aegis.storage_connections s ON s.id=r.storage_connection_id AND s.tenant_id=r.tenant_id WHERE r.tenant_id=$1 AND r.status IN ('completed','failed') ORDER BY r.created_at DESC",[tenantId]))).rows;
 const stale = prunePlan(runs.map(row => ({ ...row, createdAt: row.created_at })),retentionDays,retentionCount);
 for (const run of stale.slice(0,50)) {
  if (run.remote_key && run.provider && run.config_enc) {
   try { await deleteFromStorage(decodeStorageConfig(run.config_enc,run.storage_connection_id),run.provider as StorageProvider,run.remote_key); }
   catch (error) { logError('backup_retention_delete_failed',{ tenantId,run:run.id,error:error instanceof Error?error.message:'unknown' }); continue; }
  }
  await transaction(tenantId, async client => {
   await client.query("UPDATE aegis.backup_runs SET status='pruned',remote_key='' WHERE id=$1 AND tenant_id=$2",[run.id,tenantId]);
   if (run.backup_id) await client.query('DELETE FROM aegis.backups WHERE id=$1 AND tenant_id=$2',[run.backup_id,tenantId]);
  });
 }
}
export async function runSchedulerTick(): Promise<void> {
 if (running) return;
 running = true;
 try {
  const tenants = (await database().query('SELECT tenant_id FROM aegis.due_backup_tenants()')).rows;
  for (const row of tenants) await runDueBackup(row.tenant_id);
  await transaction(null, client => processWebhookRetries(client));
 } catch (error) {
  logError('scheduler_tick_failed',{ error:error instanceof Error?error.message:'unknown' });
 } finally { running = false; }
}
export function startScheduler(): void {
 if (started || process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
 started = true;
 const timer = setInterval(() => { void runSchedulerTick(); }, 60_000);
 timer.unref?.();
 logInfo('scheduler_started',{ intervalSeconds:60, jobs:['scheduled_backups','retention_pruning','webhook_retries'] });
 setTimeout(() => { void runSchedulerTick(); }, 10_000).unref?.();
}
