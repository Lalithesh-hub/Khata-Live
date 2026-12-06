import { expect, test } from '@playwright/test';

function tinyPngBuffer(): Buffer {
  // Valid 1x1 PNG
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
}

test.describe('Khata Live End-to-End', () => {
  const uid = String(Date.now()).slice(-6);
  const adminMobile = `98${uid}01`;
  const cashierMobile = `98${uid}02`;
  const managerMobile = `98${uid}03`;
  const customerMobile = `98${uid}04`;
  const bruteMobile = `98${uid}05`;

  test('full shop lifecycle, 5 shop management features, roles, Tamil UI, 390px mobile, and 2D fallback', async ({
    page,
  }) => {
    // 1. Load with ?fallback2d=1 and verify 2D fallback hero
    await page.goto('/?fallback2d=1');
    await expect(page.getByTestId('auth-hero-2d-fallback')).toBeVisible();

    // 2. Sign-up tab: check category starter chips, remove one, check PIN paste "12-34"
    await page.getByTestId('tab-signup').click();
    await page.getByTestId('cat-tailoring').click();
    await expect(page.getByTestId('starter-chip-blouse_stitch')).toBeVisible();

    await page.getByTestId('cat-grocery').click();
    await expect(page.getByTestId('starter-chip-ponni_rice')).toBeVisible();
    await expect(page.getByTestId('starter-chip-toor_dal')).toBeVisible();
    await page.getByTestId('starter-chip-toor_dal').click();
    await expect(page.getByTestId('starter-chip-toor_dal')).toHaveCount(0);

    await page.getByTestId('signup-shop-name').fill('Anand Kirana');
    await page.getByTestId('signup-owner-name').fill('Anand');
    await page.getByTestId('signup-mobile').fill(adminMobile);

    const pinInput = page.getByTestId('signup-pin');
    await pinInput.focus();
    await pinInput.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', '12-34');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(pinInput).toHaveValue('1234');
    await page.getByTestId('signup-submit').click();

    // 3. Verify clean start: ₹0 totals, 2D fallback coin stack & shelf
    await expect(page.getByTestId('kpi-total-sales')).toHaveText('₹0');
    await expect(page.getByTestId('kpi-restock-spend')).toHaveText('₹0');
    await expect(page.getByTestId('kpi-net-cash-flow')).toHaveText('₹0');
    await expect(page.getByTestId('coinstack-2d-fallback')).toBeVisible();
    await expect(page.getByTestId('shelf-2d-fallback')).toBeVisible();

    // Customers empty state + validation + valid creation
    await page.getByTestId('nav-customers').click();
    await expect(page.getByTestId('customers-empty')).toBeVisible();

    await page.getByTestId('customer-name').fill('Vel');
    await page.getByTestId('customer-mobile').fill('12345');
    await page.getByTestId('customer-submit').click();
    await expect(page.getByTestId('customer-error')).toBeVisible();

    await page.getByTestId('customer-mobile').fill(customerMobile);
    await page.getByTestId('customer-credit-limit').fill('100');
    await page.getByTestId('customer-submit').click();
    await expect(page.getByTestId('customers-list')).toContainText('Vel');

    // 4. Stock: verify starter item, add Batch & Expiry Date (10 days ahead -> Expiring Soon) and test filter
    await page.getByTestId('nav-stock').click();
    const stockList = page.getByTestId('stock-list');
    await expect(stockList).toContainText('Ponni Rice');
    await expect(stockList).toContainText('Unset');
    await expect(stockList).not.toContainText('Toor Dal');

    const soonDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await stockList.locator('input[data-testid^="stock-price-"]').first().fill('70');
    await stockList.locator('input[data-testid^="stock-qty-"]').first().fill('10');
    await stockList.locator('input[data-testid^="stock-batch-"]').first().fill('B-101');
    await stockList.locator('input[data-testid^="stock-expiry-"]').first().fill(soonDate);
    await stockList.locator('button[data-testid^="stock-save-"]').first().click();

    await expect(stockList).toContainText('₹70');
    await expect(stockList).toContainText('B-101');
    await expect(stockList).toContainText('Expiring Soon');

    await page.getByTestId('stock-filter-expiring').click();
    await expect(stockList).toContainText('Ponni Rice');
    await page.getByTestId('stock-filter-all').click();

    // 5. Ledger: block selling above stock, record cash sale (₹140), record Cash Expense (₹20)
    await page.getByTestId('nav-ledger').click();
    const itemOption = await page.getByTestId('entry-item-select').locator('option').nth(1).getAttribute('value');
    expect(itemOption).toBeTruthy();
    await page.getByTestId('entry-item-select').selectOption(itemOption!);
    await page.getByTestId('entry-qty').fill('15');
    await page.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entry-error')).toBeVisible();

    await page.getByTestId('entry-qty').fill('2');
    await expect(page.getByTestId('entry-amount')).toHaveValue('140');
    await page.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-list')).toContainText('₹140');

    await page.getByTestId('entry-type-expense').click();
    await page.getByTestId('expense-category-select').selectOption('tea_petty_cash');
    await page.getByTestId('expense-payment-cash').click();
    await page.getByTestId('entry-amount').fill('20');
    await page.getByTestId('entry-note').fill('Evening tea');
    await page.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-list')).toContainText('-₹20');

    // 6. Add Cashier and Manager in Team
    await page.getByTestId('nav-team').click();
    await page.getByTestId('team-name').fill('Siva');
    await page.getByTestId('team-mobile').fill(cashierMobile);
    await page.getByTestId('team-pin').fill('1111');
    await page.getByTestId('team-role').selectOption('cashier');
    await page.getByTestId('team-submit').click();
    await expect(page.getByTestId(`team-row-${cashierMobile}`)).toBeVisible();

    await page.getByTestId('team-name').fill('Priya');
    await page.getByTestId('team-mobile').fill(managerMobile);
    await page.getByTestId('team-pin').fill('2222');
    await page.getByTestId('team-role').selectOption('manager');
    await page.getByTestId('team-submit').click();
    await expect(page.getByTestId(`team-row-${managerMobile}`)).toBeVisible();

    await page.getByTestId('team-name').fill('LockTest');
    await page.getByTestId('team-mobile').fill(bruteMobile);
    await page.getByTestId('team-pin').fill('5555');
    await page.getByTestId('team-role').selectOption('cashier');
    await page.getByTestId('team-submit').click();

    // 7. Settings: Upload QR & Logo + save supplier settings
    await page.getByTestId('nav-restock').click();
    await expect(page.getByTestId('missing-supplier-banner')).toBeVisible();
    await page.getByTestId('restock-go-settings').click();

    await page.getByTestId('qr-file-input').setInputFiles({
      name: 'note.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello'),
    });
    await expect(page.getByTestId('settings-error')).toBeVisible();

    await page.getByTestId('qr-file-input').setInputFiles({
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(1024 * 1024 + 100, 0),
    });
    await expect(page.getByTestId('settings-error')).toBeVisible();

    await page.getByTestId('qr-file-input').setInputFiles({
      name: 'qr.png',
      mimeType: 'image/png',
      buffer: tinyPngBuffer(),
    });
    await expect(page.getByTestId('settings-qr-preview')).toBeVisible();

    await page.getByTestId('logo-file-input').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: tinyPngBuffer(),
    });
    await expect(page.getByTestId('settings-logo-preview')).toBeVisible();

    await page.getByTestId('settings-upi-id').fill('anand@okicici');
    await page.getByTestId('settings-supplier-name').fill('Sri Traders');
    await page.getByTestId('settings-supplier-whatsapp').fill(`97${uid}09`);
    await page.getByTestId('settings-save-btn').click();
    await expect(page.getByTestId('settings-saved')).toBeVisible();

    // Thermal Receipt check on the ₹140 cash sale row
    await page.getByTestId('nav-ledger').click();
    const cashSaleRow = page.locator('[data-testid^="entry-row-"]', { hasText: 'Cash sale' }).first();
    await cashSaleRow.locator('button[data-testid^="receipt-btn-"]').click();
    await expect(page.getByTestId('thermal-receipt-card')).toBeVisible();
    await expect(page.getByTestId('receipt-shop-logo')).toBeVisible();
    await expect(page.getByTestId('receipt-id')).toContainText('#KL-');
    await expect(page.getByTestId('receipt-qr-img')).toBeVisible();
    await expect(page.getByTestId('receipt-bilingual-footer')).toContainText('நன்றி மீண்டும் வருக');

    const receiptDlPromise = page.waitForEvent('download');
    await page.getByTestId('receipt-download-btn').click();
    const receiptDl = await receiptDlPromise;
    expect(receiptDl.suggestedFilename()).toMatch(/^khata-receipt-KL-\d{4}\.png$/);
    await page.getByTestId('receipt-modal').getByRole('button', { name: 'Close' }).first().click();

    // Restock: Fill low stock -> WhatsApp link -> Record completed Cash from Drawer purchase (₹40)
    await page.getByTestId('nav-restock').click();
    await expect(page.getByTestId('missing-supplier-banner')).toHaveCount(0);
    await page.getByTestId('fill-low-stock-btn').click();
    await page.getByTestId('restock-send-btn').click();
    await expect(page.getByTestId('restock-whatsapp-link')).toHaveAttribute(
      'href',
      new RegExp(`97${uid}09`),
    );

    await page.getByTestId('restock-total-amount').fill('40');
    await page.getByTestId('restock-payment-cash_drawer').click();
    await page.getByTestId('restock-invoice-note').fill('INV-01');
    await page.getByTestId('restock-record-btn').click();
    await expect(page.getByTestId('restock-purchase-saved')).toBeVisible();
    await expect(page.getByTestId('restock-orders-list')).toContainText('Sri Traders');
    await expect(page.getByTestId('restock-orders-list')).toContainText('₹40');

    // Dashboard verification: Total Sales strictly ₹140 (NOT inflated by ₹40 restock or ₹20 expense)
    await page.getByTestId('nav-dashboard').click();
    await expect(page.getByTestId('kpi-total-sales')).toHaveText('₹140');
    await expect(page.getByTestId('kpi-restock-spend')).toHaveText('₹40');
    await expect(page.getByTestId('kpi-expenses')).toHaveText('₹20');
    await expect(page.getByTestId('kpi-net-cash-flow')).toHaveText('₹80'); // 140 - 40 - 20

    // 8. Sign out -> Cashier login, over-limit credit pending, payment received, Return with Manager PIN
    await page.getByTestId('sign-out-btn').click();
    await page.getByTestId('signin-mobile').fill(cashierMobile);
    await page.getByTestId('signin-pin').fill('1111');
    await page.getByTestId('signin-submit').click();
    await expect(page.getByTestId('kpi-total-sales')).toBeVisible();

    for (const restricted of ['/team', '/settings', '/day-end', '/restock']) {
      await page.goto(`${restricted}?fallback2d=1`);
      await expect(page.getByTestId('role-forbidden-banner')).toBeVisible();
    }

    await page.getByTestId('nav-ledger').click();
    await page.getByTestId('entry-type-credit_sale').click();
    await page.getByTestId('entry-item-select').selectOption(itemOption!);
    await page.getByTestId('entry-qty').fill('2');
    const custVal = await page.getByTestId('entry-customer-select').locator('option').nth(1).getAttribute('value');
    await page.getByTestId('entry-customer-select').selectOption(custVal!);
    await page.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-list')).toContainText('Waiting for manager approval');

    await page.getByTestId('entry-type-payment_received').click();
    await page.getByTestId('entry-customer-select').selectOption(custVal!);
    await page.getByTestId('entry-amount').fill('40');
    await page.getByTestId('entry-submit').click();

    // Cashier partial Return / Refund (1 unit = ₹70 cash) on the Cash sale: blocked with wrong PIN, succeeds with Manager PIN 2222
    const cashierCashRow = page.locator('[data-testid^="entry-row-"]', { hasText: 'Cash sale' }).first();
    await cashierCashRow.locator('button[data-testid^="return-btn-"]').click();
    await expect(page.getByTestId('return-modal')).toBeVisible();
    await page.getByTestId('return-qty-input').fill('1');
    await expect(page.getByTestId('return-amount-input')).toHaveValue('70');
    await page.getByTestId('return-mode-cash').click();
    await page.getByTestId('return-manager-pin').fill('9999');
    await page.getByTestId('return-submit-btn').click();
    await expect(page.getByTestId('return-error')).toBeVisible();

    await page.getByTestId('return-manager-pin').fill('2222');
    await page.getByTestId('return-submit-btn').click();
    await expect(page.getByTestId('return-modal')).toHaveCount(0);
    await expect(page.getByTestId('entries-list')).toContainText('Return / refund');
    await expect(page.getByTestId('entries-list')).toContainText('-₹70');

    // 9. Manager logs in, approves pending credit, inspects Customer Monthly Statement, reverses credit, closes day
    await page.getByTestId('sign-out-btn').click();
    await page.getByTestId('signin-mobile').fill(managerMobile);
    await page.getByTestId('signin-pin').fill('2222');
    await page.getByTestId('signin-submit').click();

    await expect(page.locator('button[data-testid^="approve-"]').first()).toBeVisible();
    await page.locator('button[data-testid^="approve-"]').first().click();

    await page.getByTestId('nav-customers').click();
    await expect(page.getByTestId('customers-list')).toContainText('₹100');

    // Open Monthly Statement modal & download PNG
    await page.locator('button[data-testid^="statement-btn-"]').first().click();
    await expect(page.getByTestId('statement-card')).toBeVisible();
    await expect(page.getByTestId('statement-opening')).toHaveText('₹0');
    await expect(page.getByTestId('statement-closing')).toHaveText('₹100');

    const stmtDlPromise = page.waitForEvent('download');
    await page.getByTestId('statement-download-btn').click();
    const stmtDl = await stmtDlPromise;
    expect(stmtDl.suggestedFilename()).toMatch(/^khata-statement-.*\.png$/);
    await page.getByTestId('statement-close-btn').click();

    // Reverse the ₹140 credit entry -> balance becomes -₹40
    await page.getByTestId('nav-ledger').click();
    const creditRow = page.locator('[data-testid^="entry-row-"]', { hasText: 'Credit sale' }).first();
    await creditRow.locator('button[data-testid^="reverse-btn-"]').click();
    await expect(page.getByTestId('entries-list')).toContainText('Reversed');

    // Reload persistence check
    await page.reload();
    await expect(page.getByTestId('entries-list')).toContainText('Reversed');

    // Day-end cash count and lock: Opening(500) + CashSale(140) - Restock(40) - Expense(20) - CashRefund(70) = 510
    await page.getByTestId('nav-day-end').click();
    await page.getByTestId('dayend-opening-cash').fill('500');
    await expect(page.getByTestId('dayend-expected')).toHaveText('₹510');
    await expect(page.getByTestId('dayend-restock-spend')).toHaveText('₹40');
    await expect(page.getByTestId('dayend-net-cash-flow')).toHaveText('₹50');
    await page.getByTestId('note-500').fill('1');
    await page.getByTestId('dayend-coins').fill('10');
    await expect(page.getByTestId('dayend-variance')).toHaveText('₹0');
    await page.getByTestId('dayend-lock-btn').click();
    await expect(page.getByTestId('day-end-locked-banner')).toBeVisible();

    // Locked day blocks new entries in Ledger
    await page.getByTestId('nav-ledger').click();
    await expect(page.getByTestId('day-locked-banner')).toBeVisible();
    await expect(page.getByTestId('entry-submit')).toBeDisabled();

    // 10. Full Tamil UI check + 390px mobile zero horizontal overflow
    await page.getByTestId('lang-ta').click();
    await expect(page.locator('h1')).toContainText('தினசரி பேரேடு');

    const creditReceiptRow = page.locator('[data-testid^="entry-row-"]', { hasText: 'கடன் விற்பனை' }).first();
    await creditReceiptRow.locator('button[data-testid^="receipt-btn-"]').click();
    await expect(page.getByTestId('thermal-receipt-card')).toContainText('ரசீது எண்');
    await expect(page.getByTestId('thermal-receipt-card')).toContainText('மொத்தத் தொகை');
    await expect(page.getByTestId('receipt-credit-breakdown')).toBeVisible();
    await page.getByTestId('receipt-modal').getByRole('button', { name: 'மூடு' }).first().click();

    await page.getByTestId('nav-dashboard').click();
    await expect(page.locator('h1')).toContainText('இன்றைய சுருக்கம்');
    const bodyTextTa = await page.locator('body').innerText();
    expect(bodyTextTa).not.toContain('undefined');
    expect(bodyTextTa).not.toContain('NaN');

    await page.setViewportSize({ width: 390, height: 844 });
    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasOverflow).toBe(false);

    await page.getByTestId('shop-voice-open').click();
    await expect(page.getByTestId('shop-voice-panel')).toBeVisible();
    await expect(page.getByTestId('shop-voice-panel')).toContainText('கடை குரல் உதவியாளர்');
    await page.getByTestId('shop-voice-close').click();

    // 11. PIN lockout after 5 wrong attempts
    await page.getByTestId('mobile-sign-out').click();
    await page.getByTestId('lang-en').click();
    await page.getByTestId('signin-mobile').fill(bruteMobile);
    for (let i = 0; i < 5; i++) {
      await page.getByTestId('signin-pin').fill('9999');
      await page.getByTestId('signin-submit').click();
      await expect(page.getByTestId('auth-error')).toBeVisible();
    }
    await expect(page.getByTestId('auth-error')).toContainText('Too many wrong PIN attempts');
  });
});
