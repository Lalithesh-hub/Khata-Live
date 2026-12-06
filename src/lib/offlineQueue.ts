import type { EntryType, ExpenseCategory, PaymentOutMode } from '../shared/types.ts';

export interface QueuedEntryPayload {
  localId: string;
  shopId: string;
  type: EntryType;
  customerId: string | null;
  itemId: string | null;
  qty: number | null;
  amountPaise: number;
  note: string | null;
  date: string;
  paymentMode?: PaymentOutMode | null;
  expenseCategory?: ExpenseCategory | null;
  createdAt: string;
}

const QUEUE_KEY = 'khata_offline_entry_queue_v1';

export function getQueuedEntries(shopId?: string): QueuedEntryPayload[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as QueuedEntryPayload[];
    if (!Array.isArray(list)) return [];
    return shopId ? list.filter((x) => x.shopId === shopId) : list;
  } catch {
    return [];
  }
}

export function enqueueOfflineEntry(item: Omit<QueuedEntryPayload, 'localId' | 'createdAt'>): QueuedEntryPayload {
  const all = getQueuedEntries();
  const entry: QueuedEntryPayload = {
    ...item,
    localId: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  all.push(entry);
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify(all));
  return entry;
}

export function removeQueuedEntry(localId: string): void {
  const all = getQueuedEntries().filter((x) => x.localId !== localId);
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify(all));
}
