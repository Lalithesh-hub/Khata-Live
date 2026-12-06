import QRCode from 'qrcode';
import { formatINR } from '../shared/money.ts';
import type { ComputedReceipt } from '../shared/receipt.ts';

export interface ReceiptExportLabels {
  categoryLabel: string;
  mobileLabel: string;
  receiptIdLabel: string;
  dateTimeLabel: string;
  cashierLabel: string;
  customerLabel: string;
  modeLabel: string;
  itemCol: string;
  qtyCol: string;
  rateCol: string;
  totalCol: string;
  subtotalLabel: string;
  roundOffLabel: string;
  grandTotalLabel: string;
  prevBalanceLabel: string;
  currentBillLabel: string;
  totalDueLabel: string;
  scanToPayLabel: string;
  footerBilingual: string;
}

export interface ReceiptPngParams {
  shopName: string;
  cashierName: string;
  customerName: string | null;
  customerMobile: string | null;
  upiId: string;
  logoUrl: string | null;
  qrSrc: string | null;
  computed: ComputedReceipt;
  labels: ReceiptExportLabels;
}

export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: 280,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(current);

  // Truncate if still too long
  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
  const lastIdx = lines.length - 1;
  while (ctx.measureText(lines[lastIdx]).width > maxWidth && lines[lastIdx].length > 3) {
    lines[lastIdx] = `${lines[lastIdx].slice(0, -2)}…`;
  }
  return lines;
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

