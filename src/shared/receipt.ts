import { paiseToRupees } from './money.ts';
import type {
  CustomerDTO,
  EntryDTO,
  ItemDTO,
  Locale,
  ShopDTO,
  ShopSettingsDTO,
} from './types.ts';

export type ReceiptModeKey =
  | 'paidCash'
  | 'paidUpi'
  | 'creditDue'
  | 'creditPending'
  | 'creditReversed'
  | 'creditRejected'
  | 'paymentReceived'
  | 'expensePaid'
  | 'refundVoucher';

export interface ReceiptLineItem {
  name: string;
  qtyLabel: string;
  ratePaise: number;
  totalPaise: number;
}

export interface CreditBreakdown {
  previousBalancePaise: number;
  currentBillPaise: number;
  totalOutstandingPaise: number;
  isPayment: boolean;
}

export interface ComputedReceipt {
  receiptId: string;
  dateTimeLabel: string;
  shopMobile: string;
  modeKey: ReceiptModeKey;
  lineItem: ReceiptLineItem;
  subtotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  creditBreakdown: CreditBreakdown | null;
  upiQrPayAmountPaise: number;
}

export function formatReceiptId(entryId: string): string {
  let hash = 2166136261;
  for (let i = 0; i < entryId.length; i++) {
    hash ^= entryId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 1000 + (Math.abs(hash) % 9000);
  return `#KL-${num}`;
}

export function formatReceiptDateTime(
  createdAt: string,
  fallbackDate: string,
  locale: Locale,
): string {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return fallbackDate;
  }
  try {
    return new Intl.DateTimeFormat(locale === 'ta' ? 'ta-IN' : 'en-IN', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(parsed);
  } catch {
    return fallbackDate;
  }
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  shopName: string;
  amountPaise: number;
  receiptId: string;
}): string {
  const pa = encodeURIComponent(params.upiId.trim());
  const pn = encodeURIComponent(params.shopName.trim() || 'Shop');
  const tn = encodeURIComponent(`Bill ${params.receiptId}`);
  const amPart =
    params.amountPaise > 0
      ? `&am=${encodeURIComponent(paiseToRupees(params.amountPaise).toFixed(2))}`
      : '';
  return `upi://pay?pa=${pa}&pn=${pn}${amPart}&cu=INR&tn=${tn}`;
}

export function resolveReceiptItemName(
  entry: EntryDTO,
  matchedItem: ItemDTO | null,
  locale: Locale,
  fallbackLabel: string,
): string {
  if (matchedItem) {
    return locale === 'ta' ? matchedItem.nameTa : matchedItem.nameEn;
  }
  if (entry.itemNameSnapshot) {
    const parts = entry.itemNameSnapshot.split(' / ');
    if (parts.length === 2) {
      return (locale === 'ta' ? parts[1] : parts[0]).trim() || entry.itemNameSnapshot;
    }
    return entry.itemNameSnapshot;
  }
  if (entry.note && entry.note.trim()) {
    return entry.note.trim();
  }
  return fallbackLabel;
}

export function resolveReceiptModeKey(entry: EntryDTO): ReceiptModeKey {
  if (entry.status === 'reversed') return 'creditReversed';
  if (entry.status === 'rejected') return 'creditRejected';
  if (entry.type === 'cash_sale') return 'paidCash';
  if (entry.type === 'upi_sale') return 'paidUpi';
  if (entry.type === 'payment_received') return 'paymentReceived';
  if (entry.type === 'expense') return 'expensePaid';
  if (entry.type === 'sale_return') return 'refundVoucher';
  if (entry.status === 'pending') return 'creditPending';
  return 'creditDue';
}

export function computeReceipt(params: {
  entry: EntryDTO;
  shop: ShopDTO;
  settings: ShopSettingsDTO;
  customer: CustomerDTO | null;
  matchedItem: ItemDTO | null;
  locale: Locale;
  fallbackItemLabel: string;
}): ComputedReceipt {
  const { entry, shop, settings, customer, matchedItem, locale, fallbackItemLabel } = params;
  const receiptId = formatReceiptId(entry.id);
  const dateTimeLabel = formatReceiptDateTime(entry.createdAt, entry.date, locale);
  const shopMobile = settings.whatsapp || shop.ownerMobile;
  const modeKey = resolveReceiptModeKey(entry);

  const qty = entry.qty && entry.qty > 0 ? entry.qty : 1;
  const unitSuffix = matchedItem?.unit ? ` ${matchedItem.unit}` : '';
  const qtyLabel = entry.qty && entry.qty > 0 ? `${qty}${unitSuffix}` : '1';
  const itemName = resolveReceiptItemName(entry, matchedItem, locale, fallbackItemLabel);

  let ratePaise = entry.amountPaise;
  let subtotalPaise = entry.amountPaise;
  let roundOffPaise = 0;

  if (matchedItem && matchedItem.pricePaise !== null && matchedItem.pricePaise > 0 && entry.qty && entry.qty > 0) {
    ratePaise = matchedItem.pricePaise;
    subtotalPaise = ratePaise * qty;
    roundOffPaise = entry.amountPaise - subtotalPaise;
  } else if (entry.qty && entry.qty > 1) {
    ratePaise = Math.round(entry.amountPaise / qty);
    subtotalPaise = ratePaise * qty;
    roundOffPaise = entry.amountPaise - subtotalPaise;
  }

  let creditBreakdown: CreditBreakdown | null = null;
  if (customer && (entry.type === 'credit_sale' || entry.type === 'payment_received')) {
    const isSettled = entry.status === 'done' || entry.status === 'approved';
    if (entry.type === 'credit_sale') {
      if (isSettled) {
        creditBreakdown = {
          previousBalancePaise: customer.balancePaise - entry.amountPaise,
          currentBillPaise: entry.amountPaise,
          totalOutstandingPaise: customer.balancePaise,
          isPayment: false,
        };
      } else {
        const pendingBill = entry.status === 'pending' ? entry.amountPaise : 0;
        creditBreakdown = {
          previousBalancePaise: customer.balancePaise,
          currentBillPaise: pendingBill,
          totalOutstandingPaise: customer.balancePaise + pendingBill,
          isPayment: false,
        };
      }
    } else {
      if (isSettled) {
        creditBreakdown = {
          previousBalancePaise: customer.balancePaise + entry.amountPaise,
          currentBillPaise: entry.amountPaise,
          totalOutstandingPaise: customer.balancePaise,
          isPayment: true,
        };
      } else {
        creditBreakdown = {
          previousBalancePaise: customer.balancePaise,
          currentBillPaise: 0,
          totalOutstandingPaise: customer.balancePaise,
          isPayment: true,
        };
      }
    }
  }

  const upiQrPayAmountPaise =
    creditBreakdown && creditBreakdown.totalOutstandingPaise > 0
      ? creditBreakdown.totalOutstandingPaise
      : entry.amountPaise;

  return {
    receiptId,
    dateTimeLabel,
    shopMobile,
    modeKey,
    lineItem: {
      name: itemName,
      qtyLabel,
      ratePaise,
      totalPaise: subtotalPaise,
    },
    subtotalPaise,
    roundOffPaise,
    grandTotalPaise: entry.amountPaise,
    creditBreakdown,
    upiQrPayAmountPaise,
  };
}
