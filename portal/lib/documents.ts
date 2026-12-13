export type DocumentKind = 'quote' | 'invoice';

export type DocumentBrand = {
  businessName: string;
  primaryColor: string;
  accentColor: string;
  secondaryColor: string;
};

export type DocumentLine = {
  description: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
};

export type BusinessDocument = {
  kind: DocumentKind;
  number: string;
  title: string;
  status: string;
  currency: string;
  brand: DocumentBrand;
  customerName: string;
  customerEmail: string;
  issuedAt: string | null;
  expiresAt: string | null;
  dueAt: string | null;
  paidAt: string | null;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  depositCents: number;
  amountDueCents: number;
  notes: string;
  items: DocumentLine[];
  publicUrl?: string;
};

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const WIN_ANSI_REPLACEMENTS: Record<string, string> = {
  '\u2018': "'", '\u2019': "'", '\u201a': "'", '\u201b': "'",
  '\u201c': '"', '\u201d': '"', '\u201e': '"', '\u201f': '"',
  '\u2013': '-', '\u2014': '-', '\u2212': '-', '\u2026': '...',
  '\u2022': '-', '\u00b7': '-', '\u00a0': ' ', '\u00ae': '(R)', '\u2122': '(TM)',
};

function latin(value: string): string {
  return String(value ?? '')
    .replace(/[\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f\u2013\u2014\u2212\u2026\u2022\u00b7\u00a0\u00ae\u2122]/g, ch => WIN_ANSI_REPLACEMENTS[ch] ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function hexColor(value: string, fallback: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value ?? ''));
  const hex = match?.[1] ?? fallback;
  return [0, 2, 4].map(index => (parseInt(hex.slice(index, index + 2), 16) / 255).toFixed(3)).join(' ');
}

function rect(x: number, y: number, width: number, height: number, color: string): string {
  return `${color} rg ${x} ${y} ${width} ${height} re f`;
}
function line(x1: number, y1: number, x2: number, y2: number, color = '0.82 0.78 0.70', width = 0.7): string {
  return `${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`;
}
function text(value: string, x: number, y: number, size = 10, font = 'F1', color = '0.18 0.18 0.17'): string {
  return `BT ${color} rg /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${latin(value)}) Tj ET`;
}
function rightText(value: string, right: number, y: number, size = 10, font = 'F1', color = '0.18 0.18 0.17'): string {
  const width = latin(value).length * size * (font === 'F2' ? 0.56 : 0.5);
  return text(value, Math.max(MARGIN, right - width), y, size, font, color);
}
function wrap(value: string, maxCharacters: number, maxLines = 4): string[] {
  const words = String(value ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharacters) { current = candidate; continue; }
    if (current) lines.push(current);
    current = word.length > maxCharacters ? `${word.slice(0, maxCharacters - 1)}…` : word;
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1] ?? '';
    lines[maxLines - 1] = `${last.slice(0, Math.max(0, maxCharacters - 1))}…`;
  }
  return lines.length ? lines : [''];
}
function money(cents: number, currency: string): string {
  const amount = Number.isFinite(cents) ? cents / 100 : 0;
  return `${currency || 'AED'} ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}
function day(value: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
function titleCase(value: string): string {
  return String(value ?? '').replace(/(^|\s)\S/g, ch => ch.toUpperCase());
}

type Page = { commands: string[] };

function firstPageHeader(document: BusinessDocument, primary: string, accent: string): Page {
  const page: Page = { commands: [] };
  page.commands.push(rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, '0.961 0.945 0.918'));
  page.commands.push(rect(0, PAGE_HEIGHT - 118, PAGE_WIDTH, 118, primary));
  page.commands.push(rect(MARGIN, PAGE_HEIGHT - 118, 3, 118, accent));
  page.commands.push(text(document.brand.businessName.toUpperCase(), MARGIN, PAGE_HEIGHT - 52, 18, 'F2', '1 1 1'));
  page.commands.push(text(document.kind === 'quote' ? 'BRANDED QUOTATION' : 'BRANDED INVOICE', MARGIN, PAGE_HEIGHT - 72, 8.5, 'F1', accent));
  page.commands.push(text(document.kind === 'quote' ? 'QUOTE' : 'INVOICE', MARGIN, PAGE_HEIGHT - 96, 8, 'F2', '1 1 1'));
  page.commands.push(rightText(document.number, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 96, 9, 'F2', '1 1 1'));
  return page;
}

function continuationHeader(document: BusinessDocument, primary: string, accent: string): Page {
  const page: Page = { commands: [] };
  page.commands.push(rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, '0.961 0.945 0.918'));
  page.commands.push(rect(0, PAGE_HEIGHT - 58, PAGE_WIDTH, 58, primary));
  page.commands.push(text(document.brand.businessName.toUpperCase(), MARGIN, PAGE_HEIGHT - 34, 11, 'F2', '1 1 1'));
  page.commands.push(rightText(`${document.kind === 'quote' ? 'QUOTE' : 'INVOICE'} ${document.number}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 34, 8, 'F1', accent));
  return page;
}