export async function renderThermalReceiptPng(params: ReceiptPngParams): Promise<Blob> {
  const { shopName, cashierName, customerName, customerMobile, upiId, logoUrl, qrSrc, computed, labels } =
    params;

  const [logoImg, qrImg] = await Promise.all([loadImageSafe(logoUrl), loadImageSafe(qrSrc)]);

  const width = 760;
  const padX = 48;
  const innerW = width - padX * 2;
  const teethHeight = 14;
  const toothW = 19;

  // Measure height with a scratch context first
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d')!;

  mCtx.font = '600 22px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  const itemLines = wrapText(mCtx, computed.lineItem.name, 290, 3);

  let totalH = 44; // top margin + teeth
  if (logoImg) totalH += 108;
  totalH += 40; // shop name
  totalH += 28; // category
  totalH += 28; // mobile
  totalH += 34; // divider

  // Metadata rows
  totalH += 30; // Receipt ID + Mode badge
  totalH += 28; // Date & Time
  totalH += 28; // Cashier
  if (customerName) totalH += 28;
  totalH += 30; // divider

  // Table header + line item
  totalH += 32; // column titles
  totalH += 18; // thin rule
  totalH += Math.max(36, itemLines.length * 28 + 12);
  totalH += 26; // divider

  // Totals section
  totalH += 30; // subtotal
  totalH += 30; // discount/round-off
  totalH += 18; // rule
  totalH += 46; // grand total

  // Credit ledger box
  if (computed.creditBreakdown) {
    totalH += 24;
    totalH += 136;
  }

  // QR / UPI footer
  totalH += 28; // divider
  if (qrImg) {
    totalH += 32; // Scan to pay
    totalH += 236; // QR box
  } else {
    totalH += 32;
  }
  if (upiId) {
    totalH += 30;
  }
  totalH += 56; // bilingual footer
  totalH += 44; // bottom teeth + outer margin

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d')!;

  // Soft outer backdrop
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 0, width, totalH);

  // Thermal paper body with perforated sawtooth top and bottom edges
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

  // Logo
  if (logoImg) {
    const maxDim = 92;
    const ratio = Math.min(maxDim / logoImg.width, maxDim / logoImg.height, 1);
    const dw = Math.round(logoImg.width * ratio);
    const dh = Math.round(logoImg.height * ratio);
    const dx = Math.round((width - dw) / 2);
    ctx.drawImage(logoImg, dx, y, dw, dh);
    y += 108;
  }

  // Shop header
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = '700 32px "Plus Jakarta Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(shopName, width / 2, y + 26, innerW);
  y += 40;

  ctx.fillStyle = '#475569';
  ctx.font = '500 20px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(labels.categoryLabel, width / 2, y + 18, innerW);
  y += 28;

  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(`${labels.mobileLabel}: ${computed.shopMobile}`, width / 2, y + 18, innerW);
  y += 30;

  drawDashedRule(ctx, padX, width - padX, y + 10);
  y += 28;

  // Metadata + Payment mode stamp
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`${labels.receiptIdLabel}: ${computed.receiptId}`, padX, y + 20);

  // Payment mode stamp on right
  ctx.font = '700 18px "JetBrains Mono", "Noto Sans Tamil", monospace';
  const modeText = labels.modeLabel.toUpperCase();
  const badgeW = Math.min(ctx.measureText(modeText).width + 24, 300);
  const badgeX = width - padX - badgeW;
  ctx.save();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.strokeRect(badgeX, y - 2, badgeW, 30);
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.fillText(modeText, badgeX + badgeW / 2, y + 19, badgeW - 12);
  ctx.restore();
  y += 38;

  const drawMetaRow = (label: string, val: string) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '500 20px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(label, padX, y + 18);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 20px "JetBrains Mono", "Noto Sans Tamil", monospace';
    ctx.fillText(val, width - padX, y + 18, innerW * 0.62);
    y += 28;
  };

  drawMetaRow(labels.dateTimeLabel, computed.dateTimeLabel);
  drawMetaRow(labels.cashierLabel, cashierName);
  if (customerName) {
    drawMetaRow(
      labels.customerLabel,
      customerMobile ? `${customerName} (${customerMobile})` : customerName,
    );
  }

  drawDashedRule(ctx, padX, width - padX, y + 10);
  y += 28;

  // Itemized table header
  const colItemX = padX;
  const colQtyRight = padX + 410;
  const colRateRight = padX + 540;
  const colTotalRight = width - padX;

  ctx.fillStyle = '#475569';
  ctx.font = '700 18px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(labels.itemCol.toUpperCase(), colItemX, y + 18);
  ctx.textAlign = 'right';
  ctx.fillText(labels.qtyCol.toUpperCase(), colQtyRight, y + 18);
  ctx.fillText(labels.rateCol.toUpperCase(), colRateRight, y + 18);
  ctx.fillText(labels.totalCol.toUpperCase(), colTotalRight, y + 18);
  y += 28;

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  y += 14;

  // Item row
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 22px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.textAlign = 'left';
  itemLines.forEach((line, idx) => {
    ctx.fillText(line, colItemX, y + 20 + idx * 28);
  });

  ctx.font = '500 21px "JetBrains Mono", "Noto Sans Tamil", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(computed.lineItem.qtyLabel, colQtyRight, y + 20);
  ctx.fillText(formatINR(computed.lineItem.ratePaise), colRateRight, y + 20);
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(formatINR(computed.lineItem.totalPaise), colTotalRight, y + 20);

  y += Math.max(36, itemLines.length * 28 + 8);
  drawDashedRule(ctx, padX, width - padX, y + 6);
  y += 24;

  // Totals
  const drawTotalRow = (label: string, val: string, bold = false) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = bold ? '#0F172A' : '#475569';
    ctx.font = bold
      ? '700 26px "Plus Jakarta Sans", "Noto Sans Tamil", system-ui, sans-serif'
      : '500 20px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(label, padX, y + 22);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = bold
      ? '700 28px "JetBrains Mono", monospace'
      : '600 21px "JetBrains Mono", monospace';
    ctx.fillText(val, width - padX, y + 22);
    y += bold ? 42 : 30;
  };

  drawTotalRow(labels.subtotalLabel, formatINR(computed.subtotalPaise));
  drawTotalRow(
    labels.roundOffLabel,
    computed.roundOffPaise === 0
      ? formatINR(0)
      : `${computed.roundOffPaise > 0 ? '+' : ''}${formatINR(computed.roundOffPaise)}`,
  );

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y + 4);
  ctx.lineTo(width - padX, y + 4);
  ctx.stroke();
  y += 14;

  drawTotalRow(labels.grandTotalLabel, formatINR(computed.grandTotalPaise), true);

  // Credit Udhaar balance box
  if (computed.creditBreakdown) {
    y += 12;
    ctx.save();
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.fillRect(padX, y, innerW, 118);
    ctx.strokeRect(padX, y, innerW, 118);
    ctx.restore();

    let cy = y + 14;
    const drawCreditLine = (label: string, val: string, isBold = false) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = isBold ? '#0F172A' : '#334155';
      ctx.font = isBold
        ? '700 22px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif'
        : '500 19px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
      ctx.fillText(label, padX + 16, cy + 20);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = isBold
        ? '700 23px "JetBrains Mono", monospace'
        : '600 20px "JetBrains Mono", monospace';
      ctx.fillText(val, width - padX - 16, cy + 20);
      cy += isBold ? 34 : 30;
    };

    drawCreditLine(labels.prevBalanceLabel, formatINR(computed.creditBreakdown.previousBalancePaise));
    drawCreditLine(
      labels.currentBillLabel,
      computed.creditBreakdown.isPayment
        ? `-${formatINR(computed.creditBreakdown.currentBillPaise)}`
        : formatINR(computed.creditBreakdown.currentBillPaise),
    );
    drawCreditLine(labels.totalDueLabel, formatINR(computed.creditBreakdown.totalOutstandingPaise), true);
    y += 132;
  }

  drawDashedRule(ctx, padX, width - padX, y + 10);
  y += 28;

  // Footer QR + UPI + Bilingual message
  ctx.textAlign = 'center';
  if (qrImg) {
    ctx.fillStyle = '#334155';
    ctx.font = '600 20px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
    ctx.fillText(labels.scanToPayLabel, width / 2, y + 18, innerW);
    y += 30;

    const qrSize = 216;
    const qrX = Math.round((width - qrSize) / 2);
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.fillRect(qrX - 8, y, qrSize + 16, qrSize + 16);
    ctx.strokeRect(qrX - 8, y, qrSize + 16, qrSize + 16);
    ctx.drawImage(qrImg, qrX, y + 8, qrSize, qrSize);
    ctx.restore();
    y += qrSize + 24;
  }

  if (upiId) {
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(`UPI: ${upiId}`, width / 2, y + 18, innerW);
    y += 30;
  }

  ctx.fillStyle = '#334155';
  ctx.font = '600 20px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif';
  ctx.fillText(labels.footerBilingual, width / 2, y + 26, innerW);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('canvas_export_failed'));
      },
      'image/png',
    );
  });
  return blob;
}
