export type ShopCategory = 'grocery' | 'tailoring' | 'hardware' | 'pharmacy' | 'other';
export type UserRole = 'admin' | 'manager' | 'cashier';
export type EntryType =
  | 'cash_sale'
  | 'upi_sale'
  | 'credit_sale'
  | 'payment_received'
  | 'expense'
  | 'sale_return';
export type EntryStatus = 'done' | 'pending' | 'approved' | 'rejected' | 'reversed';
export type Locale = 'en' | 'ta';

export type PaymentOutMode = 'cash' | 'upi';
export type RefundMode = 'cash' | 'upi' | 'credit_balance';
export type RestockPaymentMode = 'cash_drawer' | 'upi' | 'supplier_credit';
export type ExpenseCategory =
  | 'transport'
  | 'electricity'
  | 'packaging'
  | 'tea_petty_cash'
  | 'other';
export type ExpiryStatus = 'none' | 'ok' | 'expiring_soon' | 'expired';

export type ErrorCode =
  | 'ERR_UNAUTHORIZED'
  | 'ERR_FORBIDDEN'
  | 'ERR_INVALID_INPUT'
  | 'ERR_INVALID_PIN'
  | 'ERR_INVALID_CREDENTIALS'
  | 'ERR_ACCOUNT_LOCKED'
  | 'ERR_ACCOUNT_DEACTIVATED'
  | 'ERR_MOBILE_EXISTS'
  | 'ERR_INSUFFICIENT_STOCK'
  | 'ERR_CUSTOMER_REQUIRED'
  | 'ERR_DAY_LOCKED'
  | 'ERR_CANNOT_REVERSE'
  | 'ERR_CANNOT_RETURN'
  | 'ERR_RETURN_EXCEEDS_ORIGINAL'
  | 'ERR_MANAGER_PIN_REQUIRED'
  | 'ERR_SELF_ACTION'
  | 'ERR_INVALID_FILE_TYPE'
  | 'ERR_FILE_TOO_LARGE'
  | 'ERR_SUPPLIER_WHATSAPP_MISSING'
  | 'ERR_NOT_FOUND'
  | 'ERR_ALREADY_PROCESSED'
  | 'ERR_CSRF_FAILED'
  | 'ERR_VOICE_FAILED'
  | 'ERR_INTERNAL';

