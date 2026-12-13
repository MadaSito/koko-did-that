'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, CalendarDays, Download, FileText, LoaderCircle, LogOut, Mail, ReceiptText, ShieldCheck, UserRound } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { useI18n } from '@/components/i18n/LocaleProvider';

type Account = { id: string; name: string; firstName: string; lastName: string; preferredName: string; displayName: string; email: string; phone: string; verified: boolean; createdAt: string };
type Appointment = { id: string; serviceName: string; startsAt: string; endsAt: string; status: string; paymentStatus: string; depositCents: number; notes: string };
type Quote = { id: string; number: string; title: string; status: string; currency: string; totalCents: number; depositCents: number; expiresAt: string | null; createdAt: string; items: { description: string; quantity: number; unitPriceCents: number; totalCents: number }[] };
type Payment = { id: string; provider: string; status: string; amountCents: number; currency: string; receiptNumber: string | null; paidAt: string | null; createdAt: string };
type Announcement = { id: string; title: string; body: string; createdAt: string };
type Dashboard = { account: Account; appointments: Appointment[]; quotes: Quote[]; payments: Payment[]; announcements: Announcement[] };
type Tab = 'overview'|'appointments'|'quotes'|'payments'|'announcements'|'profile';
const money = (cents: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; } };
const when = (value: string) => { try { return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return value; } };

