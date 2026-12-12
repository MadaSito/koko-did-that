export type ReceiptData = {
 businessName: string; receiptNumber: string; paidAt: string; customerName: string; customerEmail: string;
 description: string; amount: string; currency: string; provider: string; paymentReference: string;
};
function latin(value: string): string {
 // Standard PDF fonts are WinAnsi. Preserve common punctuation and replace unsupported glyphs
 // rather than emitting a corrupt document. Receipt data remains available in the portal.
 return value.normalize('NFKD').replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function line(x1: number, y1: number, x2: number, y2: number, color = '0.82 0.78 0.70'): string {
 return `${color} RG 0.7 w ${x1} ${y1} m ${x2} ${y2} l S`;
}
function text(value: string, x: number, y: number, size = 10, font = 'F1', color = '0.18 0.18 0.17'): string {
 return `BT ${color} rg /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${latin(value)}) Tj ET`;
}
export function receiptPdf(data: ReceiptData): Uint8Array {
 const commands: string[] = [];
 commands.push('0.96 0.95 0.92 rg 0 0 595 842 re f');
 commands.push('1 1 1 rg 42 42 511 758 re f');
 commands.push('0.10 0.10 0.09 rg 42 742 511 58 re f');
 commands.push(text(data.businessName.toUpperCase(), 66, 772, 16, 'F2', '1 1 1'));
 commands.push(text('PAYMENT RECEIPT', 66, 754, 8, 'F1', '0.85 0.80 0.68'));
 commands.push(text('RECEIPT', 66, 700, 9, 'F2', '0.48 0.40 0.26'));
 commands.push(text(data.receiptNumber, 66, 680, 18, 'F2', '0.10 0.10 0.09'));
 commands.push(text(`Paid ${data.paidAt}`, 66, 662, 9, 'F1', '0.42 0.39 0.34'));
 commands.push(line(66, 640, 529, 640));
 commands.push(text('BILLED TO', 66, 614, 8, 'F2', '0.48 0.40 0.26'));
 commands.push(text(data.customerName || 'Client', 66, 594, 12, 'F2'));
 commands.push(text(data.customerEmail || '', 66, 578, 9, 'F1', '0.42 0.39 0.34'));
 commands.push(text('DESCRIPTION', 300, 614, 8, 'F2', '0.48 0.40 0.26'));
 commands.push(text(data.description.slice(0, 72), 300, 594, 10));
 commands.push(line(66, 556, 529, 556));
 commands.push(text('AMOUNT PAID', 66, 528, 8, 'F2', '0.48 0.40 0.26'));
 commands.push(text(`${data.currency} ${data.amount}`, 66, 498, 26, 'F2', '0.10 0.10 0.09'));
 commands.push(text('PAYMENT METHOD', 300, 528, 8, 'F2', '0.48 0.40 0.26'));
 commands.push(text(data.provider, 300, 508, 11));
 commands.push(text(`Reference ${data.paymentReference}`, 300, 490, 8, 'F1', '0.42 0.39 0.34'));
 commands.push(line(66, 456, 529, 456));
 commands.push(text('Thank you for choosing ' + data.businessName + '.', 66, 430, 11, 'F2'));
 commands.push(text('This receipt confirms a completed payment. Keep it for your records.', 66, 412, 9, 'F1', '0.42 0.39 0.34'));
 commands.push(line(66, 96, 529, 96));
 commands.push(text('Issued securely by the atelier portal. No card details are stored by this application.', 66, 78, 8, 'F1', '0.48 0.45 0.40'));
 commands.push(text('KOKO DID THAT', 66, 62, 7, 'F2', '0.58 0.48 0.28'));

 const content = commands.join('\n');
 const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
 ];
 let pdf = '%PDF-1.4\n';
 const offsets: number[] = [0];
 objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf, 'latin1')); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
 const xref = Buffer.byteLength(pdf, 'latin1');
 pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
 for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
 pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return new Uint8Array(Buffer.from(pdf, 'latin1'));
}
