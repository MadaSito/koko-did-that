import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { locales, localeMeta, translate, translationCoverage, translationKeys } from '../lib/i18n';
import { STANDARD_INTERVALS, dayBounds, depositCents, generateSlots, minutesToTime, overlaps, timeToMinutes, zonedDateTime } from '../lib/availability';
import { applyDiscount, discountAvailable, orderNumber, type DiscountRow } from '../lib/commerce';
import { verifyStripeSignature, verifyZiinaSignature, ziinaIpAllowed, receiptFilename } from '../lib/payments';
import { BACKUP_VERSION, decryptBackup, type BackupPayload } from '../lib/backup';
import { encryptArchive, sha256Hex } from '../lib/crypto';
import { receiptPdf, type ReceiptData } from '../lib/receipt';
import { defaultTemplates, escapeHtml, renderTemplate, validEmail } from '../lib/email';

const discount = (overrides: Partial<DiscountRow> = {}): DiscountRow => ({
  id: 'discount-1', code: 'WELCOME10', kind: 'percentage', value: 10, minOrderCents: 0,
  startsAt: null, endsAt: null, usageLimit: null, usageCount: 0, active: true, note: '', ...overrides,
});

describe('localization', () => {
  it('ships all 15 requested locales with right-to-left metadata', () => {
    expect(locales.map(locale => locale.code)).toEqual(['en', 'ar', 'fr', 'es', 'pt', 'hi', 'zh', 'fa', 'tl', 'ru', 'nl', 'de', 'pl', 'it', 'tr']);
    expect(localeMeta('ar').dir).toBe('rtl');
    expect(localeMeta('fa').dir).toBe('rtl');
    expect(localeMeta('en').dir).toBe('ltr');
    expect(localeMeta('unknown').code).toBe('en');
  });

  it('has a complete dictionary for every locale', () => {
    expect(translationKeys.length).toBeGreaterThan(60);
    for (const locale of locales) expect(translationCoverage(locale.code), locale.code).toBe(100);
  });

  it('interpolates variables and falls back safely', () => {
    expect(translate('en', 'welcomeBack')).toBeTruthy();
    expect(translate('en', 'noAppointments')).not.toBe(translate('fr', 'noAppointments'));
    expect(translate('not-a-locale', 'welcomeBack')).toBe(translate('en', 'welcomeBack'));
    expect(translate('en', 'signInSubtitle', { name: 'Ada' })).toBe(translate('en', 'signInSubtitle'));
  });
});

describe('availability', () => {
  it('parses and formats minutes safely', () => {
    expect(timeToMinutes('09:30')).toBe(570);
    expect(timeToMinutes('24:00')).toBeNaN();
    expect(timeToMinutes('9:30')).toBeNaN();
    expect(minutesToTime(570)).toBe('09:30');
    expect(minutesToTime(0)).toBe('00:00');
  });

  it('generates standard and custom slots without overrunning the window', () => {
    expect(STANDARD_INTERVALS).toEqual([10, 15, 30, 60, 90, 120, 180]);
    expect(generateSlots({ startTime: '09:00', endTime: '10:00' }, 30, 30)).toEqual([
      { start: '09:00', end: '09:30' }, { start: '09:30', end: '10:00' },
    ]);
    expect(generateSlots({ startTime: '09:00', endTime: '10:00' }, 20, 45)).toEqual([
      { start: '09:00', end: '09:45' }, { start: '09:20', end: '10:05' },
    ].slice(0, 1));
    expect(generateSlots({ startTime: '09:00', endTime: '09:30' }, 30, 60)).toEqual([]);
    expect(generateSlots({ startTime: '10:00', endTime: '09:00' }, 30, 30)).toEqual([]);
    expect(generateSlots({ startTime: 'bad', endTime: '10:00' }, 30, 30)).toEqual([]);
  });

  it('converts a wall-clock time in a fixed-offset zone', () => {
    const value = zonedDateTime('2026-03-15', '09:30', 'Asia/Dubai');
    expect(value.toISOString()).toBe('2026-03-15T05:30:00.000Z');
    const bounds = dayBounds('2026-03-15', 'Asia/Dubai');
    expect(bounds.start.toISOString()).toBe('2026-03-14T20:00:00.000Z');
    expect(bounds.end.toISOString()).toBe('2026-03-15T20:00:00.000Z');
    expect(Number.isNaN(zonedDateTime('15-03-2026', '09:30', 'Asia/Dubai').getTime())).toBe(true);
  });

  it('detects overlapping intervals at the boundary', () => {
    expect(overlaps(0, 10, 5, 15)).toBe(true);
    expect(overlaps(0, 10, 10, 20)).toBe(false);
    expect(overlaps(10, 20, 0, 10)).toBe(false);
  });

  it('calculates deposits in cents and never exceeds the service price', () => {
    expect(depositCents(20_000, true, 'percentage', 25)).toBe(5_000);
    expect(depositCents(20_000, true, 'fixed', 75)).toBe(7_500);
    expect(depositCents(20_000, false, 'percentage', 25)).toBe(0);
    expect(depositCents(0, true, 'percentage', 25)).toBe(0);
    expect(depositCents(1_000, true, 'percentage', 150)).toBe(1_000);
    expect(depositCents(1_000, true, 'fixed', -5)).toBe(0);
  });
});

