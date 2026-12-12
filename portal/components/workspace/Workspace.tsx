"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bell, Search, Menu, ChevronRight, ChevronDown, Plus, ArrowUpRight, X, CheckCircle2, AlertCircle, LogOut, Settings2, Command, CalendarDays, Layers3, Users, CreditCard, ExternalLink } from 'lucide-react';
import type { CSSProperties } from 'react';
import { demoWorkspace, emptyWorkspace, normalizeWorkspace } from '@/lib/demo';
import type { RecordData, WorkspaceData } from '@/lib/demo';
import { Sidebar, navigation } from './Sidebar';
import { Dashboard } from './Dashboard';
import { Appointments, AppointmentForm, Customers, Payments, Services } from './Operations';
import { Audit, Security } from './SecurityAudit';
import { BrandStudio, Identity, Settings } from './Configuration';
import { AnnouncementsView, BackupsView, BookingView, CommerceView, CommunicationsView, ExperienceView, OrdersView, QuotesView } from './Growth';
import { CatalogView } from './Catalog';
import { UsersView, StorageView, IntegrationsView } from './AdminExtra';
import { Avatar, date, Empty, errorMessage, foreground, Loading, Modal, money, PageHeading, time } from './shared';
import type { View, WorkspaceContext } from './shared';
import { track } from '@/lib/telemetry';
import './workspace.css';
import './koko.css';

