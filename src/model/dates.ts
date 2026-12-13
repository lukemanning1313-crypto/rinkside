// Calendar dates are plain YYYY-MM-DD strings in the coach's own time zone (never UTC, or an evening practice jumps a day).

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function today(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return isoDate(d);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(iso: string): number {
  return new Date(iso + 'T12:00:00').getDay();
}

/** The Monday of that date's week. */
export function monday(iso: string): string {
  return addDays(iso, -((dayOfWeek(iso) + 6) % 7));
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
}

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
