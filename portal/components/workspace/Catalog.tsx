'use client';
import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, LoaderCircle, Package, Pencil, Plus, Search, Tags, Trash2, X } from 'lucide-react';
import { Badge, Empty, Field, Modal, Panel, errorMessage, money } from './shared';
import type { WorkspaceContext } from './shared';
import type { CatalogCategory, CatalogItem } from '@/lib/growth-types';

const blankCategory = (): CatalogCategory => ({ id: '', name: '', slug: '', description: '', imageKey: '', imageUrl: '', sortOrder: 0, active: true });
const blankItem = (currency = 'AED'): CatalogItem => ({ id: '', name: '', description: '', kind: 'product', priceCents: 0, currency, active: true, sortOrder: 0, categoryId: null, slug: '', imageKey: '', imageUrl: '', sku: '' });
const currencyLabel = (cents: number, code: string) => { try { return new Intl.NumberFormat(undefined,{ style:'currency',currency:code || 'AED' }).format(cents/100); } catch { return `${code} ${(cents/100).toFixed(2)}`; } };

function ImageUpload({ value, onChange, label, request }: { value: string; onChange: (url: string, key: string) => void; label: string; request: WorkspaceContext['request'] }) {
 const input = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
 async function choose(file: File | undefined) {
  if (!file) return; setError('');
  if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) { setError('Choose a JPEG, PNG, WebP or GIF image.'); return; }
  if (file.size > 3_500_000) { setError('Images must be 3.5 MB or smaller.'); return; }
  setBusy(true);
  try {
   const data = await new Promise<string>((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('The image could not be read.')); reader.readAsDataURL(file); });
   const result = await request('/api/v1/admin',{ method:'POST', body:JSON.stringify({ action:'media.upload', data:{ filename:file.name, contentType:file.type, data } }) }) as { url?: string; key?: string };
   if (!result?.url) throw new Error('The image could not be uploaded.');
   onChange(result.url, String(result.key ?? ''));
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'The image could not be uploaded.'); }
  finally { setBusy(false); if (input.current) input.current.value = ''; }
 }
 return <div className="af-image-field"><span className="af-field-label">{label}</span><div className="af-image-drop">{value ? <img src={value} alt={`${label} preview`} /> : <span><ImagePlus size={26} aria-hidden="true" /><small>JPEG, PNG, WebP or GIF · up to 3.5 MB</small></span>}<div className="af-image-actions"><input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => choose(e.target.files?.[0])} aria-label={label} hidden /><button type="button" className="af-button" onClick={() => input.current?.click()} disabled={busy}>{busy ? <LoaderCircle className="af-spin" size={15} aria-hidden="true" /> : <ImagePlus size={15} aria-hidden="true" />}{value ? 'Replace image' : 'Upload image'}</button>{value && <button type="button" className="af-text-button" onClick={() => onChange('','')}><X size={14} aria-hidden="true" />Remove</button>}</div></div>{error && <p className="af-field-error" role="alert">{error}</p>}</div>;
}

