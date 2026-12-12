import type { PoolClient } from 'pg';
import { ApiError } from './http';

export type CartLine = { id: string; quantity: number };
export type CatalogItem = { id: string; name: string; description: string; kind: string; priceCents: number; currency: string; active: boolean };
export type DiscountRow = { id: string; code: string; kind: 'fixed_cart'|'percentage'|'free'; value: number; minOrderCents: number; startsAt: string|null; endsAt: string|null; usageLimit: number|null; usageCount: number; active: boolean; note: string };
export type CartQuote = {
 items: { id: string; name: string; description: string; quantity: number; unitPriceCents: number; totalCents: number }[];
 subtotalCents: number; discountCents: number; taxCents: number; totalCents: number; depositCents: number;
 currency: string; checkoutMode: 'request'|'payment'|'deposit'; discount: { code: string; kind: string; label: string } | null;
};
export async function catalog(client: PoolClient, tenantId: string, activeOnly = true): Promise<CatalogItem[]> {
 const { rows } = await client.query(`SELECT id,name,description,kind,price_cents AS "priceCents",currency,active FROM aegis.catalog_items WHERE tenant_id=$1 ${activeOnly ? 'AND active=true' : ''} ORDER BY sort_order,name`, [tenantId]);
 return rows.map(r => ({ ...r, priceCents: Number(r.priceCents) }));
}
export async function checkoutSettings(client: PoolClient, tenantId: string) {
 const { rows } = await client.query('SELECT * FROM aegis.checkout_settings WHERE tenant_id=$1', [tenantId]);
 const r = rows[0];
 return r ? { ordersEnabled: r.orders_enabled, checkoutMode: r.checkout_mode as CartQuote['checkoutMode'], taxRate: Number(r.tax_rate), depositPercent: Number(r.deposit_percent), minOrderCents: Number(r.min_order_cents), successMessage: r.success_message, statuses: Array.isArray(r.statuses) ? r.statuses as string[] : [], customFields: Array.isArray(r.custom_fields) ? r.custom_fields as { key: string; label: string; type: string; required: boolean }[] : [] } : null;
}
export function discountLabel(discount: DiscountRow): string {
 if (discount.kind === 'percentage') return `${discount.value}% off`;
 if (discount.kind === 'free') return 'Complimentary cart';
 return 'Fixed cart price';
}
export function applyDiscount(subtotalCents: number, taxCents: number, discount: DiscountRow | null): number {
 if (!discount) return 0;
 if (discount.kind === 'free') return subtotalCents + taxCents;
 if (discount.kind === 'percentage') return Math.min(subtotalCents, Math.round(subtotalCents * Math.min(100, Math.max(0, discount.value)) / 100));
 const target = Math.max(0, Math.round(discount.value * 100));
 return Math.max(0, subtotalCents + taxCents - target);
}
export async function findDiscount(client: PoolClient, tenantId: string, code: string): Promise<DiscountRow | null> {
 const normalized = code.trim().toUpperCase();
 if (!/^[A-Z0-9_-]{3,40}$/.test(normalized)) return null;
 const { rows } = await client.query('SELECT * FROM aegis.discount_codes WHERE tenant_id=$1 AND upper(code)=upper($2)', [tenantId, normalized]);
 const r = rows[0]; if (!r) return null;
 return { id: r.id, code: r.code, kind: r.kind, value: Number(r.value), minOrderCents: Number(r.min_order_cents), startsAt: r.starts_at, endsAt: r.ends_at, usageLimit: r.usage_limit, usageCount: r.usage_count, active: r.active, note: r.note };
}
export function discountAvailable(discount: DiscountRow, subtotalCents: number, now = Date.now()): { ok: boolean; reason?: string } {
 if (!discount.active) return { ok: false, reason: 'This code is not active.' };
 if (discount.startsAt && Date.parse(discount.startsAt) > now) return { ok: false, reason: 'This code is not available yet.' };
 if (discount.endsAt && Date.parse(discount.endsAt) < now) return { ok: false, reason: 'This code has expired.' };
 if (discount.usageLimit !== null && discount.usageCount >= discount.usageLimit) return { ok: false, reason: 'This code has reached its usage limit.' };
 if (subtotalCents < discount.minOrderCents) return { ok: false, reason: 'The cart does not meet the minimum for this code.' };
 return { ok: true };
}
export async function quoteCart(client: PoolClient, tenantId: string, lines: CartLine[], code = ''): Promise<CartQuote> {
 const settings = await checkoutSettings(client, tenantId);
 if (!settings?.ordersEnabled) throw new ApiError(403, 'Online ordering is not available');
 if (!Array.isArray(lines) || !lines.length) throw new ApiError(400, 'Your cart is empty');
 if (lines.length > 50) throw new ApiError(400, 'Too many cart lines');
 const merged = new Map<string, number>();
 for (const line of lines) {
  if (!line || typeof line.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(line.id) || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) throw new ApiError(400, 'Invalid cart item');
  merged.set(line.id, (merged.get(line.id) ?? 0) + line.quantity);
 }
 const items = await catalog(client, tenantId);
 const selected = items.filter(item => merged.has(item.id));
 if (selected.length !== merged.size) throw new ApiError(400, 'One or more cart items are no longer available');
 const currency = selected[0]?.currency ?? 'AED';
 if (selected.some(item => item.currency !== currency)) throw new ApiError(400, 'Cart items must use one currency');
 const subtotalCents = selected.reduce((sum, item) => sum + item.priceCents * (merged.get(item.id) ?? 0), 0);
 if (subtotalCents < settings.minOrderCents) throw new ApiError(400, `Minimum order is ${currency} ${(settings.minOrderCents / 100).toFixed(2)}`);
 const taxCents = Math.round(subtotalCents * settings.taxRate / 100);
 let discount: DiscountRow | null = null;
 if (code.trim()) {
  discount = await findDiscount(client, tenantId, code);
  const available = discount ? discountAvailable(discount, subtotalCents) : { ok: false, reason: 'This code is not valid.' };
  if (!discount || !available.ok) throw new ApiError(400, available.reason ?? 'This code is not valid.');
 }
 const discountCents = applyDiscount(subtotalCents, taxCents, discount);
 const totalCents = Math.max(0, subtotalCents + taxCents - discountCents);
 const depositCents = settings.checkoutMode === 'deposit' ? Math.min(totalCents, Math.round(totalCents * settings.depositPercent / 100)) : 0;
 return {
  items: selected.map(item => ({ id: item.id, name: item.name, description: item.description, quantity: merged.get(item.id) ?? 0, unitPriceCents: item.priceCents, totalCents: item.priceCents * (merged.get(item.id) ?? 0) })),
  subtotalCents, discountCents, taxCents, totalCents, depositCents, currency, checkoutMode: settings.checkoutMode,
  discount: discount ? { code: discount.code, kind: discount.kind, label: discountLabel(discount) } : null,
 };
}
export function orderNumber(sequence: number, now = new Date()): string { return `KDT-O-${now.getUTCFullYear()}-${String(sequence).padStart(6, '0')}`; }