export type WorkspaceProps = { demo: boolean; user?: { id: string; name: string; email: string; role: string }; csrfToken?: string };
const views = navigation.flatMap(g => g.items);
const headings: Record<View, { title: string; description: string; eyebrow: string }> = {
  overview: { title: 'Your atelier, in clear view.', description: '', eyebrow: 'ATELIER OVERVIEW' },
  appointments: { title: 'A beautifully planned day.', description: 'Your schedule, your clients, and the details that make the day feel effortless.', eyebrow: 'APPOINTMENTS' },
  customers: { title: 'Every client, remembered.', description: 'A considered view of the people who trust the house with their look.', eyebrow: 'CLIENT BOOK' },
  services: { title: 'The craft you are known for.', description: 'Your service menu, organised and ready for a closer look.', eyebrow: 'SERVICES' },
  payments: { title: 'Every detail, accounted for.', description: 'Invoices and collections, presented with clarity and care.', eyebrow: 'INVOICES' },
  quotes: { title: 'Considered proposals, clearly sent.', description: 'Prepare quotes, email a private link, and follow every response.', eyebrow: 'QUOTES' },
  orders: { title: 'From cart to collection.', description: 'Every order, payment and fulfilment step in one calm workflow.', eyebrow: 'ORDERS' },
  booking: { title: 'Your time, precisely held.', description: 'Opening hours, one-off slots, deposits and the booking rhythm of the house.', eyebrow: 'BOOKING & AVAILABILITY' },
  commerce: { title: 'The shop, the rules, the offers.', description: 'Payments, checkout, catalog and discount codes with server-side pricing.', eyebrow: 'COMMERCE' },
  communications: { title: 'Every message, delivered with care.', description: 'Primary and secondary email delivery, templates, and a complete delivery log.', eyebrow: 'COMMUNICATIONS' },
  experience: { title: 'The first impression, composed.', description: 'Login slides and the languages your clients can use.', eyebrow: 'EXPERIENCE' },
  announcements: { title: 'News worth pausing for.', description: 'Updates for clients and the team, with precise availability windows.', eyebrow: 'ANNOUNCEMENTS' },
  backups: { title: 'Prepared for whatever comes next.', description: 'Encrypted exports, validated restores and a clear backup history.', eyebrow: 'BACKUPS' },
  security: { title: 'Protection, without the guesswork.', description: 'Review access. Understand risk. Act with intention.', eyebrow: 'SECURITY CENTER' },
  audit: { title: 'Review activity. Act with confidence.', description: 'Explore the who, what, and when behind your atelier activity.', eyebrow: 'AUDIT LOGS' },
  identity: { title: 'The right people. The right access.', description: 'A transparent view of authentication and identity providers.', eyebrow: 'IDENTITY & ACCESS' },
 catalog: { title: 'The collection, in your hands.', description: 'Categories, products, services and imagery — published live to the shop.', eyebrow: 'CATALOG' },
 users: { title: 'Every person, every path in.', description: 'Staff accounts, roles, local MFA and federated identity in one place.', eyebrow: 'USERS & IDENTITY' },
 storage: { title: 'Your data. Your cloud. Your rules.', description: 'External storage, encrypted archives, schedules and retention.', eyebrow: 'STORAGE & BACKUPS' },
 integrations: { title: 'Connected, with proof.', description: 'Signed webhooks, scoped API keys and delivery evidence.', eyebrow: 'INTEGRATIONS' },
  brand: { title: 'Your house, thoughtfully applied.', description: 'Make this workspace your own, with readability built into your palette.', eyebrow: 'BRAND STUDIO' },
  settings: { title: 'Independent by design.', description: 'Your atelier, deployment details, and the road ahead.', eyebrow: 'SETTINGS' },
};
export function Workspace({ demo, user, csrfToken }: WorkspaceProps) {
  const router = useRouter(); const pathname = usePathname(); const searchParams = useSearchParams();
  const viewParam = searchParams.get('view'); const view: View = views.some(v => v.id === viewParam) ? viewParam as View : 'overview';
  const [data, setData] = useState<WorkspaceData>(() => structuredClone(demo ? demoWorkspace : emptyWorkspace));
  const [loading, setLoading] = useState(!demo); const [loadError, setLoadError] = useState(''); const [mobileOpen, setMobileOpen] = useState(false); const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false); const [query, setQuery] = useState(''); const [notifications, setNotifications] = useState(false); const [profileOpen, setProfileOpen] = useState(false); const [unread, setUnread] = useState(true);
  const [newAppointment, setNewAppointment] = useState(false); const [bookingOpen, setBookingOpen] = useState(false); const [searchRecord, setSearchRecord] = useState<{ title: string; view: View; fields: RecordData } | null>(null);
  const [toast, setToast] = useState<{ message: string; error: boolean; id: number } | null>(null);
  const name = demo ? 'Amara Okafor' : user?.name || 'Atelier member';
  const notify = useCallback((message: string, error = false) => setToast({ message, error, id: Date.now() }), []);
  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    if (demo) throw new Error('Demo workspace cannot make live API requests.');
    const response = await fetch(path, { ...options, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-KDT-CSRF': csrfToken } : {}), ...options.headers } });
    const isJson = response.headers.get('content-type')?.includes('application/json');
    const result = isJson ? await response.json() : await response.blob();
    if (!response.ok) { const r = result as RecordData; const error = r?.error; throw new Error(typeof error === 'string' ? error : error && typeof error === 'object' && 'message' in error ? String(error.message) : `Request failed (${response.status}). Please try again.`); }
    return result;
  }, [csrfToken, demo]);
  const refresh = useCallback(async () => { if (demo) return; try { const result = await request('/api/v1/workspace') as RecordData; setData(normalizeWorkspace(result)); setLoadError(''); } catch (e) { const message = errorMessage(e); setData(structuredClone(emptyWorkspace)); setLoadError(message); throw e; } finally { setLoading(false); } }, [demo, request]);
  useEffect(() => { if (!demo) refresh().catch(e => notify(errorMessage(e), true)); }, [demo, refresh, notify]);
  useEffect(() => {
    const label = views.find(v => v.id === view)?.label ?? 'Overview';
    document.title = `${label} · KOKO DID THAT`;
    track('portal_view', { view });
  }, [view]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 6500); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(v => !v); } if (e.key === 'Escape') { setNotifications(false); setProfileOpen(false); } }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, []);
  const navigate = useCallback((next: View) => { const params = new URLSearchParams(searchParams.toString()); if (next === 'overview') params.delete('view'); else params.set('view', next); const suffix = params.toString(); router.replace(`${pathname}${suffix ? `?${suffix}` : ''}`, { scroll: false }); setSearchOpen(false); setProfileOpen(false); setNotifications(false); setMobileOpen(false); }, [pathname, router, searchParams]);
  const ctx: WorkspaceContext = { demo, data, setData, notify, request, refresh, navigate };
  const heading = headings[view]; const description = view === 'overview' ? `${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}  ·  ${demo ? 'Good morning' : 'Welcome back'}, ${name.split(' ')[0]}. Here’s how the atelier is looking.` : heading.description;
  const navigationResults = views.filter(v => `${v.label} ${headings[v.id as View].description}`.toLowerCase().includes(query.toLowerCase()));
  const recordResults = useMemo(() => {
    if (query.trim().length < 2) return [];
    const q = query.toLowerCase();
    return [
      ...data.customers.filter(c => `${c.name} ${c.email}`.toLowerCase().includes(q)).map(c => ({ title: c.name, subtitle: c.email, view: 'customers' as View, icon: Users, fields: { Name: c.name, Email: c.email, Phone: c.phone, Visits: c.visits, 'Total spent': demo ? money(c.totalSpent) : 'Not available', Status: c.status } })),
      ...data.appointments.filter(a => `${a.customerName} ${a.serviceName}`.toLowerCase().includes(q)).map(a => ({ title: a.serviceName, subtitle: `${a.customerName} · ${date(a.startsAt)}`, view: 'appointments' as View, icon: CalendarDays, fields: { Customer: a.customerName, Service: a.serviceName, Date: a.startsAt, Duration: `${a.duration} minutes`, Status: a.status } })),
      ...data.services.filter(s => `${s.name} ${s.category}`.toLowerCase().includes(q)).map(s => ({ title: s.name, subtitle: s.category, view: 'services' as View, icon: Layers3, fields: { Name: s.name, Category: s.category, Description: s.description, Duration: `${s.duration} minutes`, Price: money(s.price, s.currency) } })),
      ...data.invoices.filter(i => `${i.number} ${i.customerName}`.toLowerCase().includes(q)).map(i => ({ title: i.number, subtitle: i.customerName, view: 'payments' as View, icon: CreditCard, fields: { Invoice: i.number, Customer: i.customerName, Amount: money(i.amount, i.currency), Status: i.status } })),
    ].slice(0, 8);
  }, [data, query, demo]);
  async function logout() { try { await request('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({}) }); window.location.assign('/login'); } catch (e) { notify(errorMessage(e), true); } }
  function createAppointment() { if (demo) setNewAppointment(true); else notify('Live appointment creation arrives in the next booking milestone. No appointment was created.'); }
  const primaryValid = /^#[\da-f]{6}$/i.test(data.brand.primary);
  return <div className={`af-workspace ${collapsed ? 'sidebar-collapsed' : ''}`} style={primaryValid ? { '--af-brand': data.brand.primary, '--af-brand-text': foreground(data.brand.primary) } as CSSProperties : undefined}>
    <Sidebar view={view} navigate={navigate} demo={demo} banCount={data.bans.length} collapsed={collapsed} toggleCollapse={() => setCollapsed(v => !v)} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
    <div className="af-shell"><header className="af-header"><div className="af-header-left"><button className="af-icon-button af-mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} aria-hidden="true" /></button><div className="af-breadcrumb"><span>Atelier</span><ChevronRight size={14} aria-hidden="true" /><strong>{views.find(v => v.id === view)?.label}</strong></div></div><div className="af-header-actions"><button className="af-header-search" onClick={() => setSearchOpen(true)} aria-label="Search the atelier, Control K"><Search size={17} aria-hidden="true" /><span>Search the atelier…</span><kbd>⌘ K</kbd></button><a href="/setup" className="af-setup-link">{demo ? 'Set up your atelier' : 'Setup'}<ArrowUpRight size={14} aria-hidden="true" /></a><div className="af-header-divider" /><button className="af-icon-button af-notification-button" aria-label="Notifications" aria-expanded={notifications} onClick={() => { setNotifications(v => !v); setProfileOpen(false); }}><Bell size={19} aria-hidden="true" />{unread && data.audit.length > 0 && <span className="af-notification-dot" />}</button><button className="af-profile-button" aria-label="Account menu" aria-expanded={profileOpen} onClick={() => { setProfileOpen(v => !v); setNotifications(false); }}><Avatar name={name} index={4} /><ChevronDown size={13} aria-hidden="true" /></button></div>
    {notifications && <><button className="af-popover-dismiss" aria-label="Close notifications" onClick={() => setNotifications(false)} /><div className="af-popover af-notifications"><div className="af-popover-heading"><h2>Notifications</h2><button className="af-text-button" onClick={() => { setUnread(false); notify(demo ? 'Demo notifications marked as read locally.' : 'Notifications marked as read for this visit.'); }}>Mark read</button></div><p className="af-popover-subtitle">{demo ? 'Sample workspace activity' : 'Recent audited activity'}</p>{data.audit.length ? data.audit.slice(0, 3).map(e => <button key={e.id} className="af-notification-item" onClick={() => navigate('audit')}><span className="af-notification-icon"><CheckCircle2 size={17} /></span><span><strong>{e.action.replaceAll('.', ' ')}</strong><small>{e.actorName || 'System'} · {time(e.timestamp)}</small></span><ChevronRight size={15} /></button>) : <Empty title="You’re up to date">No activity notifications yet.</Empty>}<button className="af-panel-footer-button" onClick={() => navigate('audit')}>View activity log<ArrowUpRight size={15} /></button></div></>}
    {profileOpen && <><button className="af-popover-dismiss" aria-label="Close account menu" onClick={() => setProfileOpen(false)} /><div className="af-popover af-profile-menu"><div className="af-profile-info"><strong>{name}</strong><small>{demo ? 'amara@kokodidthat.com · Atelier administrator' : `${user?.email || ''} · ${user?.role || 'Member'}`}</small></div><button onClick={() => navigate('settings')}><Settings2 size={17} aria-hidden="true" />Atelier settings</button><a href="/docs"><ExternalLink size={17} aria-hidden="true" />Documentation</a>{demo ? <a href="/login"><LogOut size={17} aria-hidden="true" />Sign in to your atelier</a> : <button className="danger-text" onClick={logout}><LogOut size={17} aria-hidden="true" />Sign out</button>}</div></>}
    </header>
    <main id="main-content" className="af-main" tabIndex={-1} data-clarity-mask="true">{demo && <div className="af-demo-banner"><span><span className="af-demo-dot" /><strong>Private demo</strong><span className="af-demo-separator">·</span>Sample atelier data. Explore freely — nothing here is live.</span><a href="/setup">Make it yours<ArrowUpRight size={14} aria-hidden="true" /></a></div>}<PageHeading eyebrow={heading.eyebrow} title={heading.title} description={description} actions={view === 'overview' || view === 'appointments' ? <>{view === 'overview' && <button className="af-button" onClick={() => setBookingOpen(true)}>Preview booking page<ArrowUpRight size={16} aria-hidden="true" /></button>}<button className="af-button primary" onClick={createAppointment} disabled={!demo} title={!demo ? 'Live booking creation is a future milestone' : undefined}><Plus size={17} aria-hidden="true" />New appointment</button></> : undefined} />{loadError && <div role="alert" className="af-load-error"><AlertCircle size={20} aria-hidden="true" /><span><strong>Atelier data couldn’t be loaded.</strong><small>{loadError} No sample records are shown.</small></span><button className="af-button" onClick={() => { setLoading(true); refresh().catch(e => notify(errorMessage(e), true)); }}>Try again</button></div>}{loading ? <Loading /> : <>{view === 'overview' && <Dashboard ctx={ctx} />}{view === 'appointments' && <Appointments ctx={ctx} onCreate={createAppointment} />}{view === 'customers' && <Customers ctx={ctx} />}{view === 'services' && <Services ctx={ctx} />}{view === 'payments' && <Payments ctx={ctx} />}{view === 'quotes' && <QuotesView ctx={ctx} />}{view === 'orders' && <OrdersView ctx={ctx} />}{view === 'catalog' && <CatalogView ctx={ctx} />}{view === 'booking' && <BookingView ctx={ctx} />}{view === 'commerce' && <CommerceView ctx={ctx} />}{view === 'communications' && <CommunicationsView ctx={ctx} />}{view === 'experience' && <ExperienceView ctx={ctx} />}{view === 'announcements' && <AnnouncementsView ctx={ctx} />}{view === 'backups' && <BackupsView ctx={ctx} />}{view === 'storage' && <StorageView ctx={ctx} />}{view === 'users' && <UsersView ctx={ctx} />}{view === 'integrations' && <IntegrationsView ctx={ctx} />}{view === 'security' && <Security ctx={ctx} />}{view === 'audit' && <Audit ctx={ctx} />}{view === 'identity' && <Identity ctx={ctx} />}{view === 'brand' && <BrandStudio ctx={ctx} />}{view === 'settings' && <Settings ctx={ctx} />}</>}</main>
    </div>
    <AppointmentForm ctx={ctx} open={newAppointment} onOpenChange={setNewAppointment} />
    <Modal open={bookingOpen} onOpenChange={setBookingOpen} title={demo ? 'The atelier, previewed.' : 'Booking page'} description={demo ? 'Demo preview only. No real bookings or payments can be made.' : 'The production booking engine arrives in the next milestone.'}><div className="af-booking-preview"><span className="af-eyebrow">{data.brand.name}</span><h3>Let’s make time<br />for your next look.</h3><p>Choose a service to explore its details.</p>{data.services.slice(0, 4).map(s => <button key={s.id} onClick={() => { setBookingOpen(false); navigate('services'); }}><span><strong>{s.name}</strong><small>{s.duration} minutes · {money(s.price, s.currency)}</small></span><ArrowUpRight size={17} aria-hidden="true" /></button>)}{!data.services.length && <p>No services are available yet.</p>}<small>Read-only preview · Booking availability not connected</small></div></Modal>
    <Modal open={searchOpen} onOpenChange={setSearchOpen} title="Search the atelier" description="Find a screen, client, appointment, service, or invoice." wide><div className="af-command-search"><Search size={21} aria-hidden="true" /><input autoFocus value={query} onChange={e => setQuery(e.target.value)} aria-label="Global search" placeholder="Where would you like to go?" /><kbd>esc</kbd></div><div className="af-command-results"><p className="af-eyebrow">PAGES</p>{navigationResults.map(v => <button className="af-command-result" key={v.id} onClick={() => navigate(v.id as View)}><v.icon size={18} aria-hidden="true" /><span>{v.label}</span><ArrowUpRight size={15} aria-hidden="true" /></button>)}{recordResults.length > 0 && <p className="af-eyebrow">{demo ? 'SAMPLE RECORDS' : 'ATELIER RECORDS'}</p>}{recordResults.map((r, i) => <button className="af-command-result" key={`${r.view}-${i}`} onClick={() => { setSearchOpen(false); setSearchRecord({ title: r.title, view: r.view, fields: r.fields }); }}><r.icon size={18} aria-hidden="true" /><span><strong>{r.title}</strong><small>{r.subtitle}</small></span><ArrowUpRight size={15} aria-hidden="true" /></button>)}{!navigationResults.length && !recordResults.length && <Empty title="No matches found">Try a name, email, service, or page title.</Empty>}</div><div className="af-command-footer"><span><Command size={13} aria-hidden="true" /> K to open search</span><span>Tab to move · Enter to open</span></div></Modal>
    <Modal open={!!searchRecord} onOpenChange={v => !v && setSearchRecord(null)} title={searchRecord?.title ?? 'Record details'} description={demo ? 'Synthetic demo record' : 'Workspace record'}>{searchRecord && <><dl className="af-details">{Object.entries(searchRecord.fields).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value || '—')}</dd></div>)}</dl><button className="af-button primary af-full-width" onClick={() => { navigate(searchRecord.view); setSearchRecord(null); }}>Open {views.find(v => v.id === searchRecord.view)?.label}<ArrowUpRight size={16} /></button></>}</Modal>
    {toast && <div className={`af-toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}>{toast.error ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}<span>{toast.message}</span><button className="af-icon-button" aria-label="Dismiss message" onClick={() => setToast(null)}><X size={17} /></button></div>}
  </div>;
}