describe('cart discounts', () => {
  it('applies percentage, fixed-cart and complimentary discounts', () => {
    expect(applyDiscount(10_000, 500, discount({ kind: 'percentage', value: 10 }))).toBe(1_000);
    expect(applyDiscount(10_000, 500, discount({ kind: 'fixed_cart', value: 60 }))).toBe(4_500);
    expect(applyDiscount(10_000, 500, discount({ kind: 'fixed_cart', value: 500 }))).toBe(0);
    expect(applyDiscount(10_000, 500, discount({ kind: 'free' }))).toBe(10_500);
    expect(applyDiscount(10_000, 500, null)).toBe(0);
    expect(applyDiscount(10_000, 0, discount({ kind: 'percentage', value: 150 }))).toBe(10_000);
  });

  it('enforces active state, availability windows, usage and minimum order', () => {
    const now = Date.parse('2026-06-15T12:00:00Z');
    expect(discountAvailable(discount(), 10_000, now)).toEqual({ ok: true });
    expect(discountAvailable(discount({ active: false }), 10_000, now)).toMatchObject({ ok: false });
    expect(discountAvailable(discount({ startsAt: '2026-07-01T00:00:00Z' }), 10_000, now)).toMatchObject({ ok: false });
    expect(discountAvailable(discount({ endsAt: '2026-06-01T00:00:00Z' }), 10_000, now)).toMatchObject({ ok: false });
    expect(discountAvailable(discount({ usageLimit: 2, usageCount: 2 }), 10_000, now)).toMatchObject({ ok: false });
    expect(discountAvailable(discount({ minOrderCents: 20_000 }), 10_000, now)).toMatchObject({ ok: false });
  });

  it('formats sequential order numbers in UTC', () => {
    expect(orderNumber(7, new Date('2026-01-02T23:00:00Z'))).toBe('KDT-O-2026-000007');
    expect(orderNumber(123456)).toMatch(/^KDT-O-\d{4}-123456$/);
  });
});

