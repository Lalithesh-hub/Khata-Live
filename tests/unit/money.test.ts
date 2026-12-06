import { describe, expect, it } from 'vitest';
import {
  formatINR,
  normalizeMobile,
  paiseToRupees,
  rupeesToPaise,
  sanitizePastedPin,
} from '../../src/shared/money.ts';
import { STARTER_INVENTORY } from '../../src/shared/starterInventory.ts';
import { WaMeMessagingProvider } from '../../src/services/messaging.ts';
import {
  buildUpiPaymentUri,
  computeReceipt,
  formatReceiptId,
} from '../../src/shared/receipt.ts';
import { addDaysIsoDate, computeExpiryStatus } from '../../src/shared/expiry.ts';
import { computeCustomerStatementData } from '../../src/shared/statement.ts';

describe('money & formatting helpers', () => {
  it('converts rupees to integer paise cleanly without float drift', () => {
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise(140)).toBe(14000);
    expect(rupeesToPaise('invalid')).toBe(0);
    expect(paiseToRupees(1999)).toBe(19.99);
  });

  it('formats INR using Indian numbering system', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(formatINR(12550)).toBe('₹125.50');
    expect(formatINR(-50000)).toBe('-₹500');
  });

  it('sanitizes pasted PINs and normalizes 10-digit Indian mobile numbers', () => {
    expect(sanitizePastedPin('12-34')).toBe('1234');
    expect(sanitizePastedPin('ab12cd3456')).toBe('1234');
    expect(normalizeMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeMobile('09876543210')).toBe('9876543210');
  });

  it('provides category starter inventories with bilingual names and units', () => {
    for (const cat of ['grocery', 'tailoring', 'hardware', 'pharmacy', 'other'] as const) {
      expect(STARTER_INVENTORY[cat].length).toBeGreaterThan(0);
      for (const item of STARTER_INVENTORY[cat]) {
        expect(item.nameEn.length).toBeGreaterThan(0);
        expect(item.nameTa.length).toBeGreaterThan(0);
        expect(item.unit.length).toBeGreaterThan(0);
      }
    }
  });

  it('builds encoded wa.me deep links via MessagingProvider', () => {
    const provider = new WaMeMessagingProvider();
    const link = provider.buildLink('9876543210', 'Hello Shop');
    expect(link).toBe('https://wa.me/919876543210?text=Hello%20Shop');
  });

  it('computes thermal receipt subtotal, discount round-off, credit breakdown, and UPI QR URI cleanly', () => {
    const id = formatReceiptId('entry-1234');
    expect(id).toMatch(/^#KL-\d{4}$/);

    const computed = computeReceipt({
      entry: {
        id: 'entry-1234',
        shopId: 'shop-1',
        type: 'credit_sale',
        customerId: 'cust-1',
        customerName: 'Vel',
        customerMobile: '9876543210',
        itemId: 'item-1',
        itemNameSnapshot: 'Ponni Rice / பொன்னி அரிசி',
        qty: 2,
        amountPaise: 13500, // ₹135 billed (₹5 discount from 2 * ₹70 = ₹140)
        note: null,
        paymentMode: null,
        expenseCategory: null,
        parentEntryId: null,
        returnedQty: 0,
        returnedPaise: 0,
        status: 'done',
        createdBy: 'u1',
        createdByName: 'Anand',
        approvedBy: null,
        approvedByName: null,
        reversedBy: null,
        reversedByName: null,
        date: '2026-12-05',
        createdAt: '2026-12-05T10:30:00.000Z',
        updatedAt: '2026-12-05T10:30:00.000Z',
      },
      shop: {
        id: 'shop-1',
        name: 'Kaveri Grocery',
        category: 'grocery',
        ownerMobile: '9111111111',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      settings: {
        shopId: 'shop-1',
        whatsapp: '9111111111',
        upiId: 'kaveri@okicici',
        qrUrl: null,
        logoUrl: null,
        supplierName: '',
        supplierWhatsapp: '',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      customer: {
        id: 'cust-1',
        shopId: 'shop-1',
        name: 'Vel',
        mobile: '9876543210',
        creditLimitPaise: 50000,
        balancePaise: 23500, // ₹235 total balance after ₹135 bill
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      matchedItem: {
        id: 'item-1',
        shopId: 'shop-1',
        nameEn: 'Ponni Rice',
        nameTa: 'பொன்னி அரிசி',
        unit: 'kg',
        pricePaise: 7000,
        stock: 8,
        alertLevel: 5,
        status: 'ok',
        batchNumber: 'B-101',
        expiryDate: '2027-03-01',
        expiryStatus: 'ok',
        daysUntilExpiry: 86,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      locale: 'ta',
      fallbackItemLabel: 'கடன் விற்பனை',
    });

    expect(computed.lineItem.name).toBe('பொன்னி அரிசி');
    expect(computed.lineItem.qtyLabel).toBe('2 kg');
    expect(computed.subtotalPaise).toBe(14000);
    expect(computed.roundOffPaise).toBe(-500);
    expect(computed.grandTotalPaise).toBe(13500);
    expect(computed.creditBreakdown).toEqual({
      previousBalancePaise: 10000,
      currentBillPaise: 13500,
      totalOutstandingPaise: 23500,
      isPayment: false,
    });

    const uri = buildUpiPaymentUri({
      upiId: 'kaveri@okicici',
      shopName: 'Kaveri Grocery',
      amountPaise: computed.upiQrPayAmountPaise,
      receiptId: computed.receiptId,
    });
    expect(uri).toContain('upi://pay?pa=kaveri%40okicici');
    expect(uri).toContain('am=235.00');
  });

  it('computes expiry statuses across past, 30-day window, and beyond', () => {
    const today = '2026-12-05';
    expect(computeExpiryStatus(null, today)).toEqual({
      expiryStatus: 'none',
      daysUntilExpiry: null,
    });
    expect(computeExpiryStatus('2026-12-04', today)).toEqual({
      expiryStatus: 'expired',
      daysUntilExpiry: -1,
    });
    expect(computeExpiryStatus(today, today)).toEqual({
      expiryStatus: 'expiring_soon',
      daysUntilExpiry: 0,
    });
    expect(computeExpiryStatus(addDaysIsoDate(today, 30), today)).toEqual({
      expiryStatus: 'expiring_soon',
      daysUntilExpiry: 30,
    });
    expect(computeExpiryStatus(addDaysIsoDate(today, 31), today)).toEqual({
      expiryStatus: 'ok',
      daysUntilExpiry: 31,
    });
  });

  it('reconstructs customer 30-day opening balance and running balances accurately', () => {
    const baseEntry = {
      shopId: 'shop-1',
      customerId: 'cust-1',
      customerName: 'Vel',
      customerMobile: '9876543210',
      itemId: null,
      expenseCategory: null,
      parentEntryId: null,
      returnedQty: 0,
      returnedPaise: 0,
      createdBy: 'u1',
      createdByName: 'Anand',
      approvedBy: null,
      approvedByName: null,
      reversedBy: null,
      reversedByName: null,
      updatedAt: '2026-12-03T12:00:00.000Z',
    } as const;

    const statement = computeCustomerStatementData({
      customer: {
        id: 'cust-1',
        shopId: 'shop-1',
        name: 'Vel',
        mobile: '9876543210',
        creditLimitPaise: 50000,
        balancePaise: 18000,
        createdAt: '2026-11-01T00:00:00.000Z',
      },
      startDate: '2026-11-06',
      endDate: '2026-12-05',
      entries: [
        {
          ...baseEntry,
          id: 'e-old',
          type: 'credit_sale',
          itemNameSnapshot: 'Sugar',
          qty: 1,
          note: null,
          amountPaise: 10000,
          paymentMode: null,
          status: 'done',
          date: '2026-11-01',
          createdAt: '2026-11-01T10:00:00.000Z',
        },
        {
          ...baseEntry,
          id: 'e-1',
          type: 'credit_sale',
          itemNameSnapshot: 'Ponni Rice',
          qty: 2,
          note: null,
          amountPaise: 14000,
          paymentMode: null,
          status: 'approved',
          date: '2026-12-01',
          createdAt: '2026-12-01T10:00:00.000Z',
        },
        {
          ...baseEntry,
          id: 'e-2',
          type: 'payment_received',
          itemNameSnapshot: null,
          qty: null,
          note: 'Cash paid',
          amountPaise: 4000,
          paymentMode: null,
          status: 'done',
          date: '2026-12-02',
          createdAt: '2026-12-02T11:00:00.000Z',
        },
        {
          ...baseEntry,
          id: 'e-3',
          type: 'sale_return',
          itemNameSnapshot: 'Ponni Rice',
          qty: 1,
          note: null,
          amountPaise: 2000,
          paymentMode: 'credit_balance',
          status: 'done',
          date: '2026-12-03',
          createdAt: '2026-12-03T12:00:00.000Z',
        },
      ],
    });

    expect(statement.openingBalancePaise).toBe(10000);
    expect(statement.totalDebitsPaise).toBe(14000);
    expect(statement.totalCreditsPaise).toBe(6000);
    expect(statement.closingBalancePaise).toBe(18000);
    expect(statement.transactions.map((x) => x.runningBalancePaise)).toEqual([
      24000,
      20000,
      18000,
    ]);
  });
});
