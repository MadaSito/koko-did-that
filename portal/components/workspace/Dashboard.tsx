import { useState } from 'react';
import { ArrowUpRight, ArrowDownRight, Banknote, CalendarDays, Users, CreditCard, ChevronRight, ShieldCheck, ArrowRight, Ellipsis } from 'lucide-react';
import type { WorkspaceContext } from './shared';
import type { Invoice } from '@/lib/demo';
import { aggregateMoney, Avatar, Badge, Empty, money, Panel, time, ViewAll } from './shared';
const monthly = [22, 27, 26, 29, 26, 33, 32, 29, 31, 30, 35, 46, 49, 48, 54, 49, 51, 48, 53, 55, 53, 67, 73, 75, 72, 77, 76, 83, 81, 88];
const weekly = [32, 45, 39, 59, 48, 72, 82];
export function revenuePeriod(invoices: Invoice[], weeklyView: boolean, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), weeklyView ? now.getDate() - ((now.getDay() + 6) % 7) : 1);
  const end = weeklyView ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) : new Date(start.getFullYear(), start.getMonth() + 1, 1);
  const records = invoices.filter(invoice => { const issued = new Date(invoice.issuedAt); return invoice.status.toLowerCase() === 'paid' && issued >= start && issued < end; });
  return { start, end, records };
}
function RevenueChart({ demo, weeklyView, invoices, now }: { demo: boolean; weeklyView: boolean; invoices: Invoice[]; now: Date }) {
  const { start, records } = revenuePeriod(invoices, weeklyView, now);
  const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const currencies = new Set(records.map(invoice => invoice.currency));
  if (!demo && currencies.size > 1) return <Empty title="Multiple currencies">No combined revenue chart is shown. Loaded invoices use different currencies; no conversion has been applied.</Empty>;
  if (!demo && (!records.length || !/^[A-Z]{3}$/.test(records[0].currency))) return <Empty title="No chartable revenue">No paid invoices with a known currency are loaded for this issue-date period.</Empty>;
  const currency = demo ? 'AED' : records[0].currency;
  const buckets = Array.from({ length: weeklyView ? 7 : days }, (_, i) => {
    const day = new Date(start); day.setDate(start.getDate() + i);
    return records.filter(invoice => { const issued = new Date(invoice.issuedAt); return issued.getFullYear() === day.getFullYear() && issued.getMonth() === day.getMonth() && issued.getDate() === day.getDate(); }).reduce((sum, invoice) => sum + invoice.amount, 0);
  });
  const values = demo ? (weeklyView ? weekly : monthly).map(v => v * 40) : buckets;
  const maximum = demo ? 4000 : Math.max(100, ...values) * 1.1;
  const points = values.map((v, i) => `${48 + i * (620 / (values.length - 1))},${210 - (v / maximum) * 186}`);
  const line = `M${points.join(' L')}`;
  return <div className="af-chart"><svg viewBox="0 0 700 255" role="img" aria-label={demo ? `Sample ${weeklyView ? 'weekly' : 'monthly'} revenue trend, increasing through the period` : `${currency} revenue by issue date from loaded paid invoices, ${weeklyView ? 'this week' : 'this month'}`} preserveAspectRatio="xMidYMid meet"><defs><linearGradient id="af-revenue-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#B08D57" stopOpacity=".22" /><stop offset="100%" stopColor="#B08D57" stopOpacity=".01" /></linearGradient></defs>{[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="48" y1={24 + i * 46.5} x2="670" y2={24 + i * 46.5} stroke="#E9E1D5" strokeDasharray="3 5" /><text x="0" y={28 + i * 46.5} fill="#6F6558" fontSize="10">{demo ? `AED ${4 - i}k` : money(maximum * (4 - i) / 4, currency)}</text></g>)}<path d={`${line} L668,210 L48,210 Z`} fill="url(#af-revenue-fill)" /><path d={line} stroke="#9A773F" strokeWidth="2.1" strokeLinejoin="round" fill="none" />{(weeklyView ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : Array.from({ length: 7 }, (_, i) => `${now.toLocaleDateString('en-US', { month: 'short' })} ${Math.round(1 + i * (days - 1) / 6)}`)).map((label, i) => <text key={label} x={48 + i * 620 / 6} y="245" fill="#6F6558" fontSize="10" textAnchor={i === 0 ? 'start' : i === 6 ? 'end' : 'middle'}>{label}</text>)}</svg></div>;
}
export function Dashboard({ ctx }: { ctx: WorkspaceContext }) {
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('monthly');
  const now = new Date();
  const paid = ctx.data.invoices.filter(i => i.status.toLowerCase() === 'paid');
  const periodPaid = revenuePeriod(ctx.data.invoices, period === 'weekly', now).records;
  const upcoming = ctx.demo ? ctx.data.appointments : ctx.data.appointments.filter(a => new Date(a.startsAt).getTime() >= now.getTime() && a.status.toLowerCase() === 'scheduled').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const stats = [
    { label: ctx.demo ? 'Total revenue · AED' : 'Loaded paid revenue', value: ctx.demo ? '24,680' : aggregateMoney(paid), change: '+12.8%', note: 'vs. last month', icon: Banknote, positive: true, spark: 'M0 24 9 19 18 21 27 14 36 18 45 8 54 11 63 3' },
    { label: ctx.demo ? 'Appointments' : 'Loaded appointments', value: ctx.demo ? '156' : String(ctx.data.appointments.length), change: '+8.3%', note: 'vs. last month', icon: CalendarDays, positive: true, spark: 'M0 24 9 20 18 22 27 10 36 14 45 8 54 10 63 3' },
    { label: ctx.demo ? 'Active customers' : 'Loaded customers', value: ctx.demo ? '1,248' : String(ctx.data.customers.length), change: '+6.2%', note: 'vs. last month', icon: Users, positive: true, spark: 'M0 25 9 20 18 19 27 15 36 17 45 9 54 8 63 2' },
    { label: ctx.demo ? 'Collection rate' : 'Paid invoice share', value: ctx.demo ? '98.2%' : ctx.data.invoices.length ? `${(paid.length / ctx.data.invoices.length * 100).toFixed(1)}%` : '—', change: '+2.1%', note: 'vs. last month', icon: CreditCard, positive: true, spark: 'M0 24 9 20 18 23 27 14 36 16 45 11 54 12 63 6' },
  ];
  return <>
    <div className="af-stat-grid">{stats.map(stat => <section className="af-stat" key={stat.label}><div className="af-stat-label">{stat.label}<stat.icon size={17} strokeWidth={1.6} /></div><div className="af-stat-value">{stat.value}{ctx.demo && <svg viewBox="0 0 64 30" aria-hidden="true"><path d={stat.spark} stroke="#B08D57" strokeWidth="1.5" fill="none" /></svg>}</div><div className="af-stat-change">{ctx.demo ? <><span className="positive">{stat.positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{stat.change}</span><span>{stat.note}</span></> : <span>Loaded records only · up to 500 per list</span>}</div></section>)}</div>
    <div className="af-overview-middle">
      <Panel title="Revenue overview" description={ctx.demo ? 'A little perspective on your progress.' : 'Paid invoices by issue date · loaded records only (up to 500 invoices).'} action={<div className="af-segmented" aria-label="Revenue period">{(['weekly', 'monthly'] as const).map(p => <button key={p} onClick={() => setPeriod(p)} aria-pressed={period === p} className={period === p ? 'selected' : ''}>{p === 'weekly' ? 'Weekly' : 'Monthly'}</button>)}</div>} className="af-revenue-panel">
        <div className="af-revenue-total"><strong>{ctx.demo ? period === 'monthly' ? 'AED 24,680.00' : 'AED 6,240.00' : aggregateMoney(periodPaid)}</strong>{ctx.demo && <Badge kind="positive">↑ 12.8%</Badge>}<span>{period === 'monthly' ? 'This month' : 'This week'}{ctx.demo ? ' · Sample revenue' : ' · Loaded paid invoices by issue date'}</span></div>
        <RevenueChart demo={ctx.demo} weeklyView={period === 'weekly'} invoices={ctx.data.invoices} now={now} />
      </Panel>
      <Panel title={ctx.demo ? 'Upcoming appointments' : 'Upcoming loaded appointments'} description={ctx.demo ? new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : 'Scheduled sessions in the loaded view'} action={<button className="af-icon-button" aria-label="View appointment options" onClick={() => ctx.navigate('appointments')}><Ellipsis size={19} /></button>} className="af-upcoming-panel">
        {upcoming.length ? <><div className="af-appointment-stack">{upcoming.slice(0, 3).map((a, i) => <button className="af-appointment-mini" key={a.id} onClick={() => ctx.navigate('appointments')}><div className="af-mini-time"><strong>{time(a.startsAt).replace(/\s?(AM|PM)/, '')}</strong><small>{time(a.startsAt).includes('PM') ? 'PM' : 'AM'}</small></div><Avatar name={a.customerName} index={i} /><div className="af-mini-copy"><strong>{a.customerName}</strong><span>{a.serviceName}</span></div><ChevronRight size={15} /></button>)}</div><button className="af-panel-footer-button" onClick={() => ctx.navigate('appointments')}>View all appointments<ArrowRight size={15} /></button></> : <Empty title="Your day is open">Scheduled appointments will appear here.</Empty>}
      </Panel>
    </div>
    <div className="af-overview-bottom">
      <Panel title={ctx.demo ? 'Top services' : 'Services'} description={ctx.demo ? 'What your customers keep coming back for.' : 'Loaded catalog · service revenue is not available.'} action={<ViewAll onClick={() => ctx.navigate('services')} />} className="af-service-panel">
        {ctx.data.services.length ? <div className="af-service-performance">{ctx.data.services.slice(0, 4).map((s, i) => <button key={s.id} onClick={() => ctx.navigate('services')}><div className="af-service-row">{ctx.demo && <span className="af-rank">0{i + 1}</span>}<strong>{s.name}</strong><span>{money(s.revenue, s.currency)}</span></div>{ctx.demo && s.revenue !== null && <div className="af-bar"><span style={{ width: `${Math.max(6, s.revenue / Math.max(...ctx.data.services.map(s => s.revenue ?? 0), 1) * 100)}%`, opacity: 1 - i * .14 }} /></div>}<div className="af-service-bookings">{s.bookings} bookings<span>{s.duration} min</span></div></button>)}</div> : <Empty title="No services yet">Your catalog will appear here.</Empty>}
      </Panel>
      <Panel title="Recent activity" description="The latest across your workspace." action={<ViewAll onClick={() => ctx.navigate('audit')} />} className="af-activity-panel"><div className="af-table-wrap" tabIndex={0}><table><thead><tr><th>Activity</th><th>Status</th><th>Time</th></tr></thead><tbody>{ctx.data.audit.slice(0, 4).map((event, i) => <tr key={event.id}><td><button className="af-activity-name" onClick={() => ctx.navigate('audit')}><Avatar name={event.actorName} index={i} /><span><strong>{event.action.replaceAll('.', ' ').replace(/^\w/, c => c.toUpperCase())}</strong><small>{event.actorName || event.actorEmail || 'System'}</small></span></button></td><td><Badge>{event.outcome === 'success' ? 'Success' : event.outcome === 'denied' ? 'Denied' : event.outcome}</Badge></td><td className="af-muted af-nowrap">{time(event.timestamp)}</td></tr>)}</tbody></table>{!ctx.data.audit.length && <Empty title="No activity yet">Audited events appear here automatically.</Empty>}</div></Panel>
    </div>
    <div className="af-workspace-note"><span><ShieldCheck size={15} />Your data stays on your infrastructure.</span><span>{ctx.demo ? 'Illustrative workspace · December 2026' : 'Loaded view, not full workspace totals'}</span></div>
  </>;
}
