import { z } from 'zod';
import { isValidIsoDate } from './expiry.ts';

export const mobileSchema = z
  .string()
  .trim()
  .regex(/^\d{10}$/, 'ERR_INVALID_INPUT');

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, 'ERR_INVALID_PIN');

export const upiIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32}$/, 'ERR_INVALID_INPUT');

export const shopCategorySchema = z.enum([
  'grocery',
  'tailoring',
  'hardware',
  'pharmacy',
  'other',
]);

export const userRoleSchema = z.enum(['admin', 'manager', 'cashier']);

export const entryTypeSchema = z.enum([
  'cash_sale',
  'upi_sale',
  'credit_sale',
  'payment_received',
  'expense',
  'sale_return',
]);

export const expenseCategorySchema = z.enum([
  'transport',
  'electricity',
  'packaging',
  'tea_petty_cash',
  'other',
]);

export const paymentOutModeSchema = z.enum(['cash', 'upi']);
export const refundModeSchema = z.enum(['cash', 'upi', 'credit_balance']);
export const restockPaymentModeSchema = z.enum(['cash_drawer', 'upi', 'supplier_credit']);

export const optionalBatchNumberSchema = z
  .union([z.string().trim().max(40), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  });

export const optionalExpiryDateSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .superRefine((val, ctx) => {
    if (val === undefined || val === null || val === '') return;
    if (!isValidIsoDate(val)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'ERR_INVALID_INPUT' });
    }
  })
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  });

export const starterItemInputSchema = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameTa: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(20),
});

export const signupSchema = z.object({
  shopName: z.string().trim().min(2).max(80),
  ownerName: z.string().trim().min(2).max(80),
  mobile: mobileSchema,
  pin: pinSchema,
  category: shopCategorySchema,
  starterItems: z.array(starterItemInputSchema).max(30).default([]),
});

export const loginSchema = z.object({
  mobile: mobileSchema,
  pin: pinSchema,
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  mobile: mobileSchema,
  pin: pinSchema,
  role: userRoleSchema,
});

export const updateStaffSchema = z.object({
  role: userRoleSchema.optional(),
  active: z.boolean().optional(),
  resetPin: z.boolean().optional(),
});

export const settingsSchema = z.object({
  whatsapp: z.union([z.literal(''), mobileSchema]).optional(),
  upiId: z.union([z.literal(''), upiIdSchema]).optional(),
  supplierName: z.string().trim().max(80).optional(),
  supplierWhatsapp: z.union([z.literal(''), mobileSchema]).optional(),
});

export const createItemSchema = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameTa: z.string().trim().max(80).optional(),
  unit: z.string().trim().min(1).max(20),
  pricePaise: z.number().int().min(0).max(100_000_000).nullable().optional(),
  stock: z.number().int().min(0).max(1_000_000).default(0),
  alertLevel: z.number().int().min(0).max(100_000).default(5),
  batchNumber: optionalBatchNumberSchema,
  expiryDate: optionalExpiryDateSchema,
});

export const updateItemSchema = z.object({
  nameEn: z.string().trim().min(1).max(80).optional(),
  nameTa: z.string().trim().min(1).max(80).optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  pricePaise: z.number().int().min(0).max(100_000_000).nullable().optional(),
  stock: z.number().int().min(0).max(1_000_000).optional(),
  alertLevel: z.number().int().min(0).max(100_000).optional(),
  batchNumber: optionalBatchNumberSchema,
  expiryDate: optionalExpiryDateSchema,
});

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  mobile: mobileSchema,
  creditLimitPaise: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
});

export const createEntrySchema = z
  .object({
    type: z.enum(['cash_sale', 'upi_sale', 'credit_sale', 'payment_received', 'expense']),
    customerId: z.string().trim().min(1).max(64).nullable().optional(),
    itemId: z.string().trim().min(1).max(64).nullable().optional(),
    qty: z.number().int().min(1).max(100_000).nullable().optional(),
    amountPaise: z.number().int().min(1).max(1_000_000_000),
    note: z.string().trim().max(240).nullable().optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    paymentMode: paymentOutModeSchema.nullable().optional(),
    expenseCategory: expenseCategorySchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'expense') {
      if (!data.paymentMode || !data.expenseCategory) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'ERR_INVALID_INPUT' });
      }
    }
  });

