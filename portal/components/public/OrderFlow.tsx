'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, LoaderCircle, Minus, Plus, ShieldCheck, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';
import { useCart } from '@/lib/cart';

type CatalogItem = { id: string; name: string; description: string; kind: string; priceCents: number; currency: string; categoryId?: string | null; imageUrl?: string };
type CatalogCategory = { id: string; name: string; slug: string; description: string; imageUrl: string };
type CustomField = { key: string; label: string; type: string; required: boolean };
type Config = {
  catalog: CatalogItem[];
  categories: CatalogCategory[];
  checkout: { ordersEnabled: boolean; checkoutMode: 'request'|'payment'|'deposit'; taxRate: number; depositPercent: number; minOrderCents: number; successMessage: string; customFields: CustomField[] } | null;
  payments: { stripe: boolean; ziina: boolean };
  initialized: boolean;
};
type CartQuote = {
  items: { id: string; name: string; description: string; quantity: number; unitPriceCents: number; totalCents: number }[];
  subtotalCents: number; discountCents: number; taxCents: number; totalCents: number; depositCents: number;
  currency: string; checkoutMode: 'request'|'payment'|'deposit'; discount: { code: string; kind: string; label: string } | null;
};
const money = (cents: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; } };

export function OrderFlow() {
 const { t } = useI18n();
 const cart = useCart();
 const [config, setConfig] = useState<Config | null>(null);
 const [loading, setLoading] = useState(true);
 const [quote, setQuote] = useState<CartQuote | null>(null);
 const [quoteLoading, setQuoteLoading] = useState(false);
 const [error, setError] = useState('');
 const [discountInput, setDiscountInput] = useState('');
 const [appliedCode, setAppliedCode] = useState('');
 const [discountError, setDiscountError] = useState('');
 const [details, setDetails] = useState({ name: '', email: '', phone: '', notes: '' });
 const [customValues, setCustomValues] = useState<Record<string, string>>({});
 const [provider, setProvider] = useState<'stripe'|'ziina'|''>('');
 const [busy, setBusy] = useState(false);
 const [placed, setPlaced] = useState<{ number: string; totalCents: number; currency: string; successMessage: string } | null>(null);

 const itemKey = useMemo(() => cart.items.map(item => `${item.id}:${item.quantity}`).join('|'), [cart.items]);

 useEffect(() => {
  let active = true;
  Promise.all([
   fetch('/api/v1/public/config', { cache: 'no-store' }).then(r => r.json()),
   fetch('/api/v1/customer/session', { cache: 'no-store' }).then(async r => r.ok ? r.json() : null).catch(() => null),
  ]).then(([data, session]) => {
   if (!active) return;
   setConfig(data);
   if (session?.customer) setDetails(d => ({ ...d, name: session.customer.name ?? '', email: session.customer.email ?? '' }));
   if (data?.payments?.stripe) setProvider('stripe'); else if (data?.payments?.ziina) setProvider('ziina');
  }).catch(() => { if (active) setError('The shop could not be loaded. Please refresh and try again.'); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 useEffect(() => {
  if (!itemKey) { setQuote(null); setQuoteLoading(false); return; }
  const controller = new AbortController();
  const load = async (code: string) => {
   const response = await fetch('/api/v1/public/cart/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: cart.items, discountCode: code }), signal: controller.signal });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Your cart could not be priced.');
   return result.cart as CartQuote;
  };
  setQuoteLoading(true); setError('');
  load(appliedCode).catch(async reason => {
   if (controller.signal.aborted) return;
   if (appliedCode) {
    setDiscountError(reason instanceof Error ? reason.message : 'This code could not be applied.');
    setAppliedCode('');
    try { const base = await load(''); if (!controller.signal.aborted) setQuote(base); } catch { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Your cart could not be priced.'); }
   } else setError(reason instanceof Error ? reason.message : 'Your cart could not be priced.');
  }).finally(() => { if (!controller.signal.aborted) setQuoteLoading(false); });
  return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [itemKey, appliedCode]);

 function applyCode(event: React.FormEvent) {
  event.preventDefault();
  const code = discountInput.trim().toUpperCase();
  setDiscountError('');
  if (!code) { setAppliedCode(''); return; }
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) { setDiscountError('Enter a valid discount code.'); return; }
  setAppliedCode(code);
 }

 function removeCode() { setAppliedCode(''); setDiscountInput(''); setDiscountError(''); }

 const catalogById = useMemo(() => new Map((config?.catalog ?? []).map(item => [item.id, item])), [config]);
 const catalogSections = useMemo(() => {
  const categories = config?.categories ?? [];
  const catalog = config?.catalog ?? [];
  const known = new Set(categories.map(category => category.id));
  const sections = categories.map(category => ({ id: category.id, name: category.name, description: category.description, imageUrl: category.imageUrl, items: catalog.filter(item => item.categoryId === category.id) })).filter(section => section.items.length);
  const uncategorized = catalog.filter(item => !item.categoryId || !known.has(item.categoryId));
  if (uncategorized.length) sections.push({ id: 'other', name: 'More from the atelier', description: '', imageUrl: '', items: uncategorized });
  return sections;
 }, [config]);
 const needsProvider = Boolean(quote && quote.totalCents > 0 && quote.checkoutMode !== 'request');
 const payNow = quote?.checkoutMode === 'deposit' ? quote.depositCents : quote?.totalCents ?? 0;
 const canSubmit = Boolean(quote && details.name.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) && (!needsProvider || provider) && (config?.checkout?.customFields ?? []).every(field => !field.required || customValues[field.key]?.trim()));

 async function placeOrder() {
  if (!quote || !canSubmit) return;
  setBusy(true); setError('');
  try {
   const response = await fetch('/api/v1/public/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: cart.items, discountCode: appliedCode, name: details.name, email: details.email, phone: details.phone, notes: details.notes, customFields: customValues, ...(needsProvider ? { provider } : {}) }),
   });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'The order could not be placed.');
   if (result.redirectUrl) { window.location.assign(result.redirectUrl); return; }
   cart.clear();
   setPlaced({ number: result.order.number, totalCents: result.order.totalCents, currency: result.order.currency, successMessage: config?.checkout?.successMessage ?? '' });
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'The order could not be placed.'); }
  finally { setBusy(false); }
 }

 if (placed) return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad kdt-order-success"><CheckCircle2 size={48} strokeWidth={1.2} aria-hidden="true" /><p className="kdt-public-kicker">Order {placed.number}</p><h1>{t('orderReceived')}</h1><p className="kdt-muted">{placed.successMessage || 'Thank you. The atelier has your order and will be in touch with the next steps.'}</p><p className="kdt-summary-total" style={{ justifyContent: 'center', gap: 14 }}><span>{t('total')}</span><strong>{money(placed.totalCents, placed.currency)}</strong></p><div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 18 }}><Link className="kdt-button" href="/account">{t('myAccount')}</Link><Link className="kdt-button secondary" href="/order">{t('orderNow')}</Link></div></section></PublicShell>;

 return <PublicShell>
  <div className="kdt-breadcrumbs"><Link href="/">{t('orderNow')}</Link><span aria-hidden="true">/</span><span>{t('checkout')}</span></div>
  <div className="kdt-public-hero" style={{ marginBottom: 24 }}><div><p className="kdt-public-kicker">The atelier shop</p><h1>{t('yourOrder')}</h1><p>Considered pieces and services, prepared by the house. Your cart is priced securely on our server before checkout.</p></div><div className="kdt-public-art"><img src="/brand/photography/craft-hands.webp" alt="Considered details in the KOKO DID THAT atelier" /><div className="kdt-public-art-caption">Made slowly. Chosen carefully.</div></div></div>
  {error && <div className="kdt-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
  {loading ? <div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div> : !config?.initialized || !config.checkout?.ordersEnabled ? <section className="kdt-public-card kdt-public-card-pad"><h2>Online ordering is not open yet.</h2><p className="kdt-muted">The atelier is preparing its shop. Please check back soon or <Link href="/book">book an appointment</Link>.</p></section> : <>
   <section className="kdt-public-section" aria-labelledby="catalog-heading"><h2 id="catalog-heading">{t('ourServices')}</h2>{config.catalog.length ? catalogSections.map(section => <div className="kdt-catalog-group" key={section.id}>{section.name !== 'More from the atelier' || section.description || section.imageUrl ? <div className="kdt-category-heading">{section.imageUrl && <img className="kdt-category-image" src={section.imageUrl} alt="" loading="lazy" />}<div><h3>{section.name}</h3>{section.description && <p>{section.description}</p>}</div></div> : null}<div className="kdt-public-grid">{section.items.map(item => <article className="kdt-service-card" key={item.id}>{item.imageUrl && <img className="kdt-service-image" src={item.imageUrl} alt="" loading="lazy" />}<p className="kdt-public-kicker">{item.kind}</p><h3>{item.name}</h3><p>{item.description}</p><div className="kdt-service-meta"><span>{money(item.priceCents, item.currency)}</span></div><button type="button" onClick={() => cart.add(item.id)} aria-label={`${t('orderNow')}: ${item.name}`}><Plus size={16} aria-hidden="true" />Add to cart</button></article>)}</div></div>) : <p className="kdt-muted">The collection is being prepared.</p>}</section>

   <div className="kdt-cart-layout" style={{ marginTop: 32 }}>
    <section className="kdt-public-card kdt-public-card-pad" aria-labelledby="cart-heading">
     <h2 id="cart-heading" style={{ marginTop: 0 }}>{t('yourOrder')}</h2>
     {!cart.items.length ? <div className="kdt-empty-cart"><ShoppingBag size={34} strokeWidth={1.2} aria-hidden="true" /><p>{t('emptyOrder')}</p><p className="kdt-small">Add a piece from the collection above to begin.</p></div> : <div>{cart.items.map(line => { const item = catalogById.get(line.id); if (!item) return null; return <div className="kdt-cart-line" key={line.id}><div><h3>{item.name}</h3><p>{money(item.priceCents, item.currency)} each</p><div className="kdt-cart-actions"><div className="kdt-qty" role="group" aria-label={`Quantity for ${item.name}`}><button type="button" onClick={() => cart.setQuantity(line.id, line.quantity - 1)} aria-label={`Decrease ${item.name}`}><Minus size={15} aria-hidden="true" /></button><span aria-live="polite">{line.quantity}</span><button type="button" onClick={() => cart.setQuantity(line.id, line.quantity + 1)} aria-label={`Increase ${item.name}`}><Plus size={15} aria-hidden="true" /></button></div><button type="button" className="kdt-link-button" onClick={() => cart.remove(line.id)}><Trash2 size={14} aria-hidden="true" />{t('remove')}</button></div></div><strong>{money(item.priceCents * line.quantity, item.currency)}</strong></div>; })}</div>}

     <form onSubmit={applyCode} className="kdt-discount" aria-label="Discount code"><label className="kdt-field"><span>{t('checkout')} code</span><div style={{ display: 'flex', gap: 8 }}><input value={discountInput} onChange={e => setDiscountInput(e.target.value.toUpperCase())} maxLength={40} autoComplete="off" placeholder="Enter code" aria-describedby={discountError ? 'discount-error' : undefined} /><button className="kdt-button secondary" type="submit"><Tag size={15} aria-hidden="true" />Apply</button></div></label>{discountError && <p className="kdt-error" id="discount-error" role="alert">{discountError}</p>}{quote?.discount && <p className="kdt-success" role="status">{quote.discount.code} · {quote.discount.label} <button type="button" className="kdt-link-button" onClick={removeCode}>Remove</button></p>}</form>
    </section>

    <aside className="kdt-public-card kdt-wizard-side" aria-labelledby="summary-heading">
     <h2 id="summary-heading" style={{ marginTop: 0 }}>{t('orderSummary')}</h2>
     {quoteLoading && !quote ? <div className="kdt-spinner" role="status"><LoaderCircle size={17} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div> : quote ? <>
      <ul className="kdt-summary-list">{quote.items.map(item => <li key={item.id}><span>{item.quantity} × {item.name}</span><strong>{money(item.totalCents, quote.currency)}</strong></li>)}</ul>
      <div className="kdt-quote-total" style={{ marginTop: 14 }}><div><span>{t('subtotal')}</span><span>{money(quote.subtotalCents, quote.currency)}</span></div>{quote.taxCents > 0 && <div><span>{t('tax')} ({config.checkout.taxRate}%)</span><span>{money(quote.taxCents, quote.currency)}</span></div>}{quote.discountCents > 0 && <div><span>Discount</span><span>−{money(quote.discountCents, quote.currency)}</span></div>}<div className="grand"><span>{t('total')}</span><strong>{money(quote.totalCents, quote.currency)}</strong></div>{quote.checkoutMode === 'deposit' && <div><span>Deposit due now ({config.checkout.depositPercent}%)</span><strong>{money(quote.depositCents, quote.currency)}</strong></div>}</div>
     </> : <p className="kdt-muted kdt-small">Your summary appears once an item is added.</p>}

     {quote && cart.items.length > 0 && <div className="kdt-checkout-form"><h2 style={{ marginTop: 24 }}>{t('checkout')}</h2><div className="kdt-form"><div className="kdt-form-row"><label className="kdt-field"><span>{t('fullName')}</span><input autoComplete="name" required minLength={2} maxLength={100} value={details.name} onChange={e => setDetails(d => ({ ...d, name: e.target.value }))} /></label><label className="kdt-field"><span>{t('email')}</span><input type="email" autoComplete="email" required maxLength={254} value={details.email} onChange={e => setDetails(d => ({ ...d, email: e.target.value }))} /></label></div><div className="kdt-form-row"><label className="kdt-field"><span>{t('phone')}</span><input type="tel" autoComplete="tel" maxLength={40} value={details.phone} onChange={e => setDetails(d => ({ ...d, phone: e.target.value }))} /></label><label className="kdt-field"><span>{t('notes')}</span><textarea maxLength={1000} value={details.notes} onChange={e => setDetails(d => ({ ...d, notes: e.target.value }))} placeholder="Anything the atelier should know?" /></label></div>
       {(config.checkout.customFields ?? []).map(field => <label className="kdt-field" key={field.key}><span>{field.label}{field.required ? ' *' : ''}</span>{field.type === 'textarea' ? <textarea required={field.required} maxLength={500} value={customValues[field.key] ?? ''} onChange={e => setCustomValues(v => ({ ...v, [field.key]: e.target.value }))} /> : <input type={['email','tel','number','date'].includes(field.type) ? field.type : 'text'} required={field.required} maxLength={500} value={customValues[field.key] ?? ''} onChange={e => setCustomValues(v => ({ ...v, [field.key]: e.target.value }))} />}</label>)}
       {needsProvider && <fieldset className="kdt-fieldset"><legend>Payment method</legend><div className="kdt-form-row">{config.payments.stripe && <label className="kdt-choice"><input type="radio" name="provider" value="stripe" checked={provider === 'stripe'} onChange={() => setProvider('stripe')} />Card · Stripe</label>}{config.payments.ziina && <label className="kdt-choice"><input type="radio" name="provider" value="ziina" checked={provider === 'ziina'} onChange={() => setProvider('ziina')} />Ziina</label>}{!config.payments.stripe && !config.payments.ziina && <p className="kdt-error" role="alert">Payment is required, but no provider is configured. Please contact the atelier.</p>}</div></fieldset>}
       <button type="button" className="kdt-button" onClick={placeOrder} disabled={busy || !canSubmit}>{busy ? <LoaderCircle size={17} className="kdt-spin" aria-hidden="true" /> : <ShieldCheck size={17} aria-hidden="true" />}{busy ? 'Placing order…' : quote.checkoutMode === 'request' ? 'Request order' : quote.totalCents === 0 ? 'Place complimentary order' : quote.checkoutMode === 'deposit' ? `Pay ${money(quote.depositCents, quote.currency)} deposit` : `Pay ${money(payNow, quote.currency)}`}</button>
       <p className="kdt-small kdt-muted"><ShieldCheck size={14} aria-hidden="true" /> Secure checkout. Prices are verified on our server; card details never touch this site.</p>
      </div></div>}
    </aside>
   </div>
  </>}
 </PublicShell>;
}
