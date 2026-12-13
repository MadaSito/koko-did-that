import { emptyGrowth, type GrowthData } from './growth-types';
export type RecordData = Record<string, unknown>;
export type Appointment = { id: string; customerId: string; customerName: string; customerEmail: string; serviceName: string; startsAt: string; duration: number; status: string; amount: number; currency: string; staffName: string };
export type Customer = { id: string; name: string; email: string; phone: string; visits: number; totalSpent: number; joinedAt: string; status: string };
export type Service = { id: string; name: string; category: string; description: string; duration: number; price: number; currency: string; bookings: number; revenue: number | null; active: boolean };
export type Invoice = { id: string; number: string; customerName: string; customerEmail: string; serviceName: string; amount: number; currency: string; status: string; issuedAt: string; dueAt: string };
export type AuditEvent = { id: string; timestamp: string; action: string; actorName: string; actorEmail: string; sourceIp: string; outcome: string; correlationId: string; hash: string; previousHash: string; resource: string; actorId?: string; sessionId?: string; sequence?: string; metadata?: RecordData };
export type Ban = { id: string; cidr: string; reason: string; expiresAt: string | null; createdAt: string };
export type Session = { id: string; userName: string; userAgent: string; sourceIp: string; createdAt: string; current: boolean };
export type Brand = { name: string; primary: string; secondary: string; accent: string };
export type Release = { id: string; version: string; publishedAt: string; description: string };
export type WorkspaceData = { appointments: Appointment[]; customers: Customer[]; services: Service[]; invoices: Invoice[]; audit: AuditEvent[]; bans: Ban[]; sessions: Session[]; brand: Brand; providers: RecordData[]; releases: Release[]; growth: GrowthData };
export const emptyWorkspace: WorkspaceData = { appointments: [], customers: [], services: [], invoices: [], audit: [], bans: [], sessions: [], brand: { name: 'KOKO DID THAT', primary: '#0D0D0D', secondary: '#F5EBE0', accent: '#D4AF37' }, providers: [], releases: [], growth: structuredClone(emptyGrowth) };
const customers: Customer[] = [
  { id: 'demo-c1', name: 'Layla Al Mansoori', email: 'layla@example.com', phone: '+971 50 555 0142', visits: 12, totalSpent: 18400, joinedAt: '2026-01-12', status: 'Active' },
  { id: 'demo-c2', name: 'Noor Haddad', email: 'noor@example.com', phone: '+971 55 555 0186', visits: 8, totalSpent: 12600, joinedAt: '2026-03-08', status: 'Active' },
  { id: 'demo-c3', name: 'Sofia Rossi', email: 'sofia@example.com', phone: '+971 52 555 0171', visits: 6, totalSpent: 9600, joinedAt: '2026-04-21', status: 'Active' },
  { id: 'demo-c4', name: 'Maya Chen', email: 'maya@example.com', phone: '+971 56 555 0164', visits: 15, totalSpent: 27500, joinedAt: '2025-12-15', status: 'Active' },
  { id: 'demo-c5', name: 'Hessa Al Nuaimi', email: 'hessa@example.com', phone: '+971 54 555 0138', visits: 3, totalSpent: 4200, joinedAt: '2026-09-03', status: 'New' },
  { id: 'demo-c6', name: 'Zara Khan', email: 'zara@example.com', phone: '+971 58 555 0198', visits: 4, totalSpent: 6000, joinedAt: '2026-07-18', status: 'Active' },
];
const services: Service[] = [
  { id: 'demo-s1', name: 'Signature Silk Press', category: 'Hair', description: 'A precision cleanse, steam treatment and mirror-finish press for hair that moves beautifully.', duration: 90, price: 650, currency: 'AED', bookings: 64, revenue: 41600, active: true },
  { id: 'demo-s2', name: 'Bridal Styling', category: 'Bridal', description: 'A private bridal consultation, trial direction and wedding-day styling with a dedicated artist.', duration: 180, price: 2400, currency: 'AED', bookings: 18, revenue: 43200, active: true },
  { id: 'demo-s3', name: 'Lace Wig Installation', category: 'Extensions', description: 'A measured, natural-looking install with custom lace work, styling and aftercare guidance.', duration: 120, price: 1200, currency: 'AED', bookings: 42, revenue: 50400, active: true },
  { id: 'demo-s4', name: 'Scalp & Steam Ritual', category: 'Care', description: 'A restorative scalp ritual with botanical steam, massage and a lasting hydration finish.', duration: 60, price: 480, currency: 'AED', bookings: 26, revenue: 12480, active: true },
  { id: 'demo-s5', name: 'Editorial Styling', category: 'Editorial', description: 'Direction-led styling for shoots, campaigns and appearances, shaped around the brief.', duration: 90, price: 950, currency: 'AED', bookings: 12, revenue: 11400, active: true },
];
const appointments: Appointment[] = customers.slice(0, 5).map((c, i) => ({ id: `demo-a${i + 1}`, customerId: c.id, customerName: c.name, customerEmail: c.email, serviceName: services[i % 4].name, startsAt: `2026-12-12T${['09:00', '10:30', '11:45', '13:00', '14:30'][i]}:00`, duration: services[i % 4].duration, status: i === 4 ? 'Pending' : 'Confirmed', amount: services[i % 4].price, currency: services[i % 4].currency, staffName: i % 2 ? 'Amara Okafor' : 'Jamie Lee' }));
export const demoWorkspace: WorkspaceData = {
  appointments, customers, services,
  invoices: customers.map((c, i) => ({ id: `demo-i${i + 1}`, number: `KDT-2026-${1048 + i}`, customerName: c.name, customerEmail: c.email, serviceName: services[i % 4].name, amount: services[i % 4].price, currency: services[i % 4].currency, status: ['Paid', 'Paid', 'Pending', 'Paid', 'Overdue', 'Paid'][i], issuedAt: `2026-12-${10 - i}`, dueAt: `2026-12-${17 - i}` })),
  audit: [
    { id: 'demo-e1', timestamp: '2026-12-12T08:42:00Z', action: 'appointment.confirmed', actorName: 'Layla Al Mansoori', actorEmail: 'layla@example.com', sourceIp: '192.0.2.12', outcome: 'success', correlationId: 'demo-cor-8f2a', hash: 'demo-illustrative-hash-003', previousHash: 'demo-illustrative-hash-002', resource: 'appointment/demo-a1' },
    { id: 'demo-e2', timestamp: '2026-12-12T08:36:00Z', action: 'invoice.paid', actorName: 'Noor Haddad', actorEmail: 'noor@example.com', sourceIp: '192.0.2.24', outcome: 'success', correlationId: 'demo-cor-4d91', hash: 'demo-illustrative-hash-002', previousHash: 'demo-illustrative-hash-001', resource: 'invoice/demo-i2' },
    { id: 'demo-e3', timestamp: '2026-12-12T08:21:00Z', action: 'customer.created', actorName: 'Hessa Al Nuaimi', actorEmail: 'hessa@example.com', sourceIp: '192.0.2.36', outcome: 'success', correlationId: 'demo-cor-1b55', hash: 'demo-illustrative-hash-001', previousHash: 'demo-genesis', resource: 'customer/demo-c5' },
    { id: 'demo-e4', timestamp: '2026-12-12T07:58:00Z', action: 'auth.login.denied', actorName: 'Unknown actor', actorEmail: '', sourceIp: '198.51.100.42', outcome: 'denied', correlationId: 'demo-cor-cf02', hash: 'demo-illustrative-hash-000', previousHash: 'demo-genesis', resource: 'auth/local' },
    { id: 'demo-e5', timestamp: '2026-12-12T07:45:00Z', action: 'auth.mfa.verified', actorName: 'Amara Okafor', actorEmail: 'amara@kokodidthat.com', sourceIp: '192.0.2.10', outcome: 'success', correlationId: 'demo-cor-091c', hash: 'demo-illustrative-hash-004', previousHash: 'demo-illustrative-hash-003', resource: 'session/demo-session1' },
  ],
  bans: [{ id: 'demo-ban1', cidr: '198.51.100.42/32', reason: 'Repeated authentication failures — synthetic example', expiresAt: '2026-11-27T08:00:00Z', createdAt: '2026-11-26T08:00:00Z' }, { id: 'demo-ban2', cidr: '203.0.113.0/24', reason: 'Suspicious request volume — synthetic example', expiresAt: '2026-11-26T20:00:00Z', createdAt: '2026-11-26T08:00:00Z' }],
  sessions: [{ id: 'demo-session1', userName: 'Amara Okafor', userAgent: 'Chrome · macOS', sourceIp: '192.0.2.10', createdAt: '2026-12-12T07:45:00Z', current: true }, { id: 'demo-session2', userName: 'Jamie Lee', userAgent: 'Safari · iOS', sourceIp: '192.0.2.18', createdAt: '2026-12-12T07:32:00Z', current: false }],
  brand: { ...emptyWorkspace.brand, name: 'KOKO DID THAT' }, providers: [],
  releases: [{ id: 'demo-r1', version: '1.0.0', publishedAt: '2026-12-12', description: 'KOKO Atelier Portal: branded workspace, consent-gated analytics, UAE/EU/US privacy centre, and hardened headers.' }],
  growth: {
    ...structuredClone(emptyGrowth),
    slides: [
      { id: 'demo-slide1', eyebrow: 'The house', title: 'Considered care, quietly held.', body: 'A private atelier for hair, bridal and editorial work — where every detail is shaped around you.', imageUrl: '/brand/photography/atelier-interior.webp', ctaLabel: 'Discover the atelier', ctaUrl: '/book', sortOrder: 0, active: true, startsAt: null, endsAt: null },
      { id: 'demo-slide2', eyebrow: 'New this season', title: 'The bridal edit.', body: 'Private consultations, considered trials and wedding-day styling with a dedicated artist.', imageUrl: '/brand/photography/hero-portrait.webp', ctaLabel: 'Book a consultation', ctaUrl: '/book', sortOrder: 1, active: true, startsAt: null, endsAt: null },
      { id: 'demo-slide3', eyebrow: 'A note from Amara', title: 'Made slowly. Chosen carefully.', body: 'A small collection of pieces and rituals, prepared by the house and sent with care.', imageUrl: '/brand/photography/craft-hands.webp', ctaLabel: 'Visit the shop', ctaUrl: '/order', sortOrder: 2, active: true, startsAt: null, endsAt: null },
    ],
    booking: { intervalMinutes: 30, bufferMinutes: 15, leadTimeMinutes: 120, maxAdvanceDays: 120, depositRequired: true, depositType: 'percentage', depositValue: 25, currency: 'AED', publicAvailability: true, timezone: 'Asia/Dubai' },
    windows: [1,2,3,4,5,6].map((weekday, i) => ({ id: `demo-w${i}`, weekday, startTime: '09:00', endTime: '18:00', active: true })),
    exceptions: [{ id: 'demo-ex1', date: '2026-12-25', closed: true, startTime: null, endTime: null, note: 'Closed for the holiday' }],
    slots: [{ id: 'demo-slot1', date: '2026-12-20', startTime: '10:00', endTime: '11:30', serviceId: null, capacity: 2, active: true }],
    quotes: [
      { id: 'demo-q1', number: 'KDT-Q-2026-000004', title: 'Bridal styling · March wedding', notes: 'Includes a private trial, wedding-day styling and travel within Dubai.', status: 'sent', currency: 'AED', subtotalCents: 420000, taxCents: 21000, totalCents: 441000, depositCents: 110250, expiresAt: '2027-01-15T12:00:00Z', sentAt: '2026-12-08T09:00:00Z', createdAt: '2026-12-07T09:00:00Z', customerName: 'Layla Al Mansoori', customerEmail: 'layla@example.com', customerId: 'demo-c1', invoiceId: 'demo-i1', invoiceNumber: 'KDT-I-2026-000002', invoiceStatus: 'issued', items: [{ description: 'Bridal trial and direction', quantity: 1, unitPriceCents: 120000, totalCents: 120000 }, { description: 'Wedding-day styling', quantity: 1, unitPriceCents: 240000, totalCents: 240000 }, { description: 'Travel within Dubai', quantity: 1, unitPriceCents: 60000, totalCents: 60000 }] },
      { id: 'demo-q2', number: 'KDT-Q-2026-000005', title: 'Editorial shoot · January', notes: 'Three looks, on-location in Alserkal Avenue.', status: 'draft', currency: 'AED', subtotalCents: 285000, taxCents: 14250, totalCents: 299250, depositCents: 0, expiresAt: null, sentAt: null, createdAt: '2026-12-10T11:00:00Z', customerName: 'Maya Chen', customerEmail: 'maya@example.com', customerId: 'demo-c4', invoiceId: null, invoiceNumber: null, invoiceStatus: null, items: [{ description: 'Editorial styling · 3 looks', quantity: 3, unitPriceCents: 95000, totalCents: 285000 }] },
    ],
    payments: [
      { id: 'demo-p1', provider: 'stripe', status: 'completed', amountCents: 65000, currency: 'AED', description: 'Signature Silk Press', receiptNumber: 'KDT-R-2026-000031', paidAt: '2026-12-10T10:12:00Z', createdAt: '2026-12-10T10:10:00Z' },
      { id: 'demo-p2', provider: 'ziina', status: 'completed', amountCents: 110250, currency: 'AED', description: 'Deposit · Bridal styling', receiptNumber: 'KDT-R-2026-000032', paidAt: '2026-12-11T14:05:00Z', createdAt: '2026-12-11T14:00:00Z' },
      { id: 'demo-p3', provider: 'stripe', status: 'pending', amountCents: 48000, currency: 'AED', description: 'Scalp & Steam Ritual', receiptNumber: null, paidAt: null, createdAt: '2026-12-12T08:00:00Z' },
    ],
    paymentSettings: { stripeEnabled: true, stripePublishableKey: 'pk_test_demo', hasStripeSecret: true, hasStripeWebhook: true, ziinaEnabled: true, hasZiinaToken: true, hasZiinaWebhook: true, ziinaTestMode: true, currency: 'AED' },
    emailSettings: { primaryProvider: 'graph', secondaryProvider: 'smtp', smtpHost: 'smtp.example.com', smtpPort: 587, smtpSecure: true, smtpUser: 'mailer@kokodidthat.com', hasSmtpPassword: true, smtpFrom: 'atelier@kokodidthat.com', graphTenantId: '00000000-0000-0000-0000-000000000000', graphClientId: '00000000-0000-0000-0000-000000000000', hasGraphSecret: true, graphSender: 'atelier@kokodidthat.com' },
    templates: [
      { id: 'demo-t1', key: 'booking_confirmation', name: 'Booking confirmation', subject: 'Your appointment at {{business_name}}', html: '<p>Hello {{customer_name}},</p><p>Your {{service_name}} appointment is confirmed for {{appointment_time}}.</p><p>Reference: {{reference}}</p>', text: 'Hello {{customer_name}}, your {{service_name}} appointment is confirmed for {{appointment_time}}.', active: true, updatedAt: '2026-12-01T09:00:00Z' },
      { id: 'demo-t2', key: 'quote_sent', name: 'Quote sent', subject: 'Your quote {{quote_number}} from {{business_name}}', html: '<p>Hello {{customer_name}},</p><p>Your quote {{quote_number}} for {{total}} is ready.</p><p><a href="{{quote_url}}">Review and accept</a></p>', text: 'Hello {{customer_name}}, review your quote {{quote_number}} at {{quote_url}}.', active: true, updatedAt: '2026-12-01T09:00:00Z' },
      { id: 'demo-t3', key: 'payment_receipt', name: 'Payment receipt', subject: 'Your receipt {{receipt_number}}', html: '<p>Hello {{customer_name}},</p><p>Thank you for your payment of {{amount}}. Your receipt is ready.</p><p><a href="{{receipt_url}}">Download receipt</a></p>', text: 'Thank you for your payment of {{amount}}. Receipt: {{receipt_url}}', active: true, updatedAt: '2026-12-01T09:00:00Z' },
      { id: 'demo-t4', key: 'order_confirmation', name: 'Order confirmation', subject: 'Order {{order_number}} received', html: '<p>Hello {{customer_name}},</p><p>We have received order {{order_number}} for {{total}}.</p>', text: 'We have received order {{order_number}} for {{total}}.', active: true, updatedAt: '2026-12-01T09:00:00Z' },
    ],
    emailLog: [
      { id: 'demo-el1', templateKey: 'payment_receipt', recipient: 'layla@example.com', subject: 'Your receipt KDT-R-2026-000031', provider: 'graph', status: 'sent', errorCode: null, attempts: 1, createdAt: '2026-12-10T10:12:05Z', sentAt: '2026-12-10T10:12:07Z' },
      { id: 'demo-el2', templateKey: 'quote_sent', recipient: 'layla@example.com', subject: 'Your quote KDT-Q-2026-000004', provider: 'graph', status: 'sent', errorCode: null, attempts: 1, createdAt: '2026-12-08T09:00:03Z', sentAt: '2026-12-08T09:00:06Z' },
      { id: 'demo-el3', templateKey: 'booking_confirmation', recipient: 'hessa@example.com', subject: 'Your appointment at KOKO DID THAT', provider: 'smtp', status: 'failed', errorCode: 'SMTP_TIMEOUT', attempts: 2, createdAt: '2026-12-07T16:20:00Z', sentAt: null },
    ],
    announcements: [
      { id: 'demo-an1', title: 'The atelier closes for the winter break', body: 'We will be closed from 24 December and reopen on 2 January. Bookings for January are now open.', audience: 'all', active: true, startsAt: null, endsAt: null, createdAt: '2026-12-01T09:00:00Z' },
      { id: 'demo-an2', title: 'New bridal consultations', body: 'Private bridal consultations are now available on Tuesdays and Thursdays. Places are limited each week.', audience: 'customers', active: true, startsAt: null, endsAt: null, createdAt: '2026-11-24T09:00:00Z' },
    ],
    backups: [
      { id: 'demo-b1', filename: 'koko-backup-2026-12-10-a1b2c3d4.json', sizeBytes: 184320, checksum: 'sha256:demo', version: '1', note: 'Before the December price update', createdAt: '2026-12-10T02:00:00Z' },
      { id: 'demo-b2', filename: 'koko-backup-2026-12-03-e5f6a7b8.json', sizeBytes: 176128, checksum: 'sha256:demo', version: '1', note: 'Weekly automated backup', createdAt: '2026-12-03T02:00:00Z' },
    ],
    categories: [
      { id: 'demo-cg1', name: 'Atelier services', description: 'Private consultations and editorial work shaped around you.', slug: 'atelier-services', imageKey: '', imageUrl: '', sortOrder: 0, active: true, itemCount: 2 },
      { id: 'demo-cg2', name: 'The collection', description: 'Considered pieces and rituals to take home.', slug: 'the-collection', imageKey: '', imageUrl: '', sortOrder: 1, active: true, itemCount: 2 },
    ],
    catalog: [
      { id: 'demo-cat1', name: 'Silk care ritual', description: 'A take-home silk cleanse, mask and finishing oil, wrapped by the house.', kind: 'product', priceCents: 32000, currency: 'AED', active: true, sortOrder: 0, categoryId: 'demo-cg2', categoryName: 'The collection', slug: 'silk-care-ritual', imageKey: '', imageUrl: '', sku: 'KDT-SILK-01' },
      { id: 'demo-cat2', name: 'Bridal consultation', description: 'A private 60-minute consultation to shape the direction for your day.', kind: 'service', priceCents: 45000, currency: 'AED', active: true, sortOrder: 1, categoryId: 'demo-cg1', categoryName: 'Atelier services', slug: 'bridal-consultation', imageKey: '', imageUrl: '', sku: 'KDT-BRIDAL-01' },
      { id: 'demo-cat3', name: 'Atelier gift card', description: 'A considered gift, redeemable against any service or piece.', kind: 'custom', priceCents: 50000, currency: 'AED', active: true, sortOrder: 2, categoryId: 'demo-cg2', categoryName: 'The collection', slug: 'atelier-gift-card', imageKey: '', imageUrl: '', sku: 'KDT-GIFT-01' },
      { id: 'demo-cat4', name: 'Editorial day rate', description: 'Full-day editorial styling with an assistant, shaped around your brief.', kind: 'service', priceCents: 380000, currency: 'AED', active: true, sortOrder: 3, categoryId: 'demo-cg1', categoryName: 'Atelier services', slug: 'editorial-day-rate', imageKey: '', imageUrl: '', sku: 'KDT-EDIT-01' },
    ],
    checkout: { ordersEnabled: true, checkoutMode: 'deposit', taxRate: 5, depositPercent: 25, minOrderCents: 10000, successMessage: 'Thank you. The atelier will confirm your order within one business day.', statuses: ['new','confirmed','in_progress','ready','completed','cancelled'], customFields: [{ key: 'preferred_date', label: 'Preferred date', type: 'text', required: false }, { key: 'occasion', label: 'Occasion', type: 'text', required: false }] },
    discounts: [
      { id: 'demo-d1', code: 'WELCOME10', kind: 'percentage', value: 10, minOrderCents: 20000, startsAt: null, endsAt: '2027-03-31T23:59:00Z', usageLimit: 100, usageCount: 18, active: true, note: 'New client welcome offer' },
      { id: 'demo-d2', code: 'ATELIER750', kind: 'fixed_cart', value: 750, minOrderCents: 0, startsAt: null, endsAt: null, usageLimit: null, usageCount: 4, active: true, note: 'Set cart to AED 750' },
      { id: 'demo-d3', code: 'ONTHEHOUSE', kind: 'free', value: 0, minOrderCents: 0, startsAt: null, endsAt: '2027-01-31T23:59:00Z', usageLimit: 5, usageCount: 1, active: true, note: 'Complimentary cart for a private client' },
      { id: 'demo-d4', code: 'SUMMER20', kind: 'percentage', value: 20, minOrderCents: 0, startsAt: '2026-06-01T00:00:00Z', endsAt: '2026-08-31T23:59:00Z', usageLimit: null, usageCount: 42, active: false, note: 'Expired seasonal promotion' },
    ],
    orders: [
      { id: 'demo-o1', number: 'KDT-O-2026-000018', status: 'confirmed', currency: 'AED', subtotalCents: 77000, taxCents: 3850, totalCents: 80850, discountCents: 0, discountCode: '', depositCents: 20213, paymentStatus: 'deposit_paid', customerName: 'Noor Haddad', customerEmail: 'noor@example.com', createdAt: '2026-12-11T12:00:00Z', items: [{ description: 'Silk care ritual', quantity: 1, totalCents: 32000 }, { description: 'Bridal consultation', quantity: 1, totalCents: 45000 }] },
      { id: 'demo-o2', number: 'KDT-O-2026-000019', status: 'new', currency: 'AED', subtotalCents: 50000, taxCents: 2500, totalCents: 52500, discountCents: 0, discountCode: 'WELCOME10', depositCents: 13125, paymentStatus: 'pending', customerName: 'Sofia Rossi', customerEmail: 'sofia@example.com', createdAt: '2026-12-12T07:30:00Z', items: [{ description: 'Atelier gift card', quantity: 1, totalCents: 50000 }] },
      { id: 'demo-o3', number: 'KDT-O-2026-000020', status: 'completed', currency: 'AED', subtotalCents: 380000, taxCents: 19000, totalCents: 399000, discountCents: 399000, discountCode: 'ONTHEHOUSE', depositCents: 0, paymentStatus: 'not_required', customerName: 'Maya Chen', customerEmail: 'maya@example.com', createdAt: '2026-12-09T15:20:00Z', items: [{ description: 'Editorial day rate', quantity: 1, totalCents: 380000 }] },
    ],
    tenantSettings: { locale: 'en', localeOverrides: {} },
  },
};
const value = (r: RecordData, ...keys: string[]): unknown => keys.map(k => r[k]).find(v => v !== undefined && v !== null);
const text = (r: RecordData, keys: string[], fallback = '') => String(value(r, ...keys) ?? fallback);
const num = (r: RecordData, keys: string[], fallback = 0) => Number(value(r, ...keys) ?? fallback) || 0;
const nullableNum = (r: RecordData, keys: string[]) => { const v = value(r, ...keys); if (v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const rows = (x: unknown): RecordData[] => Array.isArray(x) ? x.filter(r => r && typeof r === 'object') as RecordData[] : [];
export function normalizeWorkspace(input: RecordData): WorkspaceData {
  const root = (input.data && typeof input.data === 'object' ? input.data : input) as RecordData;
  const b = root.brand && typeof root.brand === 'object' ? root.brand as RecordData : {};
  return {
    appointments: rows(root.appointments).map(r => ({ id: text(r, ['id']), customerId: text(r, ['customerId', 'customer_id']), customerName: text(r, ['customerName', 'customer_name', 'name']), customerEmail: text(r, ['customerEmail', 'customer_email', 'email']), serviceName: text(r, ['serviceName', 'service_name']), startsAt: text(r, ['startsAt', 'starts_at', 'start_at']), duration: num(r, ['duration', 'duration_minutes']), status: text(r, ['status'], 'Scheduled'), amount: num(r, ['amount', 'price']), currency: text(r, ['currency']).toUpperCase(), staffName: text(r, ['staffName', 'staff_name']) })),
    customers: rows(root.customers).map(r => ({ id: text(r, ['id']), name: text(r, ['name', 'full_name']), email: text(r, ['email']), phone: text(r, ['phone']), visits: num(r, ['visits', 'appointment_count']), totalSpent: num(r, ['totalSpent', 'total_spent']), joinedAt: text(r, ['joinedAt', 'joined_at', 'created_at']), status: text(r, ['status'], 'Active') })),
    services: rows(root.services).map(r => ({ id: text(r, ['id']), name: text(r, ['name']), category: text(r, ['category'], 'General'), description: text(r, ['description']), duration: num(r, ['duration', 'duration_minutes']), price: num(r, ['price', 'amount']), currency: text(r, ['currency']).toUpperCase(), bookings: num(r, ['bookings', 'booking_count']), revenue: nullableNum(r, ['revenue']), active: value(r, 'active', 'is_active') !== false })),
    invoices: rows(root.invoices).map(r => ({ id: text(r, ['id']), number: text(r, ['number', 'invoice_number', 'id']), customerName: text(r, ['customerName', 'customer_name']), customerEmail: text(r, ['customerEmail', 'customer_email']), serviceName: text(r, ['serviceName', 'service_name', 'description']), amount: num(r, ['amount', 'total', 'total_amount']), currency: text(r, ['currency']).toUpperCase(), status: text(r, ['status'], 'Draft'), issuedAt: text(r, ['issuedAt', 'issued_at', 'created_at']), dueAt: text(r, ['dueAt', 'due_at']) })),
    audit: rows(root.audit ?? root.auditEvents).map(r => ({ id: text(r, ['id']), timestamp: text(r, ['timestamp', 'created_at', 'occurred_at']), action: text(r, ['action']), actorName: text(r, ['actorName', 'actor_name']), actorEmail: text(r, ['actorEmail', 'actor_email']), sourceIp: text(r, ['sourceIp', 'source_ip']), outcome: text(r, ['outcome']), correlationId: text(r, ['correlationId', 'correlation_id']), hash: text(r, ['hash', 'event_hash']), previousHash: text(r, ['previousHash', 'previous_hash']), resource: text(r, ['resource', 'resource_id']), actorId: text(r, ['actorId', 'actor_id']), sessionId: text(r, ['sessionId', 'session_id']), sequence: text(r, ['sequence']), metadata: r.metadata && typeof r.metadata === 'object' ? r.metadata as RecordData : {} })),
    bans: rows(root.bans).map(r => ({ id: text(r, ['id']), cidr: text(r, ['cidr', 'network']), reason: text(r, ['reason']), expiresAt: value(r, 'expiresAt', 'expires_at') == null ? null : text(r, ['expiresAt', 'expires_at']), createdAt: text(r, ['createdAt', 'created_at']) })),
    sessions: rows(root.sessions).map(r => ({ id: text(r, ['id']), userName: text(r, ['userName', 'user_name', 'name', 'email']), userAgent: text(r, ['userAgent', 'user_agent']), sourceIp: text(r, ['sourceIp', 'source_ip']), createdAt: text(r, ['createdAt', 'created_at']), current: Boolean(value(r, 'current', 'is_current')) })),
    brand: { name: text(b, ['name', 'business_name'], 'KOKO DID THAT'), primary: text(b, ['primary', 'primary_color'], '#0D0D0D'), secondary: text(b, ['secondary', 'secondary_color'], '#F5EBE0'), accent: text(b, ['accent', 'accent_color'], '#D4AF37') },
    providers: rows(root.providers), releases: rows(root.releases).map(r => ({ id: text(r, ['id']), version: text(r, ['version']), publishedAt: text(r, ['publishedAt', 'published_at', 'created_at']), description: text(r, ['description', 'notes']) })),
    growth: normalizeGrowth(root.growth),
  };
}

function normalizeGrowth(input: unknown): GrowthData {
  const g = input && typeof input === 'object' ? input as RecordData : {};
  const obj = <T,>(value: unknown, fallback: T): T => value && typeof value === 'object' ? value as T : fallback;
  return {
    ...structuredClone(emptyGrowth),
    slides: rows(g.slides) as GrowthData['slides'],
    booking: obj(g.booking, null as GrowthData['booking']),
    windows: rows(g.windows) as GrowthData['windows'],
    exceptions: rows(g.exceptions) as GrowthData['exceptions'],
    slots: rows(g.slots) as GrowthData['slots'],
    quotes: rows(g.quotes) as GrowthData['quotes'],
    payments: rows(g.payments) as GrowthData['payments'],
    paymentSettings: obj(g.paymentSettings, null as GrowthData['paymentSettings']),
    emailSettings: obj(g.emailSettings, null as GrowthData['emailSettings']),
    templates: rows(g.templates) as GrowthData['templates'],
    emailLog: rows(g.emailLog) as GrowthData['emailLog'],
    announcements: rows(g.announcements) as GrowthData['announcements'],
    backups: rows(g.backups) as GrowthData['backups'],
    catalog: rows(g.catalog) as GrowthData['catalog'],
    checkout: obj(g.checkout, null as GrowthData['checkout']),
    discounts: rows(g.discounts) as GrowthData['discounts'],
    orders: rows(g.orders) as GrowthData['orders'],
    tenantSettings: obj(g.tenantSettings, { locale: 'en', localeOverrides: {} }),
    categories: rows(g.categories) as GrowthData['categories'],
    storage: rows(g.storage) as GrowthData['storage'],
    backupSettings: obj(g.backupSettings, null as GrowthData['backupSettings']),
    backupRuns: rows(g.backupRuns) as GrowthData['backupRuns'],
    users: rows(g.users) as GrowthData['users'],
    identityProviders: rows(g.identityProviders) as GrowthData['identityProviders'],
    emailTransports: rows(g.emailTransports) as GrowthData['emailTransports'],
    webhooks: rows(g.webhooks) as GrowthData['webhooks'],
    webhookDeliveries: rows(g.webhookDeliveries) as GrowthData['webhookDeliveries'],
    apiClients: rows(g.apiClients) as GrowthData['apiClients'],
  };
}