export const returnEntrySchema = z.object({
  returnQty: z.number().int().min(1).max(100_000).nullable().optional(),
  refundAmountPaise: z.number().int().min(1).max(1_000_000_000),
  refundMode: refundModeSchema,
  note: z.string().trim().max(240).nullable().optional(),
  managerPin: pinSchema.optional(),
});

export const dayCloseSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  openingCashPaise: z.number().int().min(0).max(1_000_000_000),
  notes: z.object({
    '500': z.number().int().min(0).max(100_000).default(0),
    '200': z.number().int().min(0).max(100_000).default(0),
    '100': z.number().int().min(0).max(100_000).default(0),
    '50': z.number().int().min(0).max(100_000).default(0),
    '20': z.number().int().min(0).max(100_000).default(0),
    '10': z.number().int().min(0).max(100_000).default(0),
  }),
  coinsPaise: z.number().int().min(0).max(100_000_000).default(0),
});

export const restockMessageSchema = z.object({
  locale: z.enum(['en', 'ta']).default('en'),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(64),
        qty: z.number().int().min(1).max(100_000),
      }),
    )
    .min(1)
    .max(100),
});

export const createRestockOrderSchema = z.object({
  supplierName: z.string().trim().min(1).max(80),
  paymentMode: restockPaymentModeSchema,
  totalAmountPaise: z.number().int().min(1).max(1_000_000_000),
  invoiceNote: z.string().trim().max(240).nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(64),
        qty: z.number().int().min(1).max(100_000),
        batchNumber: optionalBatchNumberSchema,
        expiryDate: optionalExpiryDateSchema,
      }),
    )
    .min(1)
    .max(100),
});

export const createShopSchema = z.object({
  shopName: z.string().trim().min(2).max(80),
  category: shopCategorySchema,
  starterItems: z.array(starterItemInputSchema).max(30).default([]),
});

export const voiceParseSchema = z.object({
  transcript: z.string().trim().min(1).max(500),
  locale: z.enum(['en', 'ta']).default('en'),
});

export const voiceAgentSchema = z
  .object({
    transcript: z.string().trim().max(600).optional(),
    audioBase64: z.string().max(4_500_000).optional(),
    audioMimeType: z
      .enum(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'])
      .optional(),
    locale: z.enum(['en', 'ta']).default('en'),
  })
  .refine((d) => Boolean(d.transcript?.trim()) || Boolean(d.audioBase64), {
    message: 'ERR_INVALID_INPUT',
  });

export const voiceIntegrationSchema = z.object({
  provider: z.enum(['gemini', 'openai', 'custom']).default('gemini'),
  apiKey: z.string().trim().max(512).optional(),
  agentId: z.string().trim().max(128).default(''),
  apiEndpoint: z
    .string()
    .trim()
    .max(512)
    .refine((v) => !v || /^https?:\/\//i.test(v), 'ERR_INVALID_INPUT')
    .default(''),
});

export const paymentIntegrationSchema = z.object({
  provider: z
    .enum(['razorpay', 'google_pay_business', 'upi_gateway', 'csv_import'])
    .default('csv_import'),
  merchantId: z.string().trim().max(128).default(''),
  apiEndpoint: z
    .string()
    .trim()
    .max(512)
    .refine((v) => !v || /^https?:\/\//i.test(v), 'ERR_INVALID_INPUT')
    .default(''),
  apiKey: z.string().trim().max(512).optional(),
  apiSecret: z.string().trim().max(512).optional(),
  webhookSecret: z.string().trim().max(512).optional(),
  autoSyncEnabled: z.boolean().default(false),
  syncIntervalMinutes: z.number().int().min(1).max(1440).default(15),
});

export const csvImportSchema = z.object({
  csvText: z.string().trim().min(1).max(2_000_000),
  source: z
    .enum(['csv_import', 'google_pay_business', 'razorpay', 'upi_gateway'])
    .default('csv_import'),
});
