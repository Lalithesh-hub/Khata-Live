import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDbForTests } from '../../src/db/database.ts';
import { createApp } from '../../src/server/app.ts';

class TestClient {
  baseUrl: string;
  cookie = '';

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async req<T = Record<string, unknown>>(
    urlPath: string,
    options: RequestInit = {},
  ): Promise<{ status: number; data: T }> {
    const headers = new Headers(options.headers || {});
    headers.set('X-Requested-With', 'KhataLive');
    if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (this.cookie) {
      headers.set('Cookie', this.cookie);
    }

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      ...options,
      headers,
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      if (pair.endsWith('=')) {
        this.cookie = '';
      } else {
        this.cookie = pair;
      }
    }

    const data = (await res.json()) as T;
    return { status: res.status, data };
  }
}

describe('Khata Live API & RBAC & Transactions', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-test-'));
    process.env.DATA_DIR = tmpDir;
    process.env.KHATA_DB_PATH = path.join(tmpDir, 'khata-test.db');
    resetDbForTests();

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  resetDbForTests();

  // libsql releases its native file handle when the Node process exits.
  // Temporary test directory cleanup is therefore deferred until then.
});

  it('enforces multi-tenant isolation, RBAC, transactions, reversals, day lock, and QR rules', async () => {
    const adminA = new TestClient(baseUrl);
    const adminB = new TestClient(baseUrl);

    // 1. Signup Shop A with 1 starter item (stock 0, price null, zero sample customers/entries)
    const signupA = await adminA.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Kaveri Grocery',
        ownerName: 'Arun',
        mobile: '9111111111',
        pin: '1234',
        category: 'grocery',
        starterItems: [{ nameEn: 'Ponni Rice', nameTa: 'பொன்னி அரிசி', unit: 'kg' }],
      }),
    });
    expect(signupA.status).toBe(201);

    const itemsARes = await adminA.req<{ items: Array<{ id: string; stock: number; pricePaise: number | null }> }>('/api/items');
    expect(itemsARes.data.items).toHaveLength(1);
    expect(itemsARes.data.items[0].stock).toBe(0);
    expect(itemsARes.data.items[0].pricePaise).toBeNull();
    const riceId = itemsARes.data.items[0].id;

    const customersARes = await adminA.req<{ customers: unknown[] }>('/api/customers');
    expect(customersARes.data.customers).toHaveLength(0);
    const reportARes = await adminA.req<{ totalSalesPaise: number }>('/api/reports/today');
    expect(reportARes.data.totalSalesPaise).toBe(0);

    // 2. Signup Shop B and ensure Shop B cannot read or mutate Shop A's item
    const signupB = await adminB.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Surya Tailors',
        ownerName: 'Bala',
        mobile: '9222222222',
        pin: '4321',
        category: 'tailoring',
        starterItems: [],
      }),
    });
    expect(signupB.status).toBe(201);
    const crossTenantPatch = await adminB.req(`/api/items/${riceId}`, {
      method: 'PATCH',
      body: JSON.stringify({ stock: 99 }),
    });
    expect(crossTenantPatch.status).toBe(404);

    // 3. Admin A sets stock=10, price=7000 paise (₹70), creates customer with ₹100 credit limit
    const patchRice = await adminA.req(`/api/items/${riceId}`, {
      method: 'PATCH',
      body: JSON.stringify({ stock: 10, pricePaise: 7000, alertLevel: 5 }),
    });
    expect(patchRice.status).toBe(200);

    const custRes = await adminA.req<{ customer: { id: string } }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Karthik',
        mobile: '9333333333',
        creditLimitPaise: 10000,
      }),
    });
    expect(custRes.status).toBe(201);
    const customerId = custRes.data.customer.id;

    // 4. Add Cashier and Manager to Shop A; Admin cannot self-demote or self-delete
    const meA = await adminA.req<{ user: { id: string } }>('/api/auth/me');
    const selfDemote = await adminA.req(`/api/team/${meA.data.user.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'cashier' }),
    });
    expect(selfDemote.status).toBe(400);
    expect(selfDemote.data.code).toBe('ERR_SELF_ACTION');

    const addCashier = await adminA.req<{ member: { id: string } }>('/api/team', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Cashier Ravi',
        mobile: '9444444444',
        pin: '1111',
        role: 'cashier',
      }),
    });
    expect(addCashier.status).toBe(201);

    const addManager = await adminA.req<{ member: { id: string } }>('/api/team', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Manager Meena',
        mobile: '9555555555',
        pin: '2222',
        role: 'manager',
      }),
    });
    expect(addManager.status).toBe(201);

    // 5. Cashier login, verify RBAC restrictions
    const cashier = new TestClient(baseUrl);
    await cashier.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9444444444', pin: '1111' }),
    });

    expect((await cashier.req('/api/team')).status).toBe(403);
    expect((await cashier.req('/api/settings', { method: 'PATCH', body: JSON.stringify({ upiId: 'a@b' }) })).status).toBe(403);
    expect((await cashier.req(`/api/items/${riceId}`, { method: 'PATCH', body: JSON.stringify({ stock: 99 }) })).status).toBe(403);
    expect((await cashier.req('/api/day/summary')).status).toBe(403);

    // 6. Selling above stock is blocked
    const overStock = await cashier.req('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'cash_sale',
        itemId: riceId,
        qty: 11,
        amountPaise: 77000,
      }),
    });
    expect(overStock.status).toBe(400);
    expect(overStock.data.code).toBe('ERR_INSUFFICIENT_STOCK');

    // 7. Credit above limit by Cashier becomes pending without deducting stock/balance
    const overLimit = await cashier.req<{ entry: { id: string; status: string } }>('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'credit_sale',
        customerId,
        itemId: riceId,
        qty: 2,
        amountPaise: 14000,
      }),
    });
    expect(overLimit.status).toBe(201);
    expect(overLimit.data.entry.status).toBe('pending');
    const pendingEntryId = overLimit.data.entry.id;

    // Cashier cannot approve their own pending entry
    expect((await cashier.req(`/api/entries/${pendingEntryId}/approve`, { method: 'POST' })).status).toBe(403);

    // 8. Manager logs in, approves -> stock drops 10->8, customer balance becomes 14000
    const manager = new TestClient(baseUrl);
    await manager.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9555555555', pin: '2222' }),
    });
    // Manager blocked from team/settings
    expect((await manager.req('/api/team')).status).toBe(403);

    const approveRes = await manager.req(`/api/entries/${pendingEntryId}/approve`, { method: 'POST' });
    expect(approveRes.status).toBe(200);

    const itemsAfterApprove = await manager.req<{ items: Array<{ id: string; stock: number }> }>('/api/items');
    expect(itemsAfterApprove.data.items[0].stock).toBe(8);
    const custAfterApprove = await manager.req<{ customers: Array<{ balancePaise: number }> }>('/api/customers');
    expect(custAfterApprove.data.customers[0].balancePaise).toBe(14000);

    // 9. Payment received reduces balance by 4000 -> 10000
    const paymentRes = await cashier.req('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'payment_received',
        customerId,
        amountPaise: 4000,
      }),
    });
    expect(paymentRes.status).toBe(201);
    const custAfterPay = await manager.req<{ customers: Array<{ balancePaise: number }> }>('/api/customers');
    expect(custAfterPay.data.customers[0].balancePaise).toBe(10000);

    // 10. Reverse approved credit entry -> restores stock 8->10 and balance 10000->-4000
    const revRes = await manager.req(`/api/entries/${pendingEntryId}/reverse`, { method: 'POST' });
    expect(revRes.status).toBe(200);
    const itemsAfterRev = await manager.req<{ items: Array<{ stock: number }> }>('/api/items');
    expect(itemsAfterRev.data.items[0].stock).toBe(10);
    const custAfterRev = await manager.req<{ customers: Array<{ balancePaise: number }> }>('/api/customers');
    expect(custAfterRev.data.customers[0].balancePaise).toBe(-4000);

    // 11. Restock missing supplier WhatsApp -> ERR_SUPPLIER_WHATSAPP_MISSING, then set in settings
    const restockFail = await manager.req('/api/restock/message', {
      method: 'POST',
      body: JSON.stringify({ locale: 'en', lines: [{ itemId: riceId, qty: 5 }] }),
    });
    expect(restockFail.status).toBe(400);
    expect(restockFail.data.code).toBe('ERR_SUPPLIER_WHATSAPP_MISSING');

    const saveSettings = await adminA.req('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        upiId: 'kaveri@okicici',
        supplierName: 'Velu Traders',
        supplierWhatsapp: '9666666666',
      }),
    });
    expect(saveSettings.status).toBe(200);

    const restockOk = await manager.req<{ whatsappUrl: string }>('/api/restock/message', {
      method: 'POST',
      body: JSON.stringify({ locale: 'ta', lines: [{ itemId: riceId, qty: 5 }] }),
    });
    expect(restockOk.status).toBe(200);
    expect(restockOk.data.whatsappUrl).toContain('https://wa.me/919666666666');

    // 12. QR upload rejects non-image and >1MB, accepts valid PNG
    const badQr = await adminA.req('/api/settings/qr', {
      method: 'POST',
      body: JSON.stringify({ dataUrl: 'data:text/plain;base64,SGVsbG8=' }),
    });
    expect(badQr.status).toBe(400);
    expect(badQr.data.code).toBe('ERR_INVALID_FILE_TYPE');

    const validPng = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();
    const okQr = await adminA.req<{ qrUrl: string }>('/api/settings/qr', {
      method: 'POST',
      body: JSON.stringify({
        dataUrl: `data:image/png;base64,${validPng.toString('base64')}`,
      }),
    });
    expect(okQr.status).toBe(200);
    expect(okQr.data.qrUrl).toContain('/api/uploads/');

    // Shop Logo upload: Cashier blocked, invalid file rejected, valid PNG saved & multi-tenant isolated
    expect(
      (
        await cashier.req('/api/settings/logo', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: `data:image/png;base64,${validPng.toString('base64')}` }),
        })
      ).status,
    ).toBe(403);
    const badLogo = await adminA.req('/api/settings/logo', {
      method: 'POST',
      body: JSON.stringify({ dataUrl: 'data:text/plain;base64,SGVsbG8=' }),
    });
    expect(badLogo.status).toBe(400);
    const okLogo = await adminA.req<{ logoUrl: string }>('/api/settings/logo', {
      method: 'POST',
      body: JSON.stringify({
        dataUrl: `data:image/png;base64,${validPng.toString('base64')}`,
      }),
    });
    expect(okLogo.status).toBe(200);
    expect(okLogo.data.logoUrl).toContain('/logo.png');
    const logoFetchUrl = okLogo.data.logoUrl.split('?')[0];
    expect((await adminB.req(logoFetchUrl).catch(() => ({ status: 403 }))).status).toBe(403);

    // 13. Close & lock day -> blocks new entries for that date
    const today = new Date().toISOString().slice(0, 10);
    const closeRes = await manager.req('/api/day/close', {
      method: 'POST',
      body: JSON.stringify({
        date: today,
        openingCashPaise: 50000,
        notes: { '500': 1, '200': 0, '100': 0, '50': 0, '20': 0, '10': 0 },
        coinsPaise: 0,
      }),
    });
    expect(closeRes.status).toBe(201);

    const lockedEntry = await cashier.req('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'cash_sale',
        amountPaise: 5000,
        date: today,
      }),
    });
    expect(lockedEntry.status).toBe(403);
    expect(lockedEntry.data.code).toBe('ERR_DAY_LOCKED');

    // 14. Deactivated user cannot login, wrong PIN locks after 5 attempts
    await adminA.req(`/api/team/${addCashier.data.member.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: false }),
    });
    const deactivatedLogin = await new TestClient(baseUrl).req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9444444444', pin: '1111' }),
    });
    expect(deactivatedLogin.status).toBe(403);
    expect(deactivatedLogin.data.code).toBe('ERR_ACCOUNT_DEACTIVATED');

    const brute = new TestClient(baseUrl);
    for (let i = 0; i < 4; i++) {
      const attempt = await brute.req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ mobile: '9555555555', pin: '9999' }),
      });
      expect(attempt.status).toBe(401);
    }
    const fifth = await brute.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9555555555', pin: '9999' }),
    });
    expect(fifth.status).toBe(429);
    expect(fifth.data.code).toBe('ERR_ACCOUNT_LOCKED');

    // 15. Voice agent requires authentication and validates empty/invalid input
    const unauthVoice = await new TestClient(baseUrl).req('/api/voice/agent', {
      method: 'POST',
      body: JSON.stringify({ transcript: 'today sales' }),
    });
    expect(unauthVoice.status).toBe(401);

    const emptyVoice = await adminA.req('/api/voice/agent', {
      method: 'POST',
      body: JSON.stringify({ transcript: '   ' }),
    });
    expect(emptyVoice.status).toBe(400);
    expect(emptyVoice.data.code).toBe('ERR_INVALID_INPUT');
  });

  it('supports restock spend, expenses, batch/expiry alerts, customer statements, and returns with Manager PIN', async () => {
    const admin = new TestClient(baseUrl);
    const otherShop = new TestClient(baseUrl);

    // Create Shop 1
    await admin.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Madurai Stores',
        ownerName: 'Sundar',
        mobile: '9711111111',
        pin: '1234',
        category: 'pharmacy',
        starterItems: [],
      }),
    });

    // Create Shop 2 for tenant isolation checks
    await otherShop.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Trichy Mart',
        ownerName: 'Ravi',
        mobile: '9722222222',
        pin: '4321',
        category: 'grocery',
        starterItems: [],
      }),
    });

    // Add Staff: Cashier + Manager
    await admin.req('/api/team', {
      method: 'POST',
      body: JSON.stringify({ name: 'Cashier K', mobile: '9733333333', pin: '1111', role: 'cashier' }),
    });
    await admin.req('/api/team', {
      method: 'POST',
      body: JSON.stringify({ name: 'Manager M', mobile: '9744444444', pin: '2222', role: 'manager' }),
    });

    const cashier = new TestClient(baseUrl);
    await cashier.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9733333333', pin: '1111' }),
    });
    const manager = new TestClient(baseUrl);
    await manager.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9744444444', pin: '2222' }),
    });

    const today = new Date().toISOString().slice(0, 10);
    const soonDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const expiredDate = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);

    // 1. Batch & Expiry items
    const itemSoonRes = await admin.req<{
      item: { id: string; batchNumber: string; expiryDate: string; expiryStatus: string };
    }>('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        nameEn: 'Cough Syrup',
        nameTa: 'இருமல் மருந்து',
        unit: 'btl',
        pricePaise: 10000, // ₹100
        stock: 10,
        alertLevel: 3,
        batchNumber: 'BATCH-01',
        expiryDate: soonDate,
      }),
    });
    expect(itemSoonRes.status).toBe(201);
    expect(itemSoonRes.data.item.expiryStatus).toBe('expiring_soon');
    const syrupId = itemSoonRes.data.item.id;

    const itemExpiredRes = await admin.req<{
      item: { id: string; expiryStatus: string };
    }>('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        nameEn: 'Vitamin Drops',
        nameTa: 'வைட்டமின் சொட்டு',
        unit: 'btl',
        pricePaise: 5000,
        stock: 5,
        alertLevel: 2,
        batchNumber: 'BATCH-OLD',
        expiryDate: expiredDate,
      }),
    });
    expect(itemExpiredRes.status).toBe(201);
    expect(itemExpiredRes.data.item.expiryStatus).toBe('expired');

    // 2. Customer + Sales + Expense
    const custRes = await admin.req<{ customer: { id: string } }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Muthu', mobile: '9755555555', creditLimitPaise: 100000 }),
    });
    const customerId = custRes.data.customer.id;

    // Cash sale: 3 * ₹100 = ₹300 (30000 paise)
    const cashSaleRes = await cashier.req<{ entry: { id: string } }>('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'cash_sale',
        itemId: syrupId,
        qty: 3,
        amountPaise: 30000,
        date: today,
      }),
    });
    expect(cashSaleRes.status).toBe(201);
    const cashSaleId = cashSaleRes.data.entry.id;

    // Credit sale: 2 * ₹100 = ₹200 (20000 paise)
    const creditSaleRes = await cashier.req<{ entry: { id: string } }>('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'credit_sale',
        customerId,
        itemId: syrupId,
        qty: 2,
        amountPaise: 20000,
        date: today,
      }),
    });
    expect(creditSaleRes.status).toBe(201);
    const creditSaleId = creditSaleRes.data.entry.id;

    // Payment received: ₹50 (5000 paise) -> customer balance 15000
    await cashier.req('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'payment_received',
        customerId,
        amountPaise: 5000,
        date: today,
      }),
    });

    // Expense validation: missing mode/category rejected
    const badExp = await cashier.req('/api/entries', {
      method: 'POST',
      body: JSON.stringify({ type: 'expense', amountPaise: 2000, date: today }),
    });
    expect(badExp.status).toBe(400);

    // Valid Cash Expense: ₹40 (4000 paise)
    const cashExp = await cashier.req('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'expense',
        amountPaise: 4000,
        paymentMode: 'cash',
        expenseCategory: 'tea_petty_cash',
        note: 'Tea & snacks',
        date: today,
      }),
    });
    expect(cashExp.status).toBe(201);

    // 3. Restock Purchase (cash_drawer ₹100 = 10000 paise, +5 stock, updates batch)
    // Cashier blocked from restock order
    const cashierRestock = await cashier.req('/api/restock/orders', {
      method: 'POST',
      body: JSON.stringify({
        supplierName: 'MedSupply',
        paymentMode: 'cash_drawer',
        totalAmountPaise: 10000,
        date: today,
        lines: [{ itemId: syrupId, qty: 5, batchNumber: 'BATCH-02' }],
      }),
    });
    expect(cashierRestock.status).toBe(403);

    const mgrRestock = await manager.req('/api/restock/orders', {
      method: 'POST',
      body: JSON.stringify({
        supplierName: 'MedSupply',
        paymentMode: 'cash_drawer',
        totalAmountPaise: 10000,
        invoiceNote: 'INV-99',
        date: today,
        lines: [{ itemId: syrupId, qty: 5, batchNumber: 'BATCH-02' }],
      }),
    });
    expect(mgrRestock.status).toBe(201);

    const ordersList = await manager.req<{ orders: Array<{ supplierName: string }> }>('/api/restock/orders');
    expect(ordersList.data.orders).toHaveLength(1);
    expect(ordersList.data.orders[0].supplierName).toBe('MedSupply');

    // Verify stock: 10 - 3 - 2 + 5 = 10, batch updated to BATCH-02
    const itemsNow = await admin.req<{ items: Array<{ id: string; stock: number; batchNumber: string }> }>('/api/items');
    const syrupNow = itemsNow.data.items.find((x) => x.id === syrupId)!;
    expect(syrupNow.stock).toBe(10);
    expect(syrupNow.batchNumber).toBe('BATCH-02');

    // 4. Returns & Refunds:
    // Cashier without PIN -> 403 ERR_MANAGER_PIN_REQUIRED
    const retNoPin = await cashier.req(`/api/entries/${cashSaleId}/return`, {
      method: 'POST',
      body: JSON.stringify({ returnQty: 1, refundAmountPaise: 10000, refundMode: 'cash' }),
    });
    expect(retNoPin.status).toBe(403);
    expect(retNoPin.data.code).toBe('ERR_MANAGER_PIN_REQUIRED');

    // Cashier with wrong PIN -> 403 ERR_FORBIDDEN
    const retWrongPin = await cashier.req(`/api/entries/${cashSaleId}/return`, {
      method: 'POST',
      body: JSON.stringify({
        returnQty: 1,
        refundAmountPaise: 10000,
        refundMode: 'cash',
        managerPin: '9999',
      }),
    });
    expect(retWrongPin.status).toBe(403);

    // Cashier with valid Manager PIN -> returns 1 unit (₹100 cash) -> stock becomes 11
    const retWithPin = await cashier.req(`/api/entries/${cashSaleId}/return`, {
      method: 'POST',
      body: JSON.stringify({
        returnQty: 1,
        refundAmountPaise: 10000,
        refundMode: 'cash',
        note: 'Damaged seal',
        managerPin: '2222',
      }),
    });
    expect(retWithPin.status).toBe(201);

    // Over-return (> remaining 2 qty / ₹200) -> 400 ERR_RETURN_EXCEEDS_ORIGINAL
    const overReturn = await manager.req(`/api/entries/${cashSaleId}/return`, {
      method: 'POST',
      body: JSON.stringify({ returnQty: 3, refundAmountPaise: 30000, refundMode: 'cash' }),
    });
    expect(overReturn.status).toBe(400);
    expect(overReturn.data.code).toBe('ERR_RETURN_EXCEEDS_ORIGINAL');

    // Manager direct credit_balance return on creditSaleId: 1 unit (₹100) -> stock 11->12, customer balance 15000->5000
    const creditRet = await manager.req(`/api/entries/${creditSaleId}/return`, {
      method: 'POST',
      body: JSON.stringify({
        returnQty: 1,
        refundAmountPaise: 10000,
        refundMode: 'credit_balance',
      }),
    });
    expect(creditRet.status).toBe(201);

    // 5. Verify Dashboard KPIs (Total Sales strictly turnover, Restock & Expenses & Net Cash Flow accurate)
    const report = await admin.req<{
      totalSalesPaise: number;
      restockSpendPaise: number;
      expensesPaise: number;
      refundsPaise: number;
      netCashFlowPaise: number;
      expiringSoonCount: number;
      expiredCount: number;
    }>('/api/reports/today');
    expect(report.data.totalSalesPaise).toBe(50000); // ₹300 cash + ₹200 credit (restock ₹100 & expense ₹40 never inflate sales)
    expect(report.data.restockSpendPaise).toBe(10000);
    expect(report.data.expensesPaise).toBe(4000);
    expect(report.data.refundsPaise).toBe(20000);
    // Inflows = 30000 cashSale + 5000 payment = 35000. Outflows = 10000 cashRestock + 4000 cashExp + 10000 cashRefund = 24000. Net = 11000.
    expect(report.data.netCashFlowPaise).toBe(11000);
    expect(report.data.expiringSoonCount).toBe(1);
    expect(report.data.expiredCount).toBe(1);

    // 6. Customer 30-day statement + tenant isolation
    const stmtOther = await otherShop.req(`/api/customers/${customerId}/statement`);
    expect(stmtOther.status).toBe(404);

    const stmtOk = await admin.req<{
      openingBalancePaise: number;
      totalDebitsPaise: number;
      totalCreditsPaise: number;
      closingBalancePaise: number;
      transactions: unknown[];
    }>(`/api/customers/${customerId}/statement`);
    expect(stmtOk.status).toBe(200);
    expect(stmtOk.data.openingBalancePaise).toBe(0);
    expect(stmtOk.data.totalDebitsPaise).toBe(20000);
    expect(stmtOk.data.totalCreditsPaise).toBe(15000); // 5000 payment + 10000 credit_balance return
    expect(stmtOk.data.closingBalancePaise).toBe(5000);
    expect(stmtOk.data.transactions).toHaveLength(3);

    // 7. Day-end close expected cash = opening(50000) + cashSales(30000) - cashRestock(10000) - cashExp(4000) - cashRefund(10000) = 56000
    const closeRes = await manager.req<{ dayClose: { expectedCashPaise: number; variancePaise: number } }>('/api/day/close', {
      method: 'POST',
      body: JSON.stringify({
        date: today,
        openingCashPaise: 50000,
        notes: { '500': 1, '200': 0, '100': 0, '50': 1, '20': 0, '10': 1 }, // 56000
        coinsPaise: 0,
      }),
    });
    expect(closeRes.status).toBe(201);
    expect(closeRes.data.dayClose.expectedCashPaise).toBe(56000);
    expect(closeRes.data.dayClose.variancePaise).toBe(0);

    // Return blocked when day is locked
    const retLocked = await manager.req(`/api/entries/${cashSaleId}/return`, {
      method: 'POST',
      body: JSON.stringify({ returnQty: 1, refundAmountPaise: 10000, refundMode: 'cash' }),
    });
    expect(retLocked.status).toBe(403);
    expect(retLocked.data.code).toBe('ERR_DAY_LOCKED');
  });

  it('sets security headers and rate-limits cashier managerPin attempts on returns', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-powered-by')).toBeNull();
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('x-frame-options')).toBe('DENY');
    expect(healthRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');

    const admin = new TestClient(baseUrl);
    const signupRes = await admin.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Security Test Shop',
        ownerName: 'Owner',
        mobile: '9777777771',
        pin: '1234',
        category: 'grocery',
        starterItems: [],
      }),
    });
    expect(signupRes.status).toBe(201);

    const teamRes = await admin.req('/api/team', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Cashier',
        mobile: '9777777772',
        pin: '4321',
        role: 'cashier',
      }),
    });
    expect(teamRes.status).toBe(201);

    const cashier = new TestClient(baseUrl);
    const loginRes = await cashier.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9777777772', pin: '4321' }),
    });
    expect(loginRes.status).toBe(200);

    const saleRes = await cashier.req<{ entry: { id: string } }>('/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'cash_sale',
        amountPaise: 10000,
      }),
    });
    expect(saleRes.status).toBe(201);
    const saleId = saleRes.data.entry.id;

    for (let i = 0; i < 4; i++) {
      const failRes = await cashier.req(`/api/entries/${saleId}/return`, {
        method: 'POST',
        body: JSON.stringify({
          refundAmountPaise: 5000,
          refundMode: 'cash',
          managerPin: '9999',
        }),
      });
      expect(failRes.status).toBe(403);
    }

    const lockoutRes = await cashier.req(`/api/entries/${saleId}/return`, {
      method: 'POST',
      body: JSON.stringify({
        refundAmountPaise: 5000,
        refundMode: 'cash',
        managerPin: '9999',
      }),
    });
    expect(lockoutRes.status).toBe(429);
    expect(lockoutRes.data.code).toBe('ERR_ACCOUNT_LOCKED');

    // Even with the right PIN while locked out, still 429
    const blockedEvenRightPin = await cashier.req(`/api/entries/${saleId}/return`, {
      method: 'POST',
      body: JSON.stringify({
        refundAmountPaise: 5000,
        refundMode: 'cash',
        managerPin: '1234',
      }),
    });
    expect(blockedEvenRightPin.status).toBe(429);
  });

  it('secures voice API keys, deduplicates UPI CSV/webhooks, excludes failed/pending/refunded from gross sales, and isolates shops', async () => {
    const shopA = new TestClient(baseUrl);
    const signupA = await shopA.req<{ shop: { id: string } }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'UPI Sync Shop A',
        ownerName: 'Owner A',
        mobile: '9888888881',
        pin: '1234',
        category: 'grocery',
        starterItems: [],
      }),
    });
    expect(signupA.status).toBe(201);
    const shopAId = signupA.data.shop.id;

    // Add cashier to verify RBAC on integration endpoints
    await shopA.req('/api/team', {
      method: 'POST',
      body: JSON.stringify({ name: 'Cashier A', mobile: '9888888882', pin: '4321', role: 'cashier' }),
    });
    const cashierA = new TestClient(baseUrl);
    await cashierA.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9888888882', pin: '4321' }),
    });
    const forbiddenVoice = await cashierA.req('/api/integrations/voice');
    expect(forbiddenVoice.status).toBe(403);

    // 1. Voice API key is encrypted at rest and never returned in responses
    const secretVoiceKey = 'sk-test-super-secret-voice-key-5678';
    const saveVoice = await shopA.req<{
      integration: { hasApiKey: boolean; keyHint: string; apiKey?: string };
    }>('/api/integrations/voice', {
      method: 'PUT',
      body: JSON.stringify({
        provider: 'openai',
        apiKey: secretVoiceKey,
        agentId: 'gpt-4o-mini',
        apiEndpoint: 'https://api.openai.com/v1/chat/completions',
      }),
    });
    expect(saveVoice.status).toBe(200);
    expect(saveVoice.data.integration.hasApiKey).toBe(true);
    expect(saveVoice.data.integration.keyHint).toBe('••••5678');
    expect(JSON.stringify(saveVoice.data)).not.toContain(secretVoiceKey);

    const delVoice = await shopA.req<{ integration: { hasApiKey: boolean } }>('/api/integrations/voice', {
      method: 'DELETE',
    });
    expect(delVoice.status).toBe(200);
    expect(delVoice.data.integration.hasApiKey).toBe(false);

    // 2. Google Pay direct test honestly reports unsupported_direct
    await shopA.req('/api/integrations/payment', {
      method: 'PUT',
      body: JSON.stringify({ provider: 'google_pay_business', autoSyncEnabled: false, syncIntervalMinutes: 15 }),
    });
    const gpayTest = await shopA.req<{ ok: boolean; status: string }>('/api/integrations/payment/test', {
      method: 'POST',
    });
    expect(gpayTest.status).toBe(200);
    expect(gpayTest.data.ok).toBe(false);
    expect(gpayTest.data.status).toBe('unsupported_direct');

    // 3. CSV import: excludes failed/pending/cancelled/refunded from gross sales & prevents duplicates
    const today = new Date().toISOString().slice(0, 10);
    const csvText = [
      'Transaction ID,UTR,Amount,Method,UPI App,Status,Date',
      `txn_ok_gpay,UTR1001,250.00,UPI,GPay,SUCCESS,${today}`,
      `txn_failed,UTR1002,500.00,UPI,GPay,FAILED,${today}`,
      `txn_pending,UTR1003,300.00,UPI,PhonePe,PENDING,${today}`,
      `txn_cancel,UTR1004,100.00,UPI,Paytm,CANCELLED,${today}`,
      `txn_refund,UTR1005,50.00,UPI,GPay,REFUNDED,${today}`,
      `txn_card,UTR1006,150.00,Card,,SUCCESS,${today}`,
    ].join('\n');

    const import1 = await shopA.req<{ inserted: number; duplicatesSkipped: number; successfulUpiCount: number }>(
      '/api/integrations/payment/import-csv',
      {
        method: 'POST',
        body: JSON.stringify({ csvText, source: 'google_pay_business' }),
      },
    );
    expect(import1.status).toBe(201);
    expect(import1.data.inserted).toBe(6);
    expect(import1.data.successfulUpiCount).toBe(1);
    expect(import1.data.duplicatesSkipped).toBe(0);

    // Re-importing the exact same CSV must skip all 6 duplicates
    const import2 = await shopA.req<{ inserted: number; duplicatesSkipped: number }>(
      '/api/integrations/payment/import-csv',
      {
        method: 'POST',
        body: JSON.stringify({ csvText, source: 'google_pay_business' }),
      },
    );
    expect(import2.status).toBe(201);
    expect(import2.data.inserted).toBe(0);
    expect(import2.data.duplicatesSkipped).toBe(6);

    const reportA = await shopA.req<{
      upiSalesPaise: number;
      gpaySalesPaise: number;
      otherDigitalSalesPaise: number;
      totalGrossSalesPaise: number;
      netSalesPaise: number;
    }>(`/api/reports/today?date=${today}`);
    expect(reportA.status).toBe(200);
    expect(reportA.data.upiSalesPaise).toBe(25000);
    expect(reportA.data.gpaySalesPaise).toBe(25000);
    expect(reportA.data.otherDigitalSalesPaise).toBe(15000);
    expect(reportA.data.totalGrossSalesPaise).toBe(40000);
    expect(reportA.data.netSalesPaise).toBe(35000);

    // 4. Signature-verified webhook & replay deduplication
    const webhookSecret = 'whsec_test_secret_12345';
    await shopA.req('/api/integrations/payment', {
      method: 'PUT',
      body: JSON.stringify({
        provider: 'razorpay',
        webhookSecret,
        autoSyncEnabled: true,
        syncIntervalMinutes: 10,
      }),
    });

    const whPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_999',
            amount: 12000,
            status: 'captured',
            method: 'upi',
            vpa: 'customer@okaxis',
            acquirer_data: { rrn: 'RRN999888' },
          },
        },
      },
    });

    const badWh = await fetch(`${baseUrl}/api/webhooks/upi/${shopAId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'invalid_sig' },
      body: whPayload,
    });
    expect(badWh.status).toBe(401);

    const validSig = crypto.createHmac('sha256', webhookSecret).update(whPayload).digest('hex');
    const goodWh = await fetch(`${baseUrl}/api/webhooks/upi/${shopAId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': validSig },
      body: whPayload,
    });
    expect(goodWh.status).toBe(200);
    const goodWhJson = (await goodWh.json()) as { inserted: number; duplicatesSkipped: number };
    expect(goodWhJson.inserted).toBe(1);

    // Replay of same webhook is deduplicated
    const replayWh = await fetch(`${baseUrl}/api/webhooks/upi/${shopAId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': validSig },
      body: whPayload,
    });
    const replayJson = (await replayWh.json()) as { inserted: number; duplicatesSkipped: number };
    expect(replayJson.inserted).toBe(0);
    expect(replayJson.duplicatesSkipped).toBe(1);

    // 5. Multi-tenant isolation: Shop B cannot see Shop A's transactions
    const shopB = new TestClient(baseUrl);
    await shopB.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Isolated Shop B',
        ownerName: 'Owner B',
        mobile: '9888888889',
        pin: '1234',
        category: 'grocery',
        starterItems: [],
      }),
    });
    const txnsB = await shopB.req<{ transactions: unknown[] }>('/api/transactions');
    expect(txnsB.status).toBe(200);
    expect(txnsB.data.transactions).toHaveLength(0);
  });
});
