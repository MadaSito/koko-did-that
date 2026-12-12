import * as Dialog from '@radix-ui/react-dialog';
import { X, ArrowUpRight, Inbox, LoaderCircle } from 'lucide-react';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import type { WorkspaceData } from '@/lib/demo';
export { contrast, foreground } from '@/lib/contrast';

export type View = 'overview' | 'appointments' | 'customers' | 'services' | 'payments' | 'quotes' | 'orders' | 'catalog' | 'booking' | 'commerce' | 'communications' | 'experience' | 'announcements' | 'backups' | 'storage' | 'users' | 'integrations' | 'security' | 'audit' | 'identity' | 'brand' | 'settings';
export type WorkspaceContext = { demo: boolean; data: WorkspaceData; setData: React.Dispatch<React.SetStateAction<WorkspaceData>>; notify: (message: string, error?: boolean) => void; request: (path: string, options?: RequestInit) => Promise<unknown>; refresh: () => Promise<void>; navigate: (view: View) => void };
export function money(amount: number | null, currency = 'USD') {
  if (amount === null || !Number.isFinite(amount) || !/^[A-Z]{3}$/.test(currency)) return 'Not available';
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, ...(Number.isInteger(amount) ? { minimumFractionDigits: 0 } : {}) }).format(amount); }
  catch { return 'Not available'; }
}
export function aggregateMoney(records: { amount: number; currency: string }[]) {
  if (!records.length) return '—';
  const currencies = new Set(records.map(record => record.currency));
  if (currencies.size > 1) return 'Multiple currencies';
  return money(records.reduce((sum, record) => sum + record.amount, 0), records[0].currency);
}
export const date = (value: string, options?: Intl.DateTimeFormatOptions) => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', options ?? { month: 'short', day: 'numeric', year: 'numeric' }); };
export const time = (value: string) => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
export const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('').toUpperCase() || 'KD';
export function Avatar({ name, index = 0 }: { name: string; index?: number }) { return <span className={`af-avatar tone-${index % 5}`} aria-hidden="true">{initials(name)}</span>; }
export function Badge({ children, kind }: { children: ReactNode; kind?: string }) { const text = typeof children === 'string' ? children.toLowerCase() : ''; return <span className={`af-badge ${kind ?? (['paid', 'confirmed', 'success', 'active', 'current'].includes(text) ? 'positive' : ['overdue', 'denied', 'failure', 'failed'].includes(text) ? 'negative' : 'neutral')}`}><span />{children}</span>; }
export function Panel({ title, description, action, children, className = '' }: { title?: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) { return <section className={`af-panel ${className}`}>{title && <div className="af-panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>}{children}</section>; }
export function Empty({ title, children }: { title: string; children?: ReactNode }) { return <div className="af-empty"><Inbox size={26} strokeWidth={1.4} /><h3>{title}</h3><p>{children ?? 'Records will appear here as your workspace grows.'}</p></div>; }
export function Modal({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="af-dialog-overlay" /><Dialog.Content className={`af-dialog ${wide ? 'wide' : ''}`} data-clarity-mask="true" onOpenAutoFocus={() => { returnFocus.current = document.activeElement as HTMLElement | null; }} onCloseAutoFocus={event => { event.preventDefault(); if (returnFocus.current?.isConnected) returnFocus.current.focus(); else document.getElementById('main-content')?.focus(); }}><div className="af-dialog-heading"><div><Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description ?? 'Review the details below.'}</Dialog.Description></div><Dialog.Close className="af-icon-button" aria-label="Close dialog"><X size={20} /></Dialog.Close></div>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function PageHeading({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description: string; actions?: ReactNode }) { return <div className="af-page-heading"><div>{eyebrow && <div className="af-eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{actions && <div className="af-heading-actions">{actions}</div>}</div>; }
export function ViewAll({ onClick, children = 'View all' }: { onClick: () => void; children?: ReactNode }) { return <button className="af-text-button" onClick={onClick}>{children}<ArrowUpRight size={15} /></button>; }
export function Loading() { return <div className="af-loading" role="status"><LoaderCircle size={20} className="af-spin" />Loading your workspace…</div>; }
export function download(filename: string, content: string, type = 'text/plain') { const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
export function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'The request could not be completed. Please try again.'; }
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) { return <label className="af-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
