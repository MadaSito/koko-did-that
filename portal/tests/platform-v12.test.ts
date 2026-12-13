import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { nextBackupRun, prunePlan, retentionCutoff } from '../lib/backup-schedule';
import { STORAGE_PROVIDERS, mergeStorageConfig, publicStorageConfig, storageValidation } from '../lib/storage';
import { ALLOWED_EVENTS, assertPublicHttpsUrl, signatureFor, verifySignature } from '../lib/webhooks';
import { personName, storedPersonName } from '../lib/names';
import { businessDocumentPdf, documentFilename, type BusinessDocument } from '../lib/documents';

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

describe('three-part person names', () => {
  it('normalises first, last and preferred names', () => {
    expect(personName({ firstName:'  Layla ', lastName:' Al   Mansoori ', preferredName:' Lulu ' })).toEqual({
      firstName:'Layla', lastName:'Al Mansoori', preferredName:'Lulu', name:'Layla Al Mansoori', displayName:'Lulu',
    });
  });
  it('splits a legacy full name and defaults the greeting to the first name', () => {
    expect(personName({ name:'Amara Nneka Okafor' })).toMatchObject({ firstName:'Amara', lastName:'Nneka Okafor', preferredName:'', displayName:'Amara' });
    expect(personName({ firstName:'Maya', lastName:'Chen', preferredName:'' })?.displayName).toBe('Maya');
  });
  it('rejects incomplete names and strips control characters', () => {
    expect(personName({ firstName:'Only' })).toBeNull();
    expect(personName({ firstName:'A\u0000n\u001fna', lastName:'Smith' })).toMatchObject({ firstName:'A n na', lastName:'Smith' });
  });
  it('falls back safely for legacy rows without a usable last name', () => {
    expect(storedPersonName({ name:'Cher' })).toMatchObject({ name:'Cher', displayName:'Cher', firstName:'Cher', lastName:'' });
    expect(storedPersonName({})).toMatchObject({ name:'Client', displayName:'Client' });
  });
});

describe('branded quote and invoice documents', () => {
  const base: BusinessDocument = {
    kind:'quote', number:'KDT-Q-2026-000123', title:'Bridal styling · March wedding', status:'sent', currency:'AED',
    brand:{ businessName:'KOKO DID THAT', primaryColor:'#174F46', accentColor:'#D6A54A', secondaryColor:'#F5EBE0' },
    customerName:'Layla Al Mansoori', customerEmail:'layla@example.com', issuedAt:'2026-12-13T09:00:00Z',
    expiresAt:'2027-01-15T12:00:00Z', dueAt:null, paidAt:null, subtotalCents:420000, taxCents:21000,
    totalCents:441000, depositCents:110250, amountDueCents:441000,
    notes:'Includes a trial (and finishing) \\ travel. Café accents are folded safely.',
    items:Array.from({ length:18 }, (_, index) => ({ description:`Line ${index + 1} · bespoke styling and finishing`, quantity:1, unitPriceCents:10000, totalCents:10000 })),
    publicUrl:'https://portal.example.test/quote/token',
  };
  it('produces a valid multi-page A4 PDF with escaped text', () => {
    const pdf = businessDocumentPdf(base);
    const text = Buffer.from(pdf).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 595 842]');
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
    expect(text).toContain('KDT-Q-2026-000123');
    expect(text).toContain('Layla Al Mansoori');
    expect(text).toContain('Bridal Styling - March Wedding');
    expect(text).toContain('\\(and finishing\\)');
    expect(text).toContain('Cafe accents');
    expect(text).not.toContain('\u00b7');
  });
  it('renders a paid invoice with a zero balance and safe filename', () => {
    const pdf = businessDocumentPdf({ ...base, kind:'invoice', status:'paid', amountDueCents:0, paidAt:'2026-12-14T10:00:00Z' });
    const text = Buffer.from(pdf).toString('latin1');
    expect(text).toContain('BRANDED INVOICE');
    expect(text).toContain('Paid in full');
    expect(documentFilename('quote', 'KDT-Q-2026/000123')).toBe('KDT-Q-2026-000123.pdf');
    expect(documentFilename('invoice', '../../')).toBe('invoice.pdf');
  });
});
