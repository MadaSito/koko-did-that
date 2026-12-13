'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock3, Download, LoaderCircle, Printer, ShieldCheck } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';

type Quote = {
  id: string; number: string; title: string; notes: string; status: string; currency: string;
  subtotalCents: number; taxCents: number; totalCents: number; depositCents: number;
  expiresAt: string | null; createdAt: string; customerName: string; businessName: string;
  items: { description: string; quantity: number; unitPriceCents: number; totalCents: number }[];
  providers: { stripe: boolean; ziina: boolean };
};
const money = (cents: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; } };

export function QuoteView({ token }: { token: string }) {
 const { t } = useI18n();
 const [quote, setQuote] = useState<Quote | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [provider, setProvider] = useState<'stripe'|'ziina'|''>('');
 const [busy, setBusy] = useState(false);
 const [accepted, setAccepted] = useState(false);

 useEffect(() => {
  let active = true;
  fetch(`/api/v1/public/quote?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
   .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'This quote could not be loaded.'); return data.quote as Quote; })
   .then(data => { if (!active) return; setQuote(data); setAccepted(data.status === 'accepted'); if (data.providers.stripe) setProvider('stripe'); else if (data.providers.ziina) setProvider('ziina'); })
   .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'This quote could not be loaded.'); })
   .finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, [token]);

 async function accept() {
  if (!quote) return;
  setBusy(true); setError('');
  try {
   const response = await fetch(`/api/v1/public/quote/accept?token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(quote.depositCents > 0 && provider ? { provider } : {}) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'This quote could not be accepted.');
   if (result.redirectUrl) { window.location.assign(result.redirectUrl); return; }
   setAccepted(true);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'This quote could not be accepted.'); }
  finally { setBusy(false); }
 }

 const expired = Boolean(quote?.expiresAt && new Date(quote.expiresAt).getTime() < Date.now());
 const needsProvider = Boolean(quote && quote.depositCents > 0);

 return <PublicShell narrow>
  <div className="kdt-breadcrumbs"><Link href="/">{t('myAccount')}</Link><span aria-hidden="true">/</span><span>{quote ? quote.number : 'Quote'}</span></div>
  {loading ? <div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div> : error && !quote ? <section className="kdt-public-card kdt-public-card-pad"><h1>Quote unavailable</h1><p className="kdt-error" role="alert">{error}</p><p className="kdt-muted">The link may have expired or been replaced. Please contact the atelier for a fresh copy.</p><Link className="kdt-button" href="/account">{t('myAccount')}</Link></section> : quote ? <article className="kdt-public-card kdt-quote">
   <header className="kdt-quote-head"><div><p className="kdt-public-kicker">Prepared for {quote.customerName || 'you'}</p><h1>{quote.title || `Quote ${quote.number}`}</h1><p className="kdt-muted kdt-small">{quote.businessName} · {quote.number}</p></div><div style={{ textAlign: 'end' }}><span className={`kdt-status ${accepted ? 'confirmed' : quote.status}`}>{accepted ? 'Accepted' : quote.status}</span><p className="kdt-small kdt-muted" style={{ marginTop: 8 }}>Issued {new Date(quote.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>{quote.expiresAt && <p className="kdt-small kdt-muted"><Clock3 size={13} aria-hidden="true" /> Valid until {new Date(quote.expiresAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>}</div></header>
   {quote.notes && <p className="kdt-muted" style={{ marginTop: 18, whiteSpace: 'pre-wrap' }}>{quote.notes}</p>}
   <table className="kdt-quote-table" tabIndex={0}><caption className="kdt-sr-only">Quote line items</caption><thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit</th><th scope="col">Total</th></tr></thead><tbody>{quote.items.map((item, index) => <tr key={`${item.description}-${index}`}><td>{item.description}</td><td>{item.quantity}</td><td>{money(item.unitPriceCents, quote.currency)}</td><td>{money(item.totalCents, quote.currency)}</td></tr>)}</tbody></table>
   <div className="kdt-quote-total"><div><span>{t('subtotal')}</span><span>{money(quote.subtotalCents, quote.currency)}</span></div>{quote.taxCents > 0 && <div><span>{t('tax')}</span><span>{money(quote.taxCents, quote.currency)}</span></div>}<div className="grand"><span>{t('total')}</span><strong>{money(quote.totalCents, quote.currency)}</strong></div>{quote.depositCents > 0 && <div><span>Deposit to accept</span><strong>{money(quote.depositCents, quote.currency)}</strong></div>}</div>
   {error && <p className="kdt-error" role="alert" style={{ marginTop: 18 }}>{error}</p>}
   <div className="kdt-wizard-actions" style={{ marginTop: 20 }}><a className="kdt-button secondary" href={`/api/v1/public/quote/pdf?token=${encodeURIComponent(token)}`}><Download size={16} aria-hidden="true" />Download PDF</a><button type="button" className="kdt-button secondary" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print</button></div>
   {accepted ? <div className="kdt-success" role="status" style={{ marginTop: 20 }}><CheckCircle2 size={17} aria-hidden="true" /> This quote has been accepted. The atelier will confirm the next steps by email.</div> : expired ? <div className="kdt-error" role="alert" style={{ marginTop: 20 }}>This quote has expired. Please contact the atelier to request a new one.</div> : <div style={{ marginTop: 24 }}>
     {needsProvider && <fieldset className="kdt-fieldset"><legend>Payment method for the deposit</legend><div className="kdt-form-row">{quote.providers.stripe && <label className="kdt-choice"><input type="radio" name="quote-provider" value="stripe" checked={provider === 'stripe'} onChange={() => setProvider('stripe')} />Card · Stripe</label>}{quote.providers.ziina && <label className="kdt-choice"><input type="radio" name="quote-provider" value="ziina" checked={provider === 'ziina'} onChange={() => setProvider('ziina')} />Ziina</label>}{!quote.providers.stripe && !quote.providers.ziina && <p className="kdt-error" role="alert">A deposit is required, but no payment provider is configured. Please contact the atelier.</p>}</div></fieldset>}
     <div className="kdt-wizard-actions"><button type="button" className="kdt-button" onClick={accept} disabled={busy || (needsProvider && !provider)}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}{busy ? 'Accepting…' : needsProvider ? `Accept and pay ${money(quote.depositCents, quote.currency)}` : 'Accept quote'}</button></div>
     <p className="kdt-small kdt-muted">Accepting confirms the scope and price above. {needsProvider ? 'The deposit is applied to your final balance.' : 'No payment is due at this step.'}</p>
   </div>}
  </article> : null}
 </PublicShell>;
}