export function Account() {
 const { t } = useI18n();
 const [state, setState] = useState<'loading'|'anonymous'|'ready'|'error'>('loading');
 const [dashboard, setDashboard] = useState<Dashboard | null>(null);
 const [csrf, setCsrf] = useState('');
 const [tab, setTab] = useState<Tab>('overview');
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [busy, setBusy] = useState(false);
 const [profile, setProfile] = useState({ firstName: '', lastName: '', preferredName: '', phone: '' });
 const panelHeading = useRef<HTMLHeadingElement>(null);

 async function load() {
  const session = await fetch('/api/v1/customer/session', { cache: 'no-store' });
  if (session.status === 401) { setState('anonymous'); return; }
  const sessionData = await session.json();
  if (!session.ok) { setError(typeof sessionData.error === 'string' ? sessionData.error : 'Your session could not be loaded.'); setState('error'); return; }
  setCsrf(sessionData.csrfToken ?? '');
  const response = await fetch('/api/v1/customer/dashboard', { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) { setError(typeof data.error === 'string' ? data.error : 'Your account could not be loaded.'); setState('error'); return; }
  setDashboard(data); setProfile({ firstName: data.account.firstName ?? '', lastName: data.account.lastName ?? '', preferredName: data.account.preferredName ?? '', phone: data.account.phone ?? '' }); setState('ready');
 }

 useEffect(() => { load().catch(() => { setError('Your account could not be loaded. Please try again.'); setState('error'); }); }, []);
 useEffect(() => { if (state === 'ready') panelHeading.current?.focus(); }, [tab, state]);

 async function signOut() {
  setBusy(true);
  try { await fetch('/api/v1/customer/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-KDT-customer-csrf': csrf }, body: '{}' }); window.location.assign('/login'); }
  finally { setBusy(false); }
 }

 async function saveProfile(event: React.FormEvent) {
  event.preventDefault(); setBusy(true); setError(''); setNotice('');
  try {
   const response = await fetch('/api/v1/customer/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-KDT-customer-csrf': csrf }, body: JSON.stringify(profile) });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Your profile could not be saved.');
   setNotice('Your profile has been updated.'); await load();
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'Your profile could not be saved.'); }
  finally { setBusy(false); }
 }

 async function emailReceipt(paymentId: string) {
  setBusy(true); setError(''); setNotice('');
  try {
   const response = await fetch(`/api/v1/customer/receipts/${paymentId}/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-KDT-customer-csrf': csrf }, body: '{}' });
   const result = await response.json();
   if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'The receipt could not be emailed.');
   setNotice('A copy of your receipt has been sent to your email address.');
  } catch (reason) { setError(reason instanceof Error ? reason.message : 'The receipt could not be emailed.'); }
  finally { setBusy(false); }
 }

 if (state === 'loading') return <PublicShell narrow><div className="kdt-spinner" role="status"><LoaderCircle size={18} className="kdt-spin" aria-hidden="true" /> {t('loading')}</div></PublicShell>;
 if (state === 'anonymous') return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad kdt-order-success"><UserRound size={42} strokeWidth={1.2} aria-hidden="true" /><h1>{t('myAccount')}</h1><p className="kdt-muted">Sign in to see your appointments, quotes, payments and receipts.</p><div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 }}><Link className="kdt-button" href="/signin?next=/account">{t('signIn')}</Link><Link className="kdt-button secondary" href="/signup">{t('createAccount')}</Link></div></section></PublicShell>;
 if (state === 'error' || !dashboard) return <PublicShell narrow><section className="kdt-public-card kdt-public-card-pad"><h1>{t('myAccount')}</h1><p className="kdt-error" role="alert">{error || 'Your account could not be loaded.'}</p><button type="button" className="kdt-button" onClick={() => { setState('loading'); load().catch(() => setState('error')); }}>Try again</button></section></PublicShell>;

 const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <ShieldCheck size={16} aria-hidden="true" /> },
  { id: 'appointments', label: t('appointments'), icon: <CalendarDays size={16} aria-hidden="true" /> },
  { id: 'quotes', label: t('quotes'), icon: <FileText size={16} aria-hidden="true" /> },
  { id: 'payments', label: t('payments'), icon: <ReceiptText size={16} aria-hidden="true" /> },
  { id: 'announcements', label: t('announcements'), icon: <Bell size={16} aria-hidden="true" /> },
  { id: 'profile', label: t('profile'), icon: <UserRound size={16} aria-hidden="true" /> },
 ];

 return <PublicShell>
  <div className="kdt-account-header"><div><p className="kdt-public-kicker">Client account</p><h1>Good to see you, {dashboard.account.displayName || dashboard.account.firstName || dashboard.account.name.split(' ')[0]}.</h1><p className="kdt-muted">{dashboard.account.email}{dashboard.account.verified ? ' · Verified' : ' · Email not yet verified'}</p></div><button type="button" className="kdt-button secondary" onClick={signOut} disabled={busy}><LogOut size={15} aria-hidden="true" />{t('signOut')}</button></div>
  {notice && <div className="kdt-success" role="status" style={{ marginBottom: 14 }}>{notice}</div>}
  {error && <div className="kdt-error" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
  <div className="kdt-account-shell">
   <nav className="kdt-public-card kdt-account-nav" aria-label="Account sections" role="tablist" aria-orientation="vertical">
    {tabs.map(item => <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} aria-selected={tab === item.id} aria-controls={`panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.icon}{item.label}</button>)}
   </nav>
   <section className="kdt-public-card kdt-account-panel" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0}>
    <h2 ref={panelHeading} tabIndex={-1}>{tabs.find(item => item.id === tab)?.label}</h2>

    {tab === 'overview' && <div className="kdt-account-list">
     {dashboard.announcements.length > 0 && <article className="kdt-announcement"><p className="kdt-public-kicker">From the atelier</p><h3>{dashboard.announcements[0].title}</h3><p>{dashboard.announcements[0].body}</p><p className="kdt-small kdt-muted">{when(dashboard.announcements[0].createdAt)}</p></article>}
     <div className="kdt-stat-grid"><div className="kdt-stat"><strong>{dashboard.appointments.filter(a => a.status !== 'cancelled').length}</strong><span>Appointments</span></div><div className="kdt-stat"><strong>{dashboard.quotes.filter(q => q.status !== 'accepted').length}</strong><span>Open quotes</span></div><div className="kdt-stat"><strong>{dashboard.payments.filter(p => p.status === 'completed').length}</strong><span>Receipts</span></div></div>
     <h3>Next appointment</h3>
     {dashboard.appointments.length ? <div className="kdt-account-item"><div><h3>{dashboard.appointments[0].serviceName}</h3><p>{when(dashboard.appointments[0].startsAt)}</p></div><span className={`kdt-status ${dashboard.appointments[0].status}`}>{dashboard.appointments[0].status}</span></div> : <p className="kdt-muted">{t('noAppointments')} <Link href="/book">{t('bookAppointment')}</Link></p>}
     <div className="kdt-wizard-actions" style={{ justifyContent: 'flex-start' }}><Link className="kdt-button" href="/book"><CalendarDays size={15} aria-hidden="true" />{t('bookAppointment')}</Link><Link className="kdt-button secondary" href="/order">{t('orderNow')}</Link></div>
    </div>}

    {tab === 'appointments' && <div className="kdt-account-list">{dashboard.appointments.length ? dashboard.appointments.map(item => <article className="kdt-account-item" key={item.id}><div><h3>{item.serviceName}</h3><p>{when(item.startsAt)}</p>{item.notes && <p className="kdt-small">{item.notes}</p>}</div><div style={{ textAlign: 'end' }}><span className={`kdt-status ${item.status}`}>{item.status}</span><p className="kdt-small kdt-muted" style={{ marginTop: 6 }}>Payment: {item.paymentStatus.replace('_', ' ')}</p></div></article>) : <p className="kdt-muted">{t('noAppointments')}</p>}<Link className="kdt-button" href="/book" style={{ justifySelf: 'start' }}>{t('bookAppointment')}</Link></div>}

    {tab === 'quotes' && <div className="kdt-account-list">{dashboard.quotes.length ? dashboard.quotes.map(item => <article className="kdt-account-item" key={item.id}><div><h3>{item.title || `Quote ${item.number}`}</h3><p>{item.number} · {item.items.length} line{item.items.length === 1 ? '' : 's'} · {money(item.totalCents, item.currency)}</p>{item.expiresAt && <p className="kdt-small kdt-muted">Valid until {new Date(item.expiresAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>}</div><span className={`kdt-status ${item.status}`}>{item.status}</span></article>) : <p className="kdt-muted">{t('noQuotes')}</p>}</div>}

    {tab === 'payments' && <div className="kdt-account-list">{dashboard.payments.length ? dashboard.payments.map(item => <article className="kdt-account-item" key={item.id}><div><h3>{money(item.amountCents, item.currency)} <span className={`kdt-status ${item.status}`}>{item.status}</span></h3><p>{item.provider === 'stripe' ? 'Card · Stripe' : 'Ziina'} · {when(item.paidAt ?? item.createdAt)}{item.receiptNumber ? ` · ${item.receiptNumber}` : ''}</p></div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>{item.status === 'completed' && <><a className="kdt-button secondary" href={`/api/v1/customer/receipts/${item.id}`}><Download size={15} aria-hidden="true" />{t('downloadReceipt')}</a><button type="button" className="kdt-button ghost" onClick={() => emailReceipt(item.id)} disabled={busy}><Mail size={15} aria-hidden="true" />{t('emailReceipt')}</button></>}</div></article>) : <p className="kdt-muted">{t('noPayments')}</p>}</div>}

    {tab === 'announcements' && <div className="kdt-account-list">{dashboard.announcements.length ? dashboard.announcements.map(item => <article className="kdt-announcement" key={item.id}><h3>{item.title}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{item.body}</p><p className="kdt-small kdt-muted">{when(item.createdAt)}</p></article>) : <p className="kdt-muted">No announcements right now.</p>}</div>}

    {tab === 'profile' && <form className="kdt-form" onSubmit={saveProfile} style={{ maxWidth: 560 }}><div className="kdt-form-row"><label className="kdt-field"><span>{t('firstName')}</span><input required minLength={1} maxLength={50} autoComplete="given-name" value={profile.firstName} onChange={e => setProfile(p => ({ ...p, firstName: e.target.value }))} /></label><label className="kdt-field"><span>{t('lastName')}</span><input required minLength={1} maxLength={50} autoComplete="family-name" value={profile.lastName} onChange={e => setProfile(p => ({ ...p, lastName: e.target.value }))} /></label></div><div className="kdt-form-row"><label className="kdt-field"><span>{t('preferredName')}</span><input maxLength={50} autoComplete="nickname" value={profile.preferredName} onChange={e => setProfile(p => ({ ...p, preferredName: e.target.value }))} /><small>Leave blank to use your first name.</small></label><label className="kdt-field"><span>{t('phone')}</span><input type="tel" maxLength={40} autoComplete="tel" value={profile.phone} onChange={e => setProfile(p => ({ ...p, phone: e.target.value }))} /></label></div><label className="kdt-field"><span>{t('email')}</span><input value={dashboard.account.email} readOnly disabled /><small>Contact the atelier if you need to change your email address.</small></label><button className="kdt-button" type="submit" disabled={busy} style={{ justifySelf: 'start' }}>{busy ? <LoaderCircle size={16} className="kdt-spin" aria-hidden="true" /> : null}Save profile</button></form>}
   </section>
  </div>
 </PublicShell>;
}
