import { GeneratedBill } from '../types';

export interface BillMessageLabels {
  billNumberLabel: string;
  businessLabel: string;
  customerLabel: string;
  billingPeriodLabel: string;
  generatedDateLabel: string;
  previousBalanceLabel: string;
  deliveriesTotalLabel: string;
  paymentsReceivedLabel: string;
  currentOutstandingLabel: string;
  paymentRowLabel: string;
}

export function formatBillShareMessage(bill: GeneratedBill, labels: BillMessageLabels): string {
  const lines: string[] = [
    `${bill.business_name}`,
    `${labels.billNumberLabel}: ${bill.bill_number}`,
    `${labels.customerLabel}: ${bill.customer_name} (${bill.customer_code})`,
    `${labels.billingPeriodLabel}: ${bill.period_start} to ${bill.period_end}`,
    `${labels.generatedDateLabel}: ${bill.generated_at.slice(0, 10)}`,
    '---',
  ];

  for (const item of bill.items) {
    if (item.tx_type === 'delivery') {
      lines.push(
        `${item.tx_date} · ${item.product_name_snapshot}: ${item.quantity} ${item.unit_snapshot} × ₹${item.unit_price_snapshot} = ₹${item.amount}`
      );
    } else {
      lines.push(`${item.tx_date} · ${labels.paymentRowLabel}: -₹${item.amount}`);
    }
  }

  lines.push('---');
  lines.push(`${labels.previousBalanceLabel}: ₹${bill.previous_balance.toFixed(2)}`);
  lines.push(`${labels.deliveriesTotalLabel}: ₹${bill.deliveries_total.toFixed(2)}`);
  lines.push(`${labels.paymentsReceivedLabel}: ₹${bill.payments_received.toFixed(2)}`);
  lines.push(`${labels.currentOutstandingLabel}: ₹${bill.current_outstanding.toFixed(2)}`);
  return lines.join('\n');
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function buildSingleImagePdf(jpegBytes: Uint8Array, imgW: number, imgH: number): Blob {
  // A4 portrait points: 595 x 842
  const pageW = 595;
  const pageH = 842;
  const enc = new TextEncoder();

  const objs: Uint8Array[] = [];
  const pushStr = (s: string) => objs.push(enc.encode(s));

  pushStr('%PDF-1.4\n');
  const offsets: number[] = [];
  let cursor = objs[0].length;

  const addObj = (parts: Array<string | Uint8Array>) => {
    offsets.push(cursor);
    for (const part of parts) {
      const bytes = typeof part === 'string' ? enc.encode(part) : part;
      objs.push(bytes);
      cursor += bytes.length;
    }
  };

  addObj(['1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n']);
  addObj(['2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n']);
  addObj([
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  ]);
  addObj([
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    jpegBytes,
    '\nendstream\nendobj\n',
  ]);

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  addObj([`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`]);

  const xrefStart = cursor;
  let xref = `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  objs.push(enc.encode(xref));

  const totalLen = objs.reduce((sum, b) => sum + b.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of objs) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return new Blob([out], { type: 'application/pdf' });
}

export async function downloadBillPdf(bill: GeneratedBill, labels: BillMessageLabels): Promise<void> {
  const width = 1190;
  const height = 1684;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // White crisp paper invoice surface
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = '#0D1322';
  ctx.fillRect(0, 0, width, 190);
  ctx.fillStyle = '#D4AF37';
  ctx.fillRect(0, 184, width, 6);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(bill.business_name, 70, 86);

  ctx.fillStyle = '#D4AF37';
  ctx.font = 'bold 24px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(`${labels.billNumberLabel}: ${bill.bill_number}`, 70, 134);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '22px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(`${labels.generatedDateLabel}: ${bill.generated_at.slice(0, 10)}`, width - 70, 134);
  ctx.textAlign = 'left';

  // Customer & Period Summary Box
  let y = 250;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.fillRect(70, y, width - 140, 130);
  ctx.strokeRect(70, y, width - 140, 130);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 28px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(`${labels.customerLabel}: ${bill.customer_name} (${bill.customer_code})`, 96, y + 52);

  ctx.fillStyle = '#475569';
  ctx.font = '24px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(`${labels.billingPeriodLabel}: ${bill.period_start}  →  ${bill.period_end}`, 96, y + 98);

  // 4-Metric Balance Strip
  y += 170;
  const metrics = [
    { label: labels.previousBalanceLabel, value: `₹${bill.previous_balance.toFixed(2)}` },
    { label: labels.deliveriesTotalLabel, value: `₹${bill.deliveries_total.toFixed(2)}` },
    { label: labels.paymentsReceivedLabel, value: `₹${bill.payments_received.toFixed(2)}` },
    { label: labels.currentOutstandingLabel, value: `₹${bill.current_outstanding.toFixed(2)}` },
  ];
  const cardW = (width - 140 - 45) / 4;
  metrics.forEach((m, i) => {
    const x = 70 + i * (cardW + 15);
    ctx.fillStyle = i === 3 ? '#0D1322' : '#F8FAFC';
    ctx.strokeStyle = i === 3 ? '#D4AF37' : '#CBD5E1';
    ctx.fillRect(x, y, cardW, 108);
    ctx.strokeRect(x, y, cardW, 108);
    ctx.fillStyle = i === 3 ? '#E2E8F0' : '#475569';
    ctx.font = '20px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(m.label, x + 16, y + 38);
    ctx.fillStyle = i === 3 ? '#E8CC75' : '#0F172A';
    ctx.font = 'bold 28px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(m.value, x + 16, y + 84);
  });

  // Table Header
  y += 155;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(70, y, width - 140, 48);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 21px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText('Date', 86, y + 32);
  ctx.fillText('Item / Description', 250, y + 32);
  ctx.fillText('Qty', 720, y + 32);
  ctx.fillText('Rate', 860, y + 32);
  ctx.textAlign = 'right';
  ctx.fillText('Amount', width - 86, y + 32);
  ctx.textAlign = 'left';

  y += 62;
  ctx.font = '21px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  const maxRows = 22;
  const visibleItems = bill.items.slice(0, maxRows);
  for (const item of visibleItems) {
    ctx.fillStyle = '#334155';
    ctx.fillText(item.tx_date, 86, y + 24);
    ctx.fillStyle = '#0F172A';
    const desc =
      item.tx_type === 'delivery'
        ? item.product_name_snapshot
        : labels.paymentRowLabel;
    ctx.fillText(desc.slice(0, 34), 250, y + 24);

    if (item.tx_type === 'delivery') {
      ctx.fillStyle = '#334155';
      ctx.fillText(`${item.quantity} ${item.unit_snapshot}`, 720, y + 24);
      ctx.fillText(`₹${item.unit_price_snapshot}`, 860, y + 24);
    } else {
      ctx.fillStyle = '#059669';
      ctx.fillText('—', 720, y + 24);
      ctx.fillText('—', 860, y + 24);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = item.tx_type === 'payment' ? '#059669' : '#0F172A';
    ctx.fillText(`${item.tx_type === 'payment' ? '-' : ''}₹${item.amount.toFixed(2)}`, width - 86, y + 24);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(70, y + 40);
    ctx.lineTo(width - 70, y + 40);
    ctx.stroke();

    y += 44;
  }

  if (bill.items.length > maxRows) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'italic 20px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(`+ ${bill.items.length - maxRows} additional ledger items`, 86, y + 24);
  }

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '18px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText('Generated via VaaniOS Customer Billing', 70, height - 54);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const b64 = dataUrl.split(',')[1];
  const jpegBytes = base64ToUint8Array(b64);
  const pdfBlob = buildSingleImagePdf(jpegBytes, width, height);

  const url = URL.createObjectURL(pdfBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${bill.bill_number}_${bill.customer_code}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
