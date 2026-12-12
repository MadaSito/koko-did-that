import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { nextBackupRun, prunePlan, retentionCutoff } from '../lib/backup-schedule';
import { STORAGE_PROVIDERS, mergeStorageConfig, publicStorageConfig, storageValidation } from '../lib/storage';
import { ALLOWED_EVENTS, assertPublicHttpsUrl, signatureFor, verifySignature } from '../lib/webhooks';

describe('backup scheduling', () => {
  it('returns no next run for manual schedules', () => {
    expect(nextBackupRun({ schedule: 'manual', hourUtc: 3, dayOfWeek: 1, dayOfMonth: 1 }, new Date('2026-12-12T08:00:00Z'))).toBeNull();
  });
  it('advances daily runs to the next UTC hour, including across midnight', () => {
    expect(nextBackupRun({ schedule: 'daily', hourUtc: 3, dayOfWeek: 1, dayOfMonth: 1 }, new Date('2026-12-12T02:30:00Z'))?.toISOString()).toBe('2026-12-12T03:00:00.000Z');
    expect(nextBackupRun({ schedule: 'daily', hourUtc: 3, dayOfWeek: 1, dayOfMonth: 1 }, new Date('2026-12-12T03:00:00Z'))?.toISOString()).toBe('2026-12-13T03:00:00.000Z');
  });
  it('honours weekly and monthly cadence', () => {
    expect(nextBackupRun({ schedule: 'weekly', hourUtc: 4, dayOfWeek: 1, dayOfMonth: 1 }, new Date('2026-12-12T08:00:00Z'))?.toISOString()).toBe('2026-12-14T04:00:00.000Z');
    expect(nextBackupRun({ schedule: 'monthly', hourUtc: 4, dayOfWeek: 1, dayOfMonth: 28 }, new Date('2026-12-12T08:00:00Z'))?.toISOString()).toBe('2026-12-28T04:00:00.000Z');
  });
  it('computes retention cutoffs and prunes by age and count', () => {
    const from = new Date('2026-12-12T00:00:00Z');
    expect(retentionCutoff(30, from).toISOString()).toBe('2026-11-12T00:00:00.000Z');
    const items = ['2026-12-11T00:00:00Z','2026-12-10T00:00:00Z','2026-10-01T00:00:00Z','2026-09-01T00:00:00Z'].map(createdAt => ({ createdAt }));
    expect(prunePlan(items, 30, 2, from).map(item => item.createdAt)).toEqual(['2026-10-01T00:00:00Z','2026-09-01T00:00:00Z']);
  });
});

describe('cloud storage configuration', () => {
  it('covers all seven requested providers', () => {
    expect([...STORAGE_PROVIDERS]).toEqual(['aws_s3','wasabi','backblaze_b2','azure_blob','sharepoint','onedrive','google_drive']);
  });
  it('validates required fields and rejects insecure S3 endpoints', () => {
    expect(storageValidation('aws_s3', {})).toEqual(expect.arrayContaining(['endpoint','region','bucket','accessKeyId','secretAccessKey']));
    expect(storageValidation('aws_s3', { endpoint:'http://s3.example.com', region:'us-east-1', bucket:'b', accessKeyId:'a', secretAccessKey:'s' })).toContain('endpoint (must be an HTTPS origin)');
    expect(storageValidation('azure_blob', { accountName:'acct', container:'c', sasToken:'sv=1' })).toEqual([]);
    expect(storageValidation('sharepoint', { tenantId:'t', clientId:'c', clientSecret:'s', driveId:'d' })).toEqual([]);
    expect(storageValidation('google_drive', { serviceAccountEmail:'svc@example.com', privateKey:'not-a-key', rootFolderId:'r' })).toContain('privateKey (PKCS#8 PEM required)');
  });
  it('never exposes secret fields and preserves stored secrets when editing', () => {
    const config = { endpoint:'https://s3.example.com', accessKeyId:'AKIA', secretAccessKey:'super-secret', bucket:'assets' };
    expect(publicStorageConfig(config)).toEqual({ endpoint:'https://s3.example.com', bucket:'assets' });
    expect(mergeStorageConfig(config, { bucket:'new-bucket', secretAccessKey:'' })).toMatchObject({ bucket:'new-bucket', accessKeyId:'AKIA', secretAccessKey:'super-secret' });
  });
});

describe('secure webhooks', () => {
  const secret = 'whsec_test_secret_value';
  const body = JSON.stringify({ event:'order.created', id:'123' });
  it('signs and verifies the raw body with a timestamp', () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signatureFor(secret, timestamp, body);
    expect(signature).toBe(`t=${timestamp},v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`);
    expect(verifySignature(secret, signature, body)).toBe(true);
    expect(verifySignature(secret, signature, `${body} `)).toBe(false);
    expect(verifySignature('wrong', signature, body)).toBe(false);
    expect(verifySignature(secret, 'malformed', body)).toBe(false);
  });
  it('rejects non-HTTPS, credentialed, odd-port and private targets', async () => {
    await expect(assertPublicHttpsUrl('http://example.com/hook')).rejects.toThrow(/HTTPS/);
    await expect(assertPublicHttpsUrl('https://user:pass@example.com/hook')).rejects.toThrow(/credentials/);
    await expect(assertPublicHttpsUrl('https://example.com:8444/hook')).rejects.toThrow(/port/);
    await expect(assertPublicHttpsUrl('https://localhost/hook')).rejects.toThrow(/private/);
    await expect(assertPublicHttpsUrl('https://127.0.0.1/hook')).rejects.toThrow(/private|reserved/);
  });
  it('publishes a fixed allowlist of events', () => {
    expect(ALLOWED_EVENTS).toContain('order.created');
    expect(ALLOWED_EVENTS).toContain('backup.completed');
    expect(ALLOWED_EVENTS).not.toContain('*');
  });
});