export function CatalogView({ ctx }: { ctx: WorkspaceContext }) {
 const g = ctx.data.growth;
 const [tab, setTab] = useState<'categories'|'items'>('items');
 const [query, setQuery] = useState(''); const [categoryFilter, setCategoryFilter] = useState('all');
 const [category, setCategory] = useState<CatalogCategory | null>(null); const [item, setItem] = useState<CatalogItem | null>(null);
 const [busy, setBusy] = useState(false); const [error, setError] = useState('');
 const categories = g.categories ?? [], catalog = g.catalog ?? [];
 const filtered = useMemo(() => catalog.filter(entry => (categoryFilter === 'all' || entry.categoryId === categoryFilter) && (!query.trim() || `${entry.name} ${entry.description} ${entry.sku}`.toLowerCase().includes(query.trim().toLowerCase()))), [catalog, categoryFilter, query]);
 const categoryName = (id: string | null) => categories.find(c => c.id === id)?.name ?? 'Uncategorised';

 async function saveCategory(event: React.FormEvent) {
  event.preventDefault(); if (!category) return; setBusy(true); setError('');
  try {
   if (ctx.demo) { ctx.notify('Demo workspace — category changes are preview only.'); setCategory(null); return; }
   const result = await ctx.request('/api/v1/admin',{ method:'POST', body:JSON.stringify({ action:'category.save', data:{ ...(category.id ? { id:category.id } : {}), name:category.name, slug:category.slug, description:category.description, imageUrl:category.imageUrl, imageKey:category.imageKey, sortOrder:Number(category.sortOrder), active:category.active } }) });
   if (!result) throw new Error('The category could not be saved.');
   await ctx.refresh(); ctx.notify(category.id ? 'Category updated.' : 'Category created.'); setCategory(null);
  } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
 }
 async function removeCategory(entry: CatalogCategory) {
  if (!window.confirm(`Delete the category “${entry.name}”? Products must be moved first.`)) return;
  setBusy(true); try { await ctx.request('/api/v1/admin',{ method:'POST', body:JSON.stringify({ action:'category.delete', data:{ id:entry.id } }) }); await ctx.refresh(); ctx.notify('Category removed.'); } catch (reason) { ctx.notify(errorMessage(reason), true); } finally { setBusy(false); }
 }
 async function saveItem(event: React.FormEvent) {
  event.preventDefault(); if (!item) return; setBusy(true); setError('');
  try {
   if (ctx.demo) { ctx.notify('Demo workspace — catalog changes are preview only.'); setItem(null); return; }
   const result = await ctx.request('/api/v1/admin',{ method:'POST', body:JSON.stringify({ action:'catalog.save', data:{ ...(item.id ? { id:item.id } : {}), name:item.name, description:item.description, kind:item.kind, priceCents:Math.round(Number(item.priceCents)), currency:item.currency, active:item.active, sortOrder:Number(item.sortOrder), categoryId:item.categoryId || null, slug:item.slug, imageUrl:item.imageUrl, imageKey:item.imageKey, sku:item.sku } }) });
   if (!result) throw new Error('The item could not be saved.');
   await ctx.refresh(); ctx.notify(item.id ? 'Catalog item updated.' : 'Catalog item created.'); setItem(null);
  } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
 }
 async function removeItem(entry: CatalogItem) {
  if (!window.confirm(`Remove “${entry.name}” from the catalog?`)) return;
  setBusy(true); try { await ctx.request('/api/v1/admin',{ method:'POST', body:JSON.stringify({ action:'catalog.delete', data:{ id:entry.id } }) }); await ctx.refresh(); ctx.notify('Catalog item removed.'); } catch (reason) { ctx.notify(errorMessage(reason), true); } finally { setBusy(false); }
 }

 return <>
  <div className="af-mini-stats"><div><span>Categories</span><strong>{categories.length}</strong></div><div><span>Products</span><strong>{catalog.filter(entry => entry.kind === 'product').length}</strong></div><div><span>Services</span><strong>{catalog.filter(entry => entry.kind === 'service').length}</strong></div><div><span>With imagery</span><strong>{catalog.filter(entry => entry.imageUrl).length + categories.filter(entry => entry.imageUrl).length}</strong></div></div>
  <Panel className="af-catalog-panel" title="Catalog" description="Create the categories clients browse, then shape each product or service with its own image, story and price." action={<div className="af-row-actions"><button className="af-button" onClick={() => { setTab('categories'); setCategory(blankCategory()); }}><Tags size={16} aria-hidden="true" />New category</button><button className="af-button primary" onClick={() => { setItem(blankItem(g.checkout ? 'AED' : 'AED')); }}><Plus size={16} aria-hidden="true" />New item</button></div>}>
   <div className="af-tabs" role="tablist" aria-label="Catalog section"><button type="button" role="tab" aria-selected={tab==='items'} className={tab==='items'?'active':''} onClick={() => setTab('items')}>Products & services</button><button type="button" role="tab" aria-selected={tab==='categories'} className={tab==='categories'?'active':''} onClick={() => setTab('categories')}>Categories</button></div>
   {tab === 'items' && <>
    <div className="af-toolbar af-catalog-toolbar"><label className="af-search"><Search size={16} aria-hidden="true" /><span className="af-sr-only">Search catalog</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, description or SKU" /></label><select aria-label="Filter by category" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="all">All categories</option>{categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}<option value="">Uncategorised</option></select><span className="af-muted af-small">{filtered.length} shown</span></div>
    {filtered.length ? <div className="af-catalog-grid">{filtered.map(entry => <article className="af-catalog-card" key={entry.id}>{entry.imageUrl ? <img src={entry.imageUrl} alt="" loading="lazy" /> : <div className="af-catalog-placeholder"><Package size={28} aria-hidden="true" /></div>}<div className="af-catalog-card-body"><div className="af-catalog-card-top"><Badge>{entry.kind}</Badge><Badge>{entry.active ? 'Live' : 'Hidden'}</Badge></div><h3>{entry.name}</h3><p>{entry.description || 'No description yet.'}</p><div className="af-catalog-meta"><span>{categoryName(entry.categoryId)}</span><strong>{currencyLabel(entry.priceCents,entry.currency)}</strong></div><div className="af-row-actions"><button className="af-button" onClick={() => setItem({ ...entry })}><Pencil size={15} aria-hidden="true" />Edit</button><button className="af-icon-button" onClick={() => removeItem(entry)} disabled={busy} aria-label={`Delete ${entry.name}`}><Trash2 size={16} /></button></div></div></article>)}</div> : <Empty title="Nothing in this view">Add a product or service, or change the category filter.</Empty>}
   </>}
   {tab === 'categories' && <>
    <div className="af-toolbar"><span className="af-muted">Categories group the public shop and give each collection its own image and story.</span><button className="af-button primary" onClick={() => setCategory(blankCategory())}><Plus size={16} aria-hidden="true" />Add category</button></div>
    {categories.length ? <div className="af-category-grid">{categories.map(entry => <article className="af-category-card" key={entry.id}>{entry.imageUrl ? <img src={entry.imageUrl} alt="" loading="lazy" /> : <div className="af-category-placeholder"><Tags size={26} aria-hidden="true" /></div>}<div><div className="af-catalog-card-top"><Badge>{entry.active ? 'Live' : 'Hidden'}</Badge><span className="af-muted af-small">{entry.itemCount ?? 0} items</span></div><h3>{entry.name}</h3><p>{entry.description || 'No description yet.'}</p><div className="af-row-actions"><button className="af-button" onClick={() => setCategory({ ...entry })}><Pencil size={15} aria-hidden="true" />Edit</button><button className="af-icon-button" onClick={() => removeCategory(entry)} disabled={busy} aria-label={`Delete ${entry.name}`}><Trash2 size={16} /></button></div></div></article>)}</div> : <Empty title="No categories yet">Create a category such as Hair, Bridal or Care to organise the shop.</Empty>}
   </>}
  </Panel>
  <div className="af-inline-note"><ShieldIcon /><span>Catalog changes publish immediately to the public shop. Images are validated server-side, stored tenant-scoped, and served with immutable caching and strict content headers. Descriptions and product names are used as accessible image text.</span></div>

  <Modal open={!!category} onOpenChange={open => !open && setCategory(null)} title={category?.id ? 'Edit category' : 'New category'} description="Give the collection a clear name, a short story and a distinctive image." wide>
   {category && <form className="af-form" onSubmit={saveCategory}>
    {error && <div className="af-form-error" role="alert">{error}</div>}
    <div className="af-form-row"><Field label="Category name"><input required minLength={2} maxLength={100} value={category.name} onChange={e => setCategory(c => c ? { ...c, name:e.target.value } : c) } placeholder="Bridal" /></Field><Field label="URL slug" hint="Leave blank to generate from the name."><input maxLength={80} value={category.slug} onChange={e => setCategory(c => c ? { ...c, slug:e.target.value } : c) } placeholder="bridal" /></Field></div>
    <Field label="Description"><textarea rows={3} maxLength={1000} value={category.description} onChange={e => setCategory(c => c ? { ...c, description:e.target.value } : c) } placeholder="Private consultations, trials and wedding-day artistry." /></Field>
    <ImageUpload request={ctx.request} label="Category image" value={category.imageUrl} onChange={(url,key) => setCategory(c => c ? { ...c, imageUrl:url, imageKey:key } : c)} />
    <div className="af-form-row"><Field label="Display order"><input type="number" min={0} max={999} value={category.sortOrder} onChange={e => setCategory(c => c ? { ...c, sortOrder:Number(e.target.value) } : c) } /></Field><label className="af-check"><input type="checkbox" checked={category.active} onChange={e => setCategory(c => c ? { ...c, active:e.target.checked } : c) } /><span>Visible in the public shop</span></label></div>
    <div className="af-dialog-actions"><button type="button" className="af-button" onClick={() => setCategory(null)}>Cancel</button><button className="af-button primary" disabled={busy}>{busy ? <LoaderCircle className="af-spin" size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}Save category</button></div>
   </form>}
  </Modal>

  <Modal open={!!item} onOpenChange={open => !open && setItem(null)} title={item?.id ? 'Edit catalog item' : 'New catalog item'} description="Products and services share one secure catalog, with category, image and description." wide>
   {item && <form className="af-form" onSubmit={saveItem}>
    {error && <div className="af-form-error" role="alert">{error}</div>}
    <div className="af-form-row"><Field label="Name"><input required minLength={2} maxLength={160} value={item.name} onChange={e => setItem(i => i ? { ...i, name:e.target.value } : i) } /></Field><Field label="Type"><select value={item.kind} onChange={e => setItem(i => i ? { ...i, kind:e.target.value } : i) }><option value="product">Product</option><option value="service">Service</option><option value="custom">Custom</option></select></Field></div>
    <div className="af-form-row"><Field label="Category"><select value={item.categoryId ?? ''} onChange={e => setItem(i => i ? { ...i, categoryId:e.target.value || null } : i) }><option value="">Uncategorised</option>{categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field><Field label="SKU or reference"><input maxLength={80} value={item.sku} onChange={e => setItem(i => i ? { ...i, sku:e.target.value } : i) } placeholder="Optional internal reference" /></Field></div>
    <Field label="Description"><textarea rows={4} maxLength={1000} value={item.description} onChange={e => setItem(i => i ? { ...i, description:e.target.value } : i) } placeholder="What is included, how it feels, and who it is for." /></Field>
    <ImageUpload request={ctx.request} label="Product image" value={item.imageUrl} onChange={(url,key) => setItem(i => i ? { ...i, imageUrl:url, imageKey:key } : i)} />
    <div className="af-form-row"><Field label={`Price (${item.currency})`}><input type="number" min={0} step="0.01" value={(item.priceCents/100).toFixed(2)} onChange={e => setItem(i => i ? { ...i, priceCents:Math.round(Number(e.target.value)*100) } : i) } /></Field><Field label="Currency"><input maxLength={3} pattern="[A-Z]{3}" value={item.currency} onChange={e => setItem(i => i ? { ...i, currency:e.target.value.toUpperCase() } : i) } /></Field></div>
    <div className="af-form-row"><Field label="Display order"><input type="number" min={0} max={999} value={item.sortOrder} onChange={e => setItem(i => i ? { ...i, sortOrder:Number(e.target.value) } : i) } /></Field><Field label="URL slug" hint="Leave blank to generate from the name."><input maxLength={80} value={item.slug} onChange={e => setItem(i => i ? { ...i, slug:e.target.value } : i) } /></Field></div>
    <label className="af-check"><input type="checkbox" checked={item.active} onChange={e => setItem(i => i ? { ...i, active:e.target.checked } : i) } /><span>Visible in the public shop</span></label>
    <div className="af-dialog-actions"><button type="button" className="af-button" onClick={() => setItem(null)}>Cancel</button><button className="af-button primary" disabled={busy}>{busy ? <LoaderCircle className="af-spin" size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}Save item</button></div>
   </form>}
  </Modal>
 </>;
}
function ShieldIcon() { return <CheckCircle2 size={18} aria-hidden="true" />; }
