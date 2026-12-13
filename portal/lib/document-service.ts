import type { PoolClient } from 'pg';
import { config } from './config';
import { database, transaction } from './db';
import { decryptValue, tokenHash } from './crypto';
import type { BusinessDocument, DocumentBrand, DocumentLine } from './documents';

type BrandRow = { name: string; primary_color: string; secondary_color: string; accent_color: string };

function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function brandFor(client: PoolClient, tenantId: string): Promise<DocumentBrand> {
  const row = (await client.query<BrandRow>('SELECT name,primary_color,secondary_color,accent_color FROM aegis.brand_settings WHERE tenant_id=$1', [tenantId])).rows[0];
  return {
    businessName: row?.name || 'KOKO DID THAT',
    primaryColor: row?.primary_color || '#174F46',
    secondaryColor: row?.secondary_color || '#ECEEE9',
    accentColor: row?.accent_color || '#D6A54A',
  };
}

function lines(rows: Array<Record<string, unknown>>): DocumentLine[] {
  return rows.map(row => ({
    description: String(row.description ?? ''),
    quantity: Number(row.quantity ?? 1),
    unitPriceCents: Number(row.unitPriceCents ?? 0),
    totalCents: Number(row.totalCents ?? 0),
  }));
}

export async function quoteDocumentForClient(client: PoolClient, tenantId: string, quoteId: string, publicUrl?: string): Promise<BusinessDocument | null> {
    const quote = (await client.query(`SELECT q.id,q.number,q.title,q.notes,q.status,q.currency,q.subtotal_cents AS "subtotalCents",q.tax_cents AS "taxCents",q.total_cents AS "totalCents",q.deposit_cents AS "depositCents",q.expires_at AS "expiresAt",q.created_at AS "createdAt",COALESCE(NULLIF(a.preferred_name,''),NULLIF(a.first_name,''),c.name,'Client') AS "customerName",COALESCE(c.email,'') AS "customerEmail" FROM aegis.quotes q LEFT JOIN aegis.customers c ON c.id=q.customer_id AND c.tenant_id=q.tenant_id LEFT JOIN aegis.customer_accounts a ON a.id=c.customer_account_id AND a.tenant_id=c.tenant_id WHERE q.id=$1 AND q.tenant_id=$2`, [quoteId, tenantId])).rows[0];
    if (!quote) return null;
    const items = (await client.query('SELECT description,quantity,unit_price_cents AS "unitPriceCents",total_cents AS "totalCents" FROM aegis.quote_items WHERE quote_id=$1 AND tenant_id=$2 ORDER BY sort_order', [quoteId, tenantId])).rows;
    return {
      kind: 'quote',
      number: String(quote.number),
      title: String(quote.title ?? ''),
      status: String(quote.status),
      currency: String(quote.currency),
      brand: await brandFor(client, tenantId),
      customerName: String(quote.customerName),
      customerEmail: String(quote.customerEmail),
      issuedAt: iso(quote.createdAt),
      expiresAt: iso(quote.expiresAt),
      dueAt: null,
      paidAt: null,
      subtotalCents: Number(quote.subtotalCents),
      taxCents: Number(quote.taxCents),
      totalCents: Number(quote.totalCents),
      depositCents: Number(quote.depositCents),
      amountDueCents: Number(quote.totalCents),
      notes: String(quote.notes ?? ''),
      items: lines(items),
      publicUrl,
    };
}

export async function quoteDocument(tenantId: string, quoteId: string, publicUrl?: string): Promise<BusinessDocument | null> {
  return transaction(tenantId, client => quoteDocumentForClient(client, tenantId, quoteId, publicUrl));
}

export async function invoiceDocumentForClient(client: PoolClient, tenantId: string, invoiceId: string, publicUrl?: string): Promise<BusinessDocument | null> {
    const invoice = (await client.query(`SELECT i.id,i.number,i.notes,i.status,i.currency,i.subtotal_cents AS "subtotalCents",i.tax_cents AS "taxCents",i.total_cents AS "totalCents",i.due_at AS "dueAt",i.issued_at AS "issuedAt",i.paid_at AS "paidAt",i.created_at AS "createdAt",COALESCE(NULLIF(q.title,''),'Professional services') AS "title",COALESCE(NULLIF(a.preferred_name,''),NULLIF(a.first_name,''),c.name,'Client') AS "customerName",COALESCE(c.email,'') AS "customerEmail" FROM aegis.invoices i LEFT JOIN aegis.customers c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id LEFT JOIN aegis.customer_accounts a ON a.id=c.customer_account_id AND a.tenant_id=c.tenant_id LEFT JOIN aegis.quotes q ON q.id=i.quote_id AND q.tenant_id=i.tenant_id WHERE i.id=$1 AND i.tenant_id=$2`, [invoiceId, tenantId])).rows[0];
    if (!invoice) return null;
    const items = (await client.query('SELECT description,quantity,unit_price_cents AS "unitPriceCents",total_cents AS "totalCents" FROM aegis.invoice_items WHERE invoice_id=$1 AND tenant_id=$2 ORDER BY sort_order', [invoiceId, tenantId])).rows;
    const paid = String(invoice.status) === 'paid';
    return {
      kind: 'invoice',
      number: String(invoice.number),
      title: String(invoice.title),
      status: String(invoice.status),
      currency: String(invoice.currency),
      brand: await brandFor(client, tenantId),
      customerName: String(invoice.customerName),
      customerEmail: String(invoice.customerEmail),
      issuedAt: iso(invoice.issuedAt) ?? iso(invoice.createdAt),
      expiresAt: null,
      dueAt: iso(invoice.dueAt),
      paidAt: iso(invoice.paidAt),
      subtotalCents: Number(invoice.subtotalCents),
      taxCents: Number(invoice.taxCents),
      totalCents: Number(invoice.totalCents),
      depositCents: 0,
      amountDueCents: paid ? 0 : Number(invoice.totalCents),
      notes: String(invoice.notes ?? ''),
      items: lines(items),
      publicUrl,
    };
}

export async function invoiceDocument(tenantId: string, invoiceId: string, publicUrl?: string): Promise<BusinessDocument | null> {
  return transaction(tenantId, client => invoiceDocumentForClient(client, tenantId, invoiceId, publicUrl));
}

/** Public lookups use the hashed token and return only the tenant and document id. */
export async function publicQuoteDocument(token: string): Promise<BusinessDocument | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const { rows } = await database().query('SELECT * FROM aegis.quote_scope($1)', [tokenHash(token)]);
  if (!rows[0]) return null;
  return quoteDocument(rows[0].tenant_id, rows[0].quote_id, `${config().origin}/quote/${token}`);
}

export async function publicInvoiceDocument(token: string): Promise<BusinessDocument | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const { rows } = await database().query('SELECT * FROM aegis.invoice_scope($1)', [tokenHash(token)]);
  if (!rows[0]) return null;
  return invoiceDocument(rows[0].tenant_id, rows[0].invoice_id, `${config().origin}/invoice/${token}`);
}

export function invoicePublicUrl(encryptedToken: string, invoiceId: string): string {
  if (!encryptedToken) return '';
  try {
    const token = decryptValue(encryptedToken, `invoice.public.token.${invoiceId}`);
    return token ? `${config().origin}/invoice/${token}` : '';
  } catch {
    return '';
  }
}
