import { LayoutDashboard, CalendarDays, Users, Layers3, CreditCard, ShieldCheck, ScrollText, KeyRound, Palette, Settings2, CircleHelp, ChevronDown, ChevronLeft, Server, X, FileText, ShoppingBag, CalendarClock, Store, Mail, Sparkles, Megaphone, DatabaseBackup, UserCog, Cloud, Webhook } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import type { View } from './shared';

export const navigation = [
  { group: 'ATELIER', items: [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'appointments', label: 'Appointments', icon: CalendarDays }, { id: 'customers', label: 'Clients', icon: Users }, { id: 'services', label: 'Services', icon: Layers3 }, { id: 'payments', label: 'Invoices', icon: CreditCard }, { id: 'quotes', label: 'Quotes', icon: FileText }, { id: 'orders', label: 'Orders', icon: ShoppingBag }, { id: 'catalog', label: 'Catalog', icon: Store }] },
  { group: 'GROWTH', items: [{ id: 'booking', label: 'Booking & availability', icon: CalendarClock }, { id: 'commerce', label: 'Commerce', icon: Store }, { id: 'announcements', label: 'Announcements', icon: Megaphone }, { id: 'communications', label: 'Communications', icon: Mail }, { id: 'experience', label: 'Experience', icon: Sparkles }] },
  { group: 'CONTROL CENTER', items: [{ id: 'security', label: 'Security center', icon: ShieldCheck }, { id: 'audit', label: 'Audit logs', icon: ScrollText }, { id: 'users', label: 'Users & identity', icon: UserCog }, { id: 'integrations', label: 'Integrations', icon: Webhook }] },
  { group: 'HOUSE SETTINGS', items: [{ id: 'brand', label: 'Brand studio', icon: Palette }, { id: 'settings', label: 'Settings', icon: Settings2 }, { id: 'storage', label: 'Storage & backups', icon: Cloud }] },
];


function SidebarContent({ view, navigate, demo, banCount, collapsed, toggleCollapse }: { view: View; navigate: (view: View) => void; demo: boolean; banCount: number; collapsed: boolean; toggleCollapse: () => void }) {
  return <>
    <a className="af-wordmark" href={demo ? '/demo' : '/workspace'} aria-label="KOKO DID THAT — workspace overview">
      <img className="af-wordmark-full" src="/brand/logos/nav-dark.svg" alt="KOKO DID THAT" width="275" height="18" />
      <img className="af-wordmark-mark" src="/brand/logos/app-icon.svg" alt="" width="32" height="32" aria-hidden="true" />
    </a>
    <div className="af-workspace-switch">
      <span className="af-workspace-symbol" aria-hidden="true">K</span>
      <div><strong>{demo ? 'KOKO Atelier' : 'Your atelier'}</strong><small>{demo ? 'Demo house' : 'Private workspace'}</small></div>
      <ChevronDown size={15} aria-hidden="true" />
    </div>
    <nav aria-label="Workspace navigation">
      {navigation.map(group => <div className="af-nav-group" key={group.group}>
        <p>{group.group}</p>
        {group.items.map(item => <button key={item.id} className={`af-nav-item ${view === item.id ? 'active' : ''}`} onClick={() => navigate(item.id as View)} aria-current={view === item.id ? 'page' : undefined} title={collapsed ? item.label : undefined}>
          <item.icon size={18} strokeWidth={1.7} aria-hidden="true" /><span>{item.label}</span>{item.id === 'security' && banCount > 0 && <b className="af-nav-count">{banCount}</b>}
        </button>)}
      </div>)}
    </nav>
    <div className="af-sidebar-bottom">
      <div className="af-hosted"><Server size={14} aria-hidden="true" /><span>Self-hosted by the house.</span><span className="af-status-dot" /></div>
      <a href="/docs" className="af-help"><CircleHelp size={17} aria-hidden="true" /><span>Help &amp; documentation</span><span aria-hidden="true">↗</span></a>
      <div className="af-legal-links" aria-label="Legal and privacy">
        <a href="/legal/privacy">Privacy</a>
        <a href="/legal/cookies">Cookies</a>
        <a href="/legal/accessibility">Accessibility</a>
      </div>
      <button className="af-collapse" onClick={toggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><ChevronLeft size={16} aria-hidden="true" /><span>Collapse sidebar</span></button>
    </div>
  </>;
}

export function Sidebar(props: { view: View; navigate: (view: View) => void; demo: boolean; banCount: number; mobileOpen: boolean; setMobileOpen: (open: boolean) => void; collapsed: boolean; toggleCollapse: () => void }) {
  const navigate = (view: View) => { props.navigate(view); props.setMobileOpen(false); };
  return <>
    <aside className={`af-sidebar ${props.collapsed ? 'collapsed' : ''}`}><SidebarContent {...props} navigate={navigate} /></aside>
    <Dialog.Root open={props.mobileOpen} onOpenChange={props.setMobileOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="af-dialog-overlay" />
        <Dialog.Content className="af-mobile-sidebar" onCloseAutoFocus={event => { event.preventDefault(); document.querySelector<HTMLButtonElement>('[aria-label="Open navigation"]')?.focus(); }}>
          <Dialog.Title className="af-sr-only">Workspace navigation</Dialog.Title>
          <Dialog.Description className="af-sr-only">Choose a workspace screen.</Dialog.Description>
          <Dialog.Close className="af-icon-button af-drawer-close" aria-label="Close navigation"><X size={20} /></Dialog.Close>
          <SidebarContent {...props} collapsed={false} navigate={navigate} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
