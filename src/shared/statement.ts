import type {
  CustomerDTO,
  CustomerStatementTransactionDTO,
  EntryDTO,
} from './types.ts';

export function computeCustomerStatementData(params: {
  customer: CustomerDTO;
  entries: EntryDTO[];
  startDate: string;
  endDate: string;
}): {
  openingBalancePaise: number;
  totalDebitsPaise: number;
  totalCreditsPaise: number;
  closingBalancePaise: number;
  transactions: CustomerStatementTransactionDTO[];
} {
  const { customer, entries, startDate, endDate } = params;

  const affectsBalance = (entry: EntryDTO): number => {
    const settled = entry.status === 'done' || entry.status === 'approved';
    if (!settled) return 0;
    if (entry.type === 'credit_sale') return entry.amountPaise;
    if (entry.type === 'payment_received') return -entry.amountPaise;
    if (entry.type === 'sale_return' && entry.paymentMode === 'credit_balance') {
      return -entry.amountPaise;
    }
    return 0;
  };

  let netFromStartToNow = 0;
  let netAfterEnd = 0;
  const periodEntries: EntryDTO[] = [];

  for (const entry of entries) {
    if (entry.customerId !== customer.id) continue;
    const delta = affectsBalance(entry);
    if (delta === 0) continue;

    if (entry.date >= startDate) {
      netFromStartToNow += delta;
    }
    if (entry.date > endDate) {
      netAfterEnd += delta;
    } else if (entry.date >= startDate && entry.date <= endDate) {
      periodEntries.push(entry);
    }
  }

  const openingBalancePaise = customer.balancePaise - netFromStartToNow;
  const closingBalancePaise = customer.balancePaise - netAfterEnd;

  periodEntries.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });

  let running = openingBalancePaise;
  let totalDebitsPaise = 0;
  let totalCreditsPaise = 0;

  const transactions: CustomerStatementTransactionDTO[] = periodEntries.map((entry) => {
    const delta = affectsBalance(entry);
    running += delta;
    if (delta > 0) totalDebitsPaise += delta;
    else totalCreditsPaise += Math.abs(delta);

    return {
      entryId: entry.id,
      date: entry.date,
      createdAt: entry.createdAt,
      type: entry.type,
      itemNameSnapshot: entry.itemNameSnapshot,
      qty: entry.qty,
      note: entry.note,
      amountPaise: entry.amountPaise,
      balanceDeltaPaise: delta,
      runningBalancePaise: running,
    };
  });

  return {
    openingBalancePaise,
    totalDebitsPaise,
    totalCreditsPaise,
    closingBalancePaise,
    transactions,
  };
}
