'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock3, Download, LoaderCircle, LockKeyhole, Printer, ShieldCheck } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';

type Invoice = {
  id: string; number: string; status: string; currency: string; notes: string;
  subtotalCents: number; taxCents: number; totalCents: number;
  dueAt: string | null; issuedAt: string | null; paidAt: string | null; createdAt: string;
  customerName: string; businessName: string;
  items: { description: string; quantity: number; unitPriceCents: number; totalCents: number }[];
  providers: { stripe: boolean; ziina: boolean };
};

const money = (cents: number, currency: string) => {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); }
  catch { return `${currency} ${(cents / 100).toFixed(2)}`; }
};
const day = (value: string | null) => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—';

export function InvoiceView({ token }: { token: string }) {
  const { t } = useI18n();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [provider, setProvider] = useState<'stripe' | 'ziina' | ''>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/public/invoice?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'This invoice could not be loaded.'); return data.invoice as Invoice; })
      .then(data => {
        if (!active) return;
        setInvoice(data);
        if (data.providers.stripe) setProvider('stripe'); else if (data.providers.ziina) setProvider('ziina');
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'This invoice could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  async function pay() {
    if (!invoice || !provider) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/v1/public/invoice/pay?token=${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'This invoice could not be paid.');
      if (result.redirectUrl) { window.location.assign(result.redirectUrl); return; }
      if (result.paid) { setInvoice(current => current ? { ...current, status: 'paid' } : current); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'This invoice could not be paid.'); }
    finally { setBusy(false); }
  }

  const paid = invoice?.status === 'paid';
  const noProvider = Boolean(invoice && !invoice.providers.stripe && !invoice.providers.ziina);

  return <PublicShell narrow>
    <div className="kdt-breadcrumbs"><Link href="/">{t('myAccount')}</Link><span aria-hidden="true">/</span><span>{invoice ? invoice.number : 'Invoice'}</span></div>
    {loading ? <div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div> :
      error && !invoice ? <section className="kdt-public-card kdt-public-card-pad"><h1>Invoice unavailable</h1><p className="kdt-error" role="alert">{error}</p><p className="kdt-muted">This secure link may have expired or been replaced. Please contact the atelier for a fresh copy.</p><Link className="kdt-button" href="/account">{t('myAccount')}</Link></section> :
      invoice ? <article className="kdt-public-card kdt-quote">
        <header className="kdt-quote-head">
          <div><p className="kdt-public-kicker">Issued by {invoice.businessName}</p><h1>Invoice {invoice.number}</h1><p className="kdt-muted kdt-small">Prepared for {invoice.customerName || 'you'}</p></div>
          <div style={{ textAlign: 'end' }}><span className={`kdt-status ${paid ? 'confirmed' : invoice.status}`}>{paid ? 'Paid' : invoice.status}</span><p className="kdt-small kdt-muted" style={{ marginTop: 8 }}>Issued {day(invoice.issuedAt ?? invoice.createdAt)}</p>{invoice.dueAt && <p className="kdt-small kdt-muted"><Clock3 size={13} aria-hidden="true" /> Due {day(invoice.dueAt)}</p>}{paid && invoice.paidAt && <p className="kdt-small kdt-muted">Paid {day(invoice.paidAt)}</p>}</div>
        </header>
        {invoice.notes && <p className="kdt-muted" style={{ marginTop: 18, whiteSpace: 'pre-wrap' }}>{invoice.notes}</p>}
        <table className="kdt-quote-table" tabIndex={0}>
          <caption className="kdt-sr-only">Invoice line items</caption>
          <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit</th><th scope="col">Total</th></tr></thead>
          <tbody>{invoice.items.map((item, index) => <tr key={`${item.description}-${index}`}><td>{item.description}</td><td>{item.quantity}</td><td>{money(item.unitPriceCents, invoice.currency)}</td><td>{money(item.totalCents, invoice.currency)}</td></tr>)}</tbody>
        </table>
        <div className="kdt-quote-total">
          <div><span>{t('subtotal')}</span><span>{money(invoice.subtotalCents, invoice.currency)}</span></div>
          {invoice.taxCents > 0 && <div><span>{t('tax')}</span><span>{money(invoice.taxCents, invoice.currency)}</span></div>}
          <div className="grand"><span>{paid ? 'Total paid' : 'Amount due'}</span><strong>{money(invoice.totalCents, invoice.currency)}</strong></div>
        </div>
        {error && <p className="kdt-error" role="alert" style={{ marginTop: 18 }}>{error}</p>}
        <div className="kdt-wizard-actions" style={{ marginTop: 20 }}>
          <a className="kdt-button secondary" href={`/api/v1/public/invoice/pdf?token=${encodeURIComponent(token)}`}><Download size={16} aria-hidden="true" />Download PDF</a>
          <button type="button" className="kdt-button secondary" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print</button>
        </div>
        {paid ? <div className="kdt-success" role="status" style={{ marginTop: 20 }}><CheckCircle2 size={17} aria-hidden="true" /> This invoice is paid in full. A receipt has been emailed to you.</div> :
          <div style={{ marginTop: 24 }}>
            {noProvider ? <p className="kdt-error" role="alert">Online payment is not configured. Please contact the atelier to arrange payment.</p> :
              <fieldset className="kdt-fieldset"><legend>Payment method</legend><div className="kdt-form-row">
                {invoice.providers.stripe && <label className="kdt-choice"><input type="radio" name="invoice-provider" value="stripe" checked={provider === 'stripe'} onChange={() => setProvider('stripe')} />Card · Stripe</label>}
                {invoice.providers.ziina && <label className="kdt-choice"><input type="radio" name="invoice-provider" value="ziina" checked={provider === 'ziina'} onChange={() => setProvider('ziina')} />Ziina</label>}
              </div></fieldset>}
            <div className="kdt-wizard-actions"><button type="button" className="kdt-button" onClick={pay} disabled={busy || !provider || noProvider}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}{busy ? 'Opening secure checkout…' : `Pay ${money(invoice.totalCents, invoice.currency)}`}</button></div>
            <p className="kdt-small kdt-muted"><LockKeyhole size={13} aria-hidden="true" /> Payment is completed by the configured provider. Card details are never stored by this application.</p>
          </div>}
      </article> : null}
  </PublicShell>;
}