function footer(page: Page, document: BusinessDocument, pageNumber: number, pageCount: number, accent: string): void {
  page.commands.push(line(MARGIN, 52, PAGE_WIDTH - MARGIN, 52));
  page.commands.push(text(`${document.brand.businessName} · ${document.kind === 'quote' ? 'Quotation' : 'Invoice'} ${document.number}`, MARGIN, 37, 7.5, 'F1', '0.45 0.42 0.37'));
  page.commands.push(rightText(`Page ${pageNumber} of ${pageCount}`, PAGE_WIDTH - MARGIN, 37, 7.5, 'F1', '0.45 0.42 0.37'));
  page.commands.push(text('Generated securely by the atelier portal. No card details are stored by this application.', MARGIN, 25, 6.8, 'F1', accent));
}

export function businessDocumentPdf(document: BusinessDocument): Uint8Array {
  const primary = hexColor(document.brand.primaryColor, '174F46');
  const accent = hexColor(document.brand.accentColor, 'D6A54A');
  const ink = '0.12 0.12 0.11';
  const muted = '0.44 0.41 0.36';
  const goldText = '0.48 0.40 0.26';
  const pages: Page[] = [firstPageHeader(document, primary, accent)];
  let page = pages[0];
  let y = PAGE_HEIGHT - 158;

  page.commands.push(text(titleCase(document.title || document.kind), MARGIN, y, 22, 'F2', ink));
  y -= 20;
  page.commands.push(text(`${document.kind === 'quote' ? 'Prepared' : 'Issued'} ${day(document.issuedAt) || day(new Date().toISOString())}`, MARGIN, y, 8.5, 'F1', muted));
  const statusLabel = titleCase(document.status);
  const statusWidth = Math.max(58, statusLabel.length * 5.5 + 20);
  page.commands.push(rect(PAGE_WIDTH - MARGIN - statusWidth, y - 4, statusWidth, 18, accent));
  page.commands.push(text(statusLabel.toUpperCase(), PAGE_WIDTH - MARGIN - statusWidth + 10, y + 1, 7.5, 'F2', ink));

  y -= 38;
  page.commands.push(line(MARGIN, y, PAGE_WIDTH - MARGIN, y));
  y -= 24;
  page.commands.push(text('PREPARED FOR', MARGIN, y, 7.5, 'F2', goldText));
  page.commands.push(text('DOCUMENT DETAILS', 330, y, 7.5, 'F2', goldText));
  y -= 17;
  page.commands.push(text(document.customerName || 'Client', MARGIN, y, 12, 'F2', ink));
  page.commands.push(text(`Issued: ${day(document.issuedAt) || '—'}`, 330, y, 9, 'F1', ink));
  y -= 14;
  page.commands.push(text(document.customerEmail || '', MARGIN, y, 8.5, 'F1', muted));
  if (document.kind === 'quote') {
    page.commands.push(text(`Valid until: ${day(document.expiresAt) || 'No expiry'}`, 330, y, 9, 'F1', ink));
  } else {
    page.commands.push(text(`Due: ${day(document.dueAt) || 'On receipt'}`, 330, y, 9, 'F1', ink));
    if (document.paidAt) page.commands.push(text(`Paid: ${day(document.paidAt)}`, 330, y - 14, 8.5, 'F1', goldText));
  }
  y -= 30;
  page.commands.push(line(MARGIN, y, PAGE_WIDTH - MARGIN, y));
  y -= 24;

  // Line-item table header.
  page.commands.push(rect(MARGIN, y - 4, CONTENT_WIDTH, 22, '0.90 0.88 0.83'));
  page.commands.push(text('DESCRIPTION', MARGIN + 10, y + 3, 7.5, 'F2', goldText));
  page.commands.push(rightText('QTY', 445, y + 3, 7.5, 'F2', goldText));
  page.commands.push(rightText('UNIT', 505, y + 3, 7.5, 'F2', goldText));
  page.commands.push(rightText('TOTAL', PAGE_WIDTH - MARGIN - 8, y + 3, 7.5, 'F2', goldText));
  y -= 24;

  for (const item of document.items) {
    const descriptionLines = wrap(item.description, 48, 3);
    const rowHeight = Math.max(26, descriptionLines.length * 11 + 12);
    if (y - rowHeight < 180) {
      pages.push(continuationHeader(document, primary, accent));
      page = pages[pages.length - 1];
      y = PAGE_HEIGHT - 90;
      page.commands.push(rect(MARGIN, y - 4, CONTENT_WIDTH, 22, '0.90 0.88 0.83'));
      page.commands.push(text('DESCRIPTION (CONTINUED)', MARGIN + 10, y + 3, 7.5, 'F2', goldText));
      page.commands.push(rightText('QTY', 445, y + 3, 7.5, 'F2', goldText));
      page.commands.push(rightText('UNIT', 505, y + 3, 7.5, 'F2', goldText));
      page.commands.push(rightText('TOTAL', PAGE_WIDTH - MARGIN - 8, y + 3, 7.5, 'F2', goldText));
      y -= 24;
    }
    descriptionLines.forEach((entry, index) => page.commands.push(text(entry, MARGIN + 10, y - index * 11, 8.8, 'F1', ink)));
    page.commands.push(rightText(String(item.quantity), 445, y, 8.8, 'F1', ink));
    page.commands.push(rightText(money(item.unitPriceCents, document.currency), 505, y, 8.8, 'F1', ink));
    page.commands.push(rightText(money(item.totalCents, document.currency), PAGE_WIDTH - MARGIN - 8, y, 8.8, 'F2', ink));
    y -= rowHeight;
    page.commands.push(line(MARGIN, y + 7, PAGE_WIDTH - MARGIN, y + 7, '0.90 0.88 0.83', 0.5));
  }

  if (y < 300) {
    pages.push(continuationHeader(document, primary, accent));
    page = pages[pages.length - 1];
    y = PAGE_HEIGHT - 90;
  }

  // Totals.
  y -= 12;
  const totalX = 330;
  const rows: Array<[string, string, boolean]> = [
    ['Subtotal', money(document.subtotalCents, document.currency), false],
    ...(document.taxCents > 0 ? [['Tax', money(document.taxCents, document.currency), false] as [string, string, boolean]] : []),
    ['Total', money(document.totalCents, document.currency), true],
  ];
  if (document.kind === 'quote' && document.depositCents > 0) rows.push(['Deposit to accept', money(document.depositCents, document.currency), false]);
  if (document.kind === 'invoice') rows.push([document.paidAt ? 'Paid in full' : 'Amount due', money(document.paidAt ? 0 : document.amountDueCents, document.currency), true]);
  for (const [label, value, strong] of rows) {
    if (strong) {
      page.commands.push(line(totalX, y + 10, PAGE_WIDTH - MARGIN, y + 10, '0.82 0.78 0.70'));
      page.commands.push(text(label, totalX, y - 2, 10, 'F2', goldText));
      page.commands.push(rightText(value, PAGE_WIDTH - MARGIN, y - 2, 11, 'F2', ink));
      y -= 24;
    } else {
      page.commands.push(text(label, totalX, y, 9, 'F1', muted));
      page.commands.push(rightText(value, PAGE_WIDTH - MARGIN, y, 9, 'F1', ink));
      y -= 16;
    }
  }

  // Notes and secure payment link.
  if (document.notes) {
    if (y < 150) {
      pages.push(continuationHeader(document, primary, accent));
      page = pages[pages.length - 1];
      y = PAGE_HEIGHT - 90;
    }
    y -= 18;
    page.commands.push(text('NOTES', MARGIN, y, 7.5, 'F2', goldText));
    y -= 15;
    for (const entry of wrap(document.notes, 82, 6)) {
      page.commands.push(text(entry, MARGIN, y, 8.8, 'F1', muted));
      y -= 12;
    }
  }
  if (document.publicUrl) {
    if (y < 110) {
      pages.push(continuationHeader(document, primary, accent));
      page = pages[pages.length - 1];
      y = PAGE_HEIGHT - 90;
    }
    y -= 18;
    page.commands.push(text(document.kind === 'quote' ? 'REVIEW AND ACCEPT ONLINE' : 'VIEW AND PAY ONLINE', MARGIN, y, 7.5, 'F2', goldText));
    y -= 14;
    for (const entry of wrap(document.publicUrl, 90, 2)) {
      page.commands.push(text(entry, MARGIN, y, 7.8, 'F1', '0.30 0.30 0.28'));
      y -= 10;
    }
  }
  page.commands.push(rect(MARGIN, 72, CONTENT_WIDTH, 1.5, accent));

  const pageCount = pages.length;
  pages.forEach((entry, index) => footer(entry, document, index + 1, pageCount, goldText));

  // PDF object assembly.
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const fontF1 = 3 + pageCount * 2;
  const fontF2 = fontF1 + 1;
  const pageObjectIds = pages.map((_entry, index) => 3 + index * 2);
  objects.push(`<< /Type /Pages /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`);
  pages.forEach((entry, index) => {
    const contentId = 4 + index * 2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontF1} 0 R /F2 ${fontF2} 0 R >> >> /Contents ${contentId} 0 R >>`);
    const content = entry.commands.join('\n');
    objects.push(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index++) pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'latin1'));
}

export function documentFilename(kind: DocumentKind, number: string): string {
  const safe = String(number || kind).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.\-]+|[.\-]+$/g, '').slice(0, 80);
  return `${safe || (kind === 'quote' ? 'quote' : 'invoice')}.pdf`;
}