describe('payment webhook signatures', () => {
  const secret = 'whsec_test_secret';
  const payload = '{"id":"evt_1","amount":1000}';
  const now = 1_800_000_000;

  it('accepts a valid Stripe signature and rejects tampering or stale timestamps', () => {
    const signature = createHmac('sha256', secret).update(`${now}.${payload}`).digest('hex');
    expect(verifyStripeSignature(payload, `t=${now},v1=${signature}`, secret, now)).toBe(true);
    expect(verifyStripeSignature(payload, `t=${now},v1=${signature}`, secret, now + 300)).toBe(true);
    expect(verifyStripeSignature(payload, `t=${now},v1=${signature}`, secret, now + 301)).toBe(false);
    expect(verifyStripeSignature(`${payload}x`, `t=${now},v1=${signature}`, secret, now)).toBe(false);
    expect(verifyStripeSignature(payload, `t=${now},v1=deadbeef`, secret, now)).toBe(false);
    expect(verifyStripeSignature(payload, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(payload, `t=${now},v1=${signature}`, '', now)).toBe(false);
  });

  it('accepts a valid Ziina signature and validates the allowlist format', () => {
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    expect(verifyZiinaSignature(payload, signature, secret)).toBe(true);
    expect(verifyZiinaSignature(payload, signature.toUpperCase(), secret)).toBe(true);
    expect(verifyZiinaSignature(`${payload} `, signature, secret)).toBe(false);
    expect(verifyZiinaSignature(payload, 'not-a-signature', secret)).toBe(false);
    expect(verifyZiinaSignature(payload, signature, '')).toBe(false);
    expect(ziinaIpAllowed('3.29.184.186')).toBe(true);
    expect(ziinaIpAllowed('::ffff:3.29.184.186')).toBe(true);
    expect(ziinaIpAllowed('203.0.113.5')).toBe(false);
  });

  it('sanitizes receipt filenames', () => {
    expect(receiptFilename('KDT-R-2026/0001')).toBe('KDT-R-20260001.pdf');
    expect(receiptFilename('../../etc/passwd')).toBe('etcpasswd.pdf');
  });
});

describe('encrypted backups', () => {
  const passphrase = 'correct horse battery staple';
  const payload: BackupPayload = {
    format: 'kdt-portal-backup', version: BACKUP_VERSION, exportedAt: '2026-06-15T12:00:00.000Z',
    tenantId: 'tenant-1', data: { customer_accounts: [], quotes: [] }, counts: { customer_accounts: 0, quotes: 0 },
  };
  const envelope = () => {
    const json = JSON.stringify(payload);
    return { format: 'kdt-encrypted-backup', version: BACKUP_VERSION, checksum: sha256Hex(json), archive: encryptArchive(json, passphrase) };
  };

  it('round-trips a backup envelope', () => {
    const result = decryptBackup(envelope(), passphrase);
    expect(result.tenantId).toBe('tenant-1');
    expect(result.data.quotes).toEqual([]);
  });

  it('rejects a wrong passphrase, altered checksum and unsupported version', () => {
    expect(() => decryptBackup(envelope(), 'this is the wrong passphrase')).toThrow(/passphrase/i);
    const altered = envelope();
    altered.checksum = '0'.repeat(64);
    expect(() => decryptBackup(altered, passphrase)).toThrow(/checksum/i);
    const unsupported = envelope();
    unsupported.version = '0.1';
    expect(() => decryptBackup(unsupported, passphrase)).toThrow(/unsupported/i);
    expect(() => decryptBackup(null, passphrase)).toThrow(/invalid/i);
  });

  it('requires a 12-character passphrase for new archives', () => {
    expect(() => encryptArchive('{}', 'short')).toThrow(/12-256/);
  });
});

describe('receipts', () => {
  const data: ReceiptData = {
    businessName: 'KOKO DID THAT', receiptNumber: 'KDT-R-2026-000001', paidAt: '15 Jun 2026',
    customerName: 'Ada Lovelace', customerEmail: 'ada@example.com', description: 'Bridal styling',
    amount: '1,250.00', currency: 'AED', provider: 'stripe', paymentReference: 'pi_123',
  };

  it('produces a complete PDF document', () => {
    const pdf = receiptPdf(data);
    const text = Buffer.from(pdf).toString('latin1');
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('PAYMENT RECEIPT');
    expect(text).toContain('KDT-R-2026-000001');
    expect(text).toContain('Bridal styling');
    expect(text).toContain('%%EOF');
  });

  it('escapes PDF syntax characters in customer input', () => {
    const text = Buffer.from(receiptPdf({ ...data, customerName: 'Ada (Lovelace) \\ Co' })).toString('latin1');
    expect(text).toContain('Ada \\(Lovelace\\) \\\\ Co');
  });
});

describe('email rendering', () => {
  it('validates practical addresses without accepting whitespace or double @', () => {
    expect(validEmail('ada@example.com')).toBe(true);
    expect(validEmail('ada+quotes@example.co.uk')).toBe(true);
    expect(validEmail('ada@example')).toBe(false);
    expect(validEmail('ada @example.com')).toBe(false);
    expect(validEmail('ada@@example.com')).toBe(false);
    expect(validEmail(`${'a'.repeat(250)}@example.com`)).toBe(false);
  });

  it('escapes variables in HTML templates and preserves text templates', () => {
    expect(escapeHtml(`<script>alert("x")</script>`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(renderTemplate('Hello {{ customer_name }}', { customer_name: 'Ada' })).toBe('Hello Ada');
    expect(renderTemplate('Hello {{ customer_name }}', { customer_name: '<Ada>' }, true)).toBe('Hello &lt;Ada&gt;');
    expect(renderTemplate('Hello {{ missing }}', {})).toBe('Hello ');
    expect(renderTemplate('Hello {{ customer_name }}', { customer_name: null })).toBe('Hello ');
  });

  it('ships the expected transactional templates', () => {
    const templates = defaultTemplates('KOKO DID THAT');
    const keys = templates.map(template => template.key);
    expect(keys).toEqual(expect.arrayContaining(['customer_welcome', 'quote_sent', 'booking_confirmation', 'payment_receipt']));
    for (const template of templates) {
      expect(template.subject.length).toBeGreaterThan(3);
      expect(template.html).toContain('{{');
      expect(template.text.length).toBeGreaterThan(10);
    }
  });
});
