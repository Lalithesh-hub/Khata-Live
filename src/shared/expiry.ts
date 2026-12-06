import { getTodayDateString } from './money.ts';
import type { ExpiryStatus } from './types.ts';

function parseIsoDateUtcMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function isValidIsoDate(dateStr: string): boolean {
  return parseIsoDateUtcMs(dateStr) !== null;
}

export function addDaysIsoDate(dateStr: string, deltaDays: number): string {
  const ms = parseIsoDateUtcMs(dateStr);
  if (ms === null) return dateStr;
  const shifted = new Date(ms + deltaDays * 86_400_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeExpiryStatus(
  expiryDate: string | null | undefined,
  referenceDate: string = getTodayDateString(),
): { expiryStatus: ExpiryStatus; daysUntilExpiry: number | null } {
  if (!expiryDate || !expiryDate.trim()) {
    return { expiryStatus: 'none', daysUntilExpiry: null };
  }
  const expMs = parseIsoDateUtcMs(expiryDate);
  const refMs = parseIsoDateUtcMs(referenceDate);
  if (expMs === null || refMs === null) {
    return { expiryStatus: 'none', daysUntilExpiry: null };
  }
  const daysUntilExpiry = Math.round((expMs - refMs) / 86_400_000);
  if (daysUntilExpiry < 0) {
    return { expiryStatus: 'expired', daysUntilExpiry };
  }
  if (daysUntilExpiry <= 30) {
    return { expiryStatus: 'expiring_soon', daysUntilExpiry };
  }
  return { expiryStatus: 'ok', daysUntilExpiry };
}
