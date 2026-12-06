import { formatINR } from '../shared/money.ts';
import type { CustomerStatementDTO, Locale } from '../shared/types.ts';

export interface StatementExportLabels {
  title: string;
  categoryLabel: string;
  mobileLabel: string;
  customerLabel: string;
  periodLabel: string;
  openingLabel: string;
  totalBilledLabel: string;
  totalPaidLabel: string;
  closingLabel: string;
  dateCol: string;
  descCol: string;
  debitCol: string;
  creditCol: string;
  balCol: string;
  emptyLabel: string;
  scanToPayLabel: string;
  footerBilingual: string;
  creditSaleLabel: string;
  paymentLabel: string;
  returnLabel: string;
}

export interface StatementPngParams {
  shopName: string;
  shopMobile: string;
  upiId: string;
  logoUrl: string | null;
  qrSrc: string | null;
  locale: Locale;
  statement: CustomerStatementDTO;
  labels: StatementExportLabels;
}

function loadImageSafe(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawDashedRule(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number) {
  ctx.save();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

export async function renderCustomerStatementPng(params: StatementPngParams): Promise<Blob> {
  const { shopName, shopMobile, upiId, logoUrl, qrSrc, locale, statement, labels } = params;
  const [logoImg, qrImg] = await Promise.all([loadImageSafe(logoUrl), loadImageSafe(qrSrc)]);

  const width = 800;
  const padX = 48;
  const innerW = width - padX * 2;
  const teethHeight = 14;
  const toothW = 19;

  const rows = statement.transactions;
  const rowCountHeight = rows.length === 0 ? 52 : rows.length * 42 + 12;

  let totalH = 44; // top margin + teeth
  if (logoImg) totalH += 104;
  totalH += 40; // shop name
  totalH += 26; // category
  totalH += 26; // mobile
  totalH += 28; // divider
  totalH += 34; // statement title
  totalH += 28; // customer
  totalH += 28; // period
  totalH += 24; // divider
  totalH += 134; // opening / billed / paid / closing summary box
  totalH += 28; // table header
  totalH += 14; // line
  totalH += rowCountHeight;
  totalH += 24; // divider
  if (qrImg) {
    totalH += 28 + 206;
  }
  if (upiId) {
    totalH += 28;
  }
  totalH += 56; // bilingual footer
  totalH += 44; // bottom teeth

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 0, width, totalH);

  const paperTop = 20;
  const paperBottom = totalH - 20;
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(20, paperTop + teethHeight);
  for (let x = 20; x < width - 20; x += toothW) {
    ctx.lineTo(x + toothW / 2, paperTop);
    ctx.lineTo(Math.min(x + toothW, width - 20), paperTop + teethHeight);
  }
  ctx.lineTo(width - 20, paperBottom - teethHeight);
  for (let x = width - 20; x > 20; x -= toothW) {
    ctx.lineTo(x - toothW / 2, paperBottom);
    ctx.lineTo(Math.max(x - toothW, 20), paperBottom - teethHeight);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  let y = paperTop + teethHeight + 24;

  if (logoImg) {
    const maxDim = 88;
    const ratio = Math.min(maxDim / logoImg.width, maxDim / logoImg.height, 1);
    const dw = Math.round(logoImg.width * ratio);
    const dh = Math.round(logoImg.height * ratio);
    ctx.drawImage(logoImg, Math.round((width - dw) / 2), y, dw, dh);
    y += 104;
  }

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = '700 30px "Plus Jakarta Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(shopName, width / 2, y + 24, innerW);
  y += 38;

  ctx.fillStyle = '#475569';
  ctx.font = '500 19px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(labels.categoryLabel, width / 2, y + 18, innerW);
  y += 26;

  ctx.font = '500 19px "JetBrains Mono", monospace';
  ctx.fillText(`${labels.mobileLabel}: ${shopMobile}`, width / 2, y + 18, innerW);
  y += 28;

  drawDashedRule(ctx, padX, width - padX, y + 8);
  y += 26;

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "Plus Jakarta Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(labels.title.toUpperCase(), width / 2, y + 20, innerW);
  y += 34;

  const drawMeta = (k: string, v: string) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '500 19px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(k, padX, y + 18);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 19px "JetBrains Mono", "Noto Sans Tamil", monospace';
    ctx.fillText(v, width - padX, y + 18, innerW * 0.65);
    y += 28;
  };

  drawMeta(
    labels.customerLabel,
    `${statement.customer.name} (${statement.customer.mobile})`,
  );
  drawMeta(labels.periodLabel, `${statement.startDate} → ${statement.endDate}`);

  // Summary box
  y += 8;
  ctx.save();
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.fillRect(padX, y, innerW, 122);
  ctx.strokeRect(padX, y, innerW, 122);
  ctx.restore();

  const drawSumRow = (label: string, val: string, bold = false, ry = 0) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = bold ? '#0F172A' : '#334155';
    ctx.font = bold
      ? '700 21px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif'
      : '500 18px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(label, padX + 16, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = bold
      ? '700 22px "JetBrains Mono", monospace'
      : '600 19px "JetBrains Mono", monospace';
    ctx.fillText(val, width - padX - 16, ry);
  };

  drawSumRow(labels.openingLabel, formatINR(statement.openingBalancePaise), false, y + 26);
  drawSumRow(labels.totalBilledLabel, `+${formatINR(statement.totalDebitsPaise)}`, false, y + 54);
  drawSumRow(labels.totalPaidLabel, `-${formatINR(statement.totalCreditsPaise)}`, false, y + 82);
  drawSumRow(labels.closingLabel, formatINR(statement.closingBalancePaise), true, y + 112);

  y += 138;

  // Table header
  const colDateX = padX;
  const colDescX = padX + 116;
  const colBillRight = width - padX - 190;
  const colPaidRight = width - padX - 96;
  const colBalRight = width - padX;

  ctx.fillStyle = '#475569';
  ctx.font = '700 15px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(labels.dateCol.toUpperCase(), colDateX, y + 16);
  ctx.fillText(labels.descCol.toUpperCase(), colDescX, y + 16);
  ctx.textAlign = 'right';
  ctx.fillText(labels.debitCol, colBillRight, y + 16);
  ctx.fillText(labels.creditCol, colPaidRight, y + 16);
  ctx.fillText(labels.balCol.toUpperCase(), colBalRight, y + 16);
  y += 24;

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  y += 14;

  if (rows.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'center';
    ctx.font = '500 18px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(labels.emptyLabel, width / 2, y + 24, innerW);
    y += 52;
  } else {
    for (const tx of rows) {
      let desc =
        tx.type === 'credit_sale'
          ? labels.creditSaleLabel
          : tx.type === 'payment_received'
            ? labels.paymentLabel
            : labels.returnLabel;
      if (tx.itemNameSnapshot) {
        const parts = tx.itemNameSnapshot.split(' / ');
        const localizedItem =
          parts.length === 2 ? (locale === 'ta' ? parts[1] : parts[0]).trim() : tx.itemNameSnapshot;
        desc = tx.qty ? `${localizedItem} × ${tx.qty}` : localizedItem;
      } else if (tx.note) {
        desc = `${desc}: ${tx.note}`;
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#475569';
      ctx.font = '500 16px "JetBrains Mono", monospace';
      ctx.fillText(tx.date.slice(5), colDateX, y + 18);

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 17px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
      ctx.fillText(desc, colDescX, y + 18, colBillRight - colDescX - 110);

      ctx.textAlign = 'right';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      if (tx.balanceDeltaPaise > 0) {
        ctx.fillStyle = '#0F172A';
        ctx.fillText(formatINR(tx.amountPaise), colBillRight, y + 18);
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('-', colPaidRight, y + 18);
      } else {
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('-', colBillRight, y + 18);
        ctx.fillStyle = '#047857';
        ctx.fillText(formatINR(tx.amountPaise), colPaidRight, y + 18);
      }

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.fillText(formatINR(tx.runningBalancePaise), colBalRight, y + 18);

      y += 42;
    }
    y += 12;
  }

  drawDashedRule(ctx, padX, width - padX, y + 6);
  y += 24;

  ctx.textAlign = 'center';
  if (qrImg) {
    ctx.fillStyle = '#334155';
    ctx.font = '600 18px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(labels.scanToPayLabel, width / 2, y + 16, innerW);
    y += 28;

    const qrSize = 186;
    const qrX = Math.round((width - qrSize) / 2);
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.fillRect(qrX - 6, y, qrSize + 12, qrSize + 12);
    ctx.strokeRect(qrX - 6, y, qrSize + 12, qrSize + 12);
    ctx.drawImage(qrImg, qrX, y + 6, qrSize, qrSize);
    ctx.restore();
    y += qrSize + 22;
  }

  if (upiId) {
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 19px "JetBrains Mono", monospace';
    ctx.fillText(`UPI: ${upiId}`, width / 2, y + 16, innerW);
    y += 28;
  }

  ctx.fillStyle = '#334155';
  ctx.font = '600 18px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(labels.footerBilingual, width / 2, y + 24, innerW);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('statement_canvas_failed'));
      },
      'image/png',
    );
  });
}
