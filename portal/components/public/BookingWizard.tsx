'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Clock3, LoaderCircle, ShieldCheck } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';

type Service = { id: string; name: string; description: string; duration: number; priceCents: number; currency: string; depositRequired: boolean; depositCents: number };
type BookingConfig = { services: Service[]; booking: { enabled: boolean; interval: number; timezone: string; depositRequired: boolean } | null; payments: { stripe: boolean; ziina: boolean }; initialized: boolean; brand: { name: string } };
type Slot = { start: string; end: string; label: string };
type Availability = { enabled: boolean; timezone: string; slots: Slot[] };
const money = (cents: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; } };
const day = (date: Date) => date.toISOString().slice(0, 10);

export function BookingWizard() {
 const { t } = useI18n();
 const [config, setConfig] = useState<BookingConfig | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [step, setStep] = useState(1);
 const [service, setService] = useState<Service | null>(null);
 const [date, setDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); return day(d); });
 const [slots, setSlots] = useState<Slot[]>([]);
 const [slotsLoading, setSlotsLoading] = useState(false);
 const [slot, setSlot] = useState<Slot | null>(null);
 const [details, setDetails] = useState({ name: '', email: '', phone: '', notes: '' });
 const [provider, setProvider] = useState<'stripe'|'ziina'|''>('');
 const [busy, setBusy] = useState(false);
 const [confirmed, setConfirmed] = useState<{ id: string; startsAt: string; serviceName: string; depositCents: number; currency: string; redirectUrl?: string } | null>(null);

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
  }).catch(() => { if (active) setError('The booking page could not be loaded. Please refresh and try again.'); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 useEffect(() => {
  if (!service || !date) return;
  let active = true;
  setSlotsLoading(true); setSlot(null); setError('');
  fetch(`/api/v1/public/availability?serviceId=${encodeURIComponent(service.id)}&date=${encodeURIComponent(date)}`, { cache: 'no-store' })
   .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error ?? 'Availability could not be loaded.'); return data as Availability; })
   .then(data => { if (active) setSlots(Array.isArray(data.slots) ? data.slots : []); })
   .catch(reason => { if (active) { setError(reason instanceof Error ? reason.message : 'Availability could not be loaded.'); setSlots([]); } })
   .finally(() => { if (active) setSlotsLoading(false); });
  return () => { active = false; };
 }, [service, date]);

 const maxDate = useMemo(() => { const d = new Date(); d.setDate(d.getDate() + 120); return day(d); }, []);
 const minDate = day(new Date());
 const total = service ? money(service.priceCents, service.currency) : '';
 const deposit = service?.depositCents ? money(service.depositCents, service.currency) : '';

 async function submit() {
  if (!service || !slot) return;
  setBusy(true); setError('');
  try {
   const response = await fetch('/api/v1/public/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serviceId: service.id, startsAt: slot.start, name: details.name, email: details.email, phone: details.phone, notes: details.notes, ...(service.depositCents > 0 && provider ? { provider } : {}) }) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'The booking could not be completed.');
   if (result.redirectUrl) { window.location.assign(result.redirectUrl); return; }
   setConfirmed(result.appointment);
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'The booking could not be completed.'); }
  finally { setBusy(false); }
 }

 if (confirmed) return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad kdt-order-success"><CheckCircle2 size={46} strokeWidth={1.2} aria-hidden="true" /><h1>{t('bookingConfirmed')}</h1><p className="kdt-muted">{confirmed.serviceName} · {new Date(confirmed.startsAt).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}</p>{confirmed.depositCents > 0 && <p className="kdt-small kdt-muted">A deposit of {money(confirmed.depositCents, confirmed.currency)} is pending confirmation. You will receive a receipt once payment is complete.</p>}<div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 18 }}><Link className="kdt-button" href="/account">{t('myAccount')}</Link><Link className="kdt-button secondary" href="/book">{t('bookAppointment')}</Link></div></section></PublicShell>;

 return <PublicShell>
  <div className="kdt-breadcrumbs"><Link href="/">{t('bookAppointment')}</Link><span aria-hidden="true">/</span><span>{service ? service.name : 'Choose a service'}</span></div>
  <div className="kdt-public-hero" style={{ marginBottom: 24 }}><div><p className="kdt-public-kicker">Private appointments</p><h1>{t('bookAppointment')}</h1><p>Choose a service and an open time. Only availability is shown publicly — never client information.</p></div><div className="kdt-public-art"><img src="/brand/photography/atelier-interior.webp" alt="The KOKO DID THAT atelier interior" /><div className="kdt-public-art-caption">Considered care, quietly held.</div></div></div>
  {error && <div className="kdt-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
  {loading ? <div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div> : !config?.initialized ? <section className="kdt-public-card kdt-public-card-pad"><h2>Booking is not open yet.</h2><p className="kdt-muted">The atelier has not completed setup. Please check back soon.</p></section> : !config.services.length ? <section className="kdt-public-card kdt-public-card-pad"><h2>No services are available yet.</h2><p className="kdt-muted">The atelier will publish its service menu soon.</p></section> : <div className="kdt-wizard">
   <section className="kdt-public-card kdt-wizard-main" aria-labelledby="booking-step-title">
    <div className="kdt-steps" aria-hidden="true">{[1,2,3,4,5].map(n => <span key={n} className={n <= step ? 'active' : ''} />)}</div>
    <p className="kdt-public-kicker">Step {step} of 5</p>
    {step === 1 && <><h2 className="kdt-step-title" id="booking-step-title">{t('chooseService')}</h2><p className="kdt-step-copy">Every service includes a consultation and a plan shaped around you.</p><div className="kdt-choice-list" role="radiogroup" aria-label={t('chooseService')}>{config.services.map(item => <button type="button" key={item.id} className={`kdt-choice ${service?.id === item.id ? 'selected' : ''}`} aria-pressed={service?.id === item.id} onClick={() => { setService(item); setStep(2); }}><span><strong>{item.name}</strong><small>{item.description}</small></span><span style={{ textAlign: 'end', flex: 'none' }}><span className="kdt-price">{money(item.priceCents, item.currency)}</span><small style={{ display: 'block' }}>{item.duration} min</small></span></button>)}</div></>}
    {step === 2 && <><h2 className="kdt-step-title" id="booking-step-title">{t('chooseDate')}</h2><p className="kdt-step-copy">Availability is shown in the atelier’s local time ({config.booking?.timezone ?? 'Asia/Dubai'}).</p><label className="kdt-field" style={{ maxWidth: 320 }}><span>{t('date')}</span><input type="date" min={minDate} max={maxDate} value={date} onChange={e => setDate(e.target.value)} /></label><div className="kdt-wizard-actions"><button type="button" className="kdt-button secondary" onClick={() => setStep(1)}><ArrowLeft size={16} aria-hidden="true" />{t('back')}</button><button type="button" className="kdt-button" onClick={() => setStep(3)} disabled={!date}>{t('chooseTime')}<ArrowRight size={16} aria-hidden="true" /></button></div></>}
    {step === 3 && <><h2 className="kdt-step-title" id="booking-step-title">{t('chooseTime')}</h2><p className="kdt-step-copy">{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · {service?.name}</p>{slotsLoading ? <div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div> : slots.length ? <div className="kdt-slot-grid" role="group" aria-label={t('availableTimes')}>{slots.map(item => <button type="button" key={item.start} className={`kdt-slot ${slot?.start === item.start ? 'selected' : ''}`} aria-pressed={slot?.start === item.start} onClick={() => setSlot(item)}>{item.label}</button>)}</div> : <div className="kdt-empty-cart"><Clock3 size={26} aria-hidden="true" /><p>{t('noAvailability')}</p><p className="kdt-small">Try another date or contact the atelier.</p></div>}<div className="kdt-wizard-actions"><button type="button" className="kdt-button secondary" onClick={() => setStep(2)}><ArrowLeft size={16} aria-hidden="true" />{t('back')}</button><button type="button" className="kdt-button" onClick={() => setStep(4)} disabled={!slot}>{t('continue')}<ArrowRight size={16} aria-hidden="true" /></button></div></>}
    {step === 4 && <><h2 className="kdt-step-title" id="booking-step-title">{t('yourDetails')}</h2><p className="kdt-step-copy">We use these details only to manage your appointment and receipt.</p><div className="kdt-form"><div className="kdt-form-row"><label className="kdt-field"><span>{t('fullName')}</span><input autoComplete="name" required minLength={2} maxLength={100} value={details.name} onChange={e => setDetails(d => ({ ...d, name: e.target.value }))} /></label><label className="kdt-field"><span>{t('email')}</span><input type="email" autoComplete="email" required maxLength={254} value={details.email} onChange={e => setDetails(d => ({ ...d, email: e.target.value }))} /></label></div><div className="kdt-form-row"><label className="kdt-field"><span>{t('phone')}</span><input type="tel" autoComplete="tel" maxLength={40} value={details.phone} onChange={e => setDetails(d => ({ ...d, phone: e.target.value }))} /></label><label className="kdt-field"><span>Notes (optional)</span><textarea maxLength={1000} value={details.notes} onChange={e => setDetails(d => ({ ...d, notes: e.target.value }))} placeholder="Anything the atelier should know before your visit?" /></label></div></div><div className="kdt-wizard-actions"><button type="button" className="kdt-button secondary" onClick={() => setStep(3)}><ArrowLeft size={16} aria-hidden="true" />{t('back')}</button><button type="button" className="kdt-button" onClick={() => setStep(5)} disabled={!details.name || !details.email}>{t('review')}<ArrowRight size={16} aria-hidden="true" /></button></div></>}
    {step === 5 && <><h2 className="kdt-step-title" id="booking-step-title">{t('review')}</h2><p className="kdt-step-copy">Check the details below, then confirm your appointment.</p><ul className="kdt-summary-list"><li><span>{t('ourServices')}</span><strong>{service?.name}</strong></li><li><span>{t('date')}</span><strong>{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'full' })}</strong></li><li><span>{t('time')}</span><strong>{slot?.label}</strong></li><li><span>{t('duration')}</span><strong>{service?.duration} min</strong></li><li><span>{t('email')}</span><strong>{details.email}</strong></li><li><span>{t('total')}</span><strong>{total}</strong></li>{service?.depositCents ? <li><span>{t('payDeposit')}</span><strong>{deposit}</strong></li> : null}</ul>{service?.depositCents ? <div style={{ marginTop: 16 }}><p className="kdt-small"><ShieldCheck size={15} aria-hidden="true" /> {t('depositRequired')}</p><div className="kdt-form-row" role="radiogroup" aria-label="Payment provider">{config.payments.stripe && <label className="kdt-choice"><input type="radio" name="provider" value="stripe" checked={provider === 'stripe'} onChange={() => setProvider('stripe')} /> Pay with card (Stripe)</label>}{config.payments.ziina && <label className="kdt-choice"><input type="radio" name="provider" value="ziina" checked={provider === 'ziina'} onChange={() => setProvider('ziina')} /> Pay with Ziina</label>}{!config.payments.stripe && !config.payments.ziina && <div className="kdt-error" role="alert">A deposit is required, but no payment provider is configured. Please contact the atelier.</div>}</div></div> : null}<div className="kdt-wizard-actions"><button type="button" className="kdt-button secondary" onClick={() => setStep(4)}><ArrowLeft size={16} aria-hidden="true" />{t('back')}</button><button type="button" className="kdt-button" onClick={submit} disabled={busy || (Boolean(service?.depositCents) && !provider)}>{busy ? <LoaderCircle size={17} className="kdt-spin" aria-hidden="true" /> : <CalendarDays size={17} aria-hidden="true" />}{busy ? 'Confirming…' : service?.depositCents ? t('payDeposit') : t('confirmBooking')}</button></div></>}
   </section>
   <aside className="kdt-public-card kdt-wizard-side" aria-label="Booking summary"><p className="kdt-public-kicker">Your appointment</p><ul className="kdt-summary-list"><li><span>{t('ourServices')}</span><strong>{service?.name ?? 'Not selected'}</strong></li><li><span>{t('date')}</span><strong>{date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</strong></li><li><span>{t('time')}</span><strong>{slot?.label ?? '—'}</strong></li><li><span>{t('duration')}</span><strong>{service ? `${service.duration} min` : '—'}</strong></li></ul><div className="kdt-summary-total"><span>{t('total')}</span><strong>{total || '—'}</strong></div>{service?.depositCents ? <p className="kdt-small kdt-muted" style={{ marginTop: 10 }}>{t('payDeposit')}: {deposit}</p> : null}<p className="kdt-small kdt-muted" style={{ marginTop: 14 }}>{t('availabilityNote')}</p></aside>
  </div>}
 </PublicShell>;
}