export interface UserDTO {
  id: string;
  shopId: string;
  name: string;
  mobile: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export interface ShopDTO {
  id: string;
  name: string;
  category: ShopCategory;
  ownerMobile: string;
  createdAt: string;
}

export interface ShopSettingsDTO {
  shopId: string;
  whatsapp: string;
  upiId: string;
  qrUrl: string | null;
  logoUrl: string | null;
  supplierName: string;
  supplierWhatsapp: string;
  updatedAt: string;
}

export type StockStatus = 'ok' | 'low' | 'out';

export interface ItemDTO {
  id: string;
  shopId: string;
  nameEn: string;
  nameTa: string;
  unit: string;
  pricePaise: number | null;
  stock: number;
  alertLevel: number;
  status: StockStatus;
  batchNumber: string | null;
  expiryDate: string | null;
  expiryStatus: ExpiryStatus;
  daysUntilExpiry: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDTO {
  id: string;
  shopId: string;
  name: string;
  mobile: string;
  creditLimitPaise: number | null;
  balancePaise: number;
  createdAt: string;
}

export interface EntryDTO {
  id: string;
  shopId: string;
  type: EntryType;
  customerId: string | null;
  customerName: string | null;
  customerMobile: string | null;
  itemId: string | null;
  itemNameSnapshot: string | null;
  qty: number | null;
  amountPaise: number;
  note: string | null;
  paymentMode: RefundMode | null;
  expenseCategory: ExpenseCategory | null;
  parentEntryId: string | null;
  returnedQty: number;
  returnedPaise: number;
  status: EntryStatus;
  createdBy: string;
  createdByName: string;
  approvedBy: string | null;
  approvedByName: string | null;
  reversedBy: string | null;
  reversedByName: string | null;
  date: string;
  createdAt: string;
  updatedAt: string;
}

export interface RestockOrderItemDTO {
  id: string;
  orderId: string;
  itemId: string | null;
  itemNameSnapshot: string;
  qty: number;
  batchNumber: string | null;
  expiryDate: string | null;
}

export interface RestockOrderDTO {
  id: string;
  shopId: string;
  supplierName: string;
  paymentMode: RestockPaymentMode;
  totalAmountPaise: number;
  invoiceNote: string | null;
  date: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  items: RestockOrderItemDTO[];
}

export interface CustomerStatementTransactionDTO {
  entryId: string;
  date: string;
  createdAt: string;
  type: EntryType;
  itemNameSnapshot: string | null;
  qty: number | null;
  note: string | null;
  amountPaise: number;
  balanceDeltaPaise: number;
  runningBalancePaise: number;
}

export interface CustomerStatementDTO {
  customer: CustomerDTO;
  startDate: string;
  endDate: string;
  openingBalancePaise: number;
  totalDebitsPaise: number;
  totalCreditsPaise: number;
  closingBalancePaise: number;
  transactions: CustomerStatementTransactionDTO[];
}

export interface DayCloseDTO {
  id: string;
  shopId: string;
  date: string;
  openingCashPaise: number;
  expectedCashPaise: number;
  countedCashPaise: number;
  variancePaise: number;
  notes: Record<string, number>;
  coinsPaise: number;
  lockedBy: string;
  lockedByName: string;
  lockedAt: string;
}

export interface AuditLogDTO {
  id: string;
  shopId: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface TodayReportDTO {
  date: string;
  cashSalesPaise: number;
  upiSalesPaise: number;
  otherDigitalSalesPaise: number;
  creditSalesPaise: number;
  paymentsReceivedPaise: number;
  totalSalesPaise: number;
  totalGrossSalesPaise: number;
  netSalesPaise: number;
  transactionCount: number;
  upiTransactionCount: number;
  gpaySalesPaise: number;
  weeklySalesPaise: number;
  monthlySalesPaise: number;
  yesterdaySalesPaise: number;
  availableCashPaise: number;
  totalCustomerBalancePaise: number;
  restockSpendPaise: number;
  cashRestockPaise: number;
  upiRestockPaise: number;
  expensesPaise: number;
  cashExpensesPaise: number;
  upiExpensesPaise: number;
  refundsPaise: number;
  cashRefundsPaise: number;
  upiRefundsPaise: number;
  netCashFlowPaise: number;
  pendingCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  isDayLocked: boolean;
}

export interface DaySummaryDTO {
  date: string;
  suggestedOpeningCashPaise: number;
  cashSalesPaise: number;
  upiSalesPaise: number;
  creditSalesPaise: number;
  paymentsReceivedPaise: number;
  restockSpendPaise: number;
  cashRestockPaise: number;
  upiRestockPaise: number;
  expensesPaise: number;
  cashExpensesPaise: number;
  upiExpensesPaise: number;
  refundsPaise: number;
  cashRefundsPaise: number;
  upiRefundsPaise: number;
  netCashFlowPaise: number;
  dayClose: DayCloseDTO | null;
  auditEvents: AuditLogDTO[];
}

export interface VoiceDraftDTO {
  type: EntryType;
  itemId: string | null;
  qty: number | null;
  amountPaise: number | null;
  customerId: string | null;
  note: string;
  summary: string;
}

export type VoiceAgentIntent =
  | 'draft_entry'
  | 'draft_customer'
  | 'shop_query'
  | 'navigate'
  | 'refuse_off_topic';

export interface VoiceAgentResponseDTO {
  transcript: string;
  detectedLanguage: string;
  bcp47: string;
  inScope: boolean;
  intent: VoiceAgentIntent;
  replyText: string;
  audioBase64: string | null;
  audioMimeType: string | null;
  draftEntry?: VoiceDraftDTO | null;
  draftCustomer?: {
    name: string;
    mobile: string;
    creditLimitPaise: number | null;
  } | null;
  navigateTo?:
    | 'dashboard'
    | 'ledger'
    | 'transactions'
    | 'customers'
    | 'stock'
    | 'restock'
    | 'day-end'
    | 'team'
    | 'settings'
    | null;
}

export type VoiceProvider = 'gemini' | 'openai' | 'custom';
export type VoiceConnectionStatus = 'connected' | 'disconnected' | 'invalid_key';

export interface VoiceIntegrationDTO {
  provider: VoiceProvider;
  agentId: string;
  apiEndpoint: string;
  hasApiKey: boolean;
  keyHint: string | null;
  envFallbackActive: boolean;
  connectionStatus: VoiceConnectionStatus;
  lastTestedAt: string | null;
  updatedAt: string | null;
}

export type PaymentProvider =
  | 'razorpay'
  | 'google_pay_business'
  | 'upi_gateway'
  | 'csv_import';
export type PaymentConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'invalid_key'
  | 'unsupported_direct';

export interface PaymentIntegrationDTO {
  provider: PaymentProvider;
  merchantId: string;
  apiEndpoint: string;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  hasWebhookSecret: boolean;
  keyHint: string | null;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: number;
  connectionStatus: PaymentConnectionStatus;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  updatedAt: string | null;
}

export type PaymentTransactionSource =
  | 'manual'
  | 'razorpay'
  | 'google_pay_business'
  | 'upi_gateway'
  | 'csv_import'
  | 'webhook';
export type PaymentTransactionMethod = 'cash' | 'upi' | 'other_digital';
export type PaymentTransactionStatus =
  | 'success'
  | 'failed'
  | 'pending'
  | 'cancelled'
  | 'refunded';

export interface PaymentTransactionDTO {
  id: string;
  shopId: string;
  externalTxnId: string | null;
  referenceNumber: string | null;
  source: PaymentTransactionSource;
  paymentMethod: PaymentTransactionMethod;
  upiApp: string | null;
  amountPaise: number;
  status: PaymentTransactionStatus;
  txnTimestamp: string;
  date: string;
  linkedEntryId: string | null;
  customerName: string | null;
  note: string | null;
  isAutoSynced: boolean;
}
