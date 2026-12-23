/**
 * Timezone-safe calendar date helpers (all dates are local YYYY-MM-DD strings).
 */

const DAY_MS = 86400000;

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDateISO(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayISO() {
  return formatDateISO(new Date());
}

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function isoToUTC(iso) {
  const { year, month, day } = parseISO(iso);
  return Date.UTC(year, month - 1, day);
}

export function utcToISO(utcMs) {
  const dt = new Date(utcMs);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function addDays(iso, days) {
  return utcToISO(isoToUTC(iso) + days * DAY_MS);
}

/** Returns b - a in whole calendar days */
export function diffDays(a, b) {
  return Math.round((isoToUTC(b) - isoToUTC(a)) / DAY_MS);
}

export function dayOfWeek(iso) {
  return new Date(isoToUTC(iso)).getUTCDay(); // 0 = Sun ... 6 = Sat
}

export function daysInMonth(year, month1Based) {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function getMonthISO(year, month1Based) {
  return `${year}-${pad2(month1Based)}`;
}

export function formatShortDate(iso) {
  const { year, month, day } = parseISO(iso);
  const dt = new Date(year, month - 1, day);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatMonthYear(year, month1Based) {
  const dt = new Date(year, month1Based - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatWeekdayShort(iso) {
  const { year, month, day } = parseISO(iso);
  const dt = new Date(year, month - 1, day);
  return dt.toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatDayHeader(iso) {
  const today = getTodayISO();
  const delta = diffDays(today, iso);
  const { year, month, day } = parseISO(iso);
  const dt = new Date(year, month - 1, day);
  const datePart = dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  if (delta === 0) return { prefix: 'Today', full: datePart };
  if (delta === -1) return { prefix: 'Yesterday', full: datePart };
  if (delta === 1) return { prefix: 'Tomorrow', full: datePart };
  return { prefix: formatWeekdayShort(iso), full: datePart };
}

export function formatFullDate(iso) {
  const { year, month, day } = parseISO(iso);
  const dt = new Date(year, month - 1, day);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function cToF(c) {
  return Math.round(((c * 9) / 5 + 32) * 100) / 100;
}

export function fToC(f) {
  return Math.round((((f - 32) * 5) / 9) * 100) / 100;
}

export function getStartOfWeek(iso, weekStartsOn = 0) {
  const dow = dayOfWeek(iso);
  const diff = (dow - weekStartsOn + 7) % 7;
  return addDays(iso, -diff);
}

export function validPressure(value) {
  return typeof value === 'string' && /^[1-9]\d{0,2}\/[1-9]\d{0,2}$/.test(value);
}

export function temperature(entry, unit) {
  if (!entry.bbt) return null;
  const value = Number(entry.bbt);
  if (!entry.bbtUnit || entry.bbtUnit === unit) return value;
  return Number((unit === 'C' ? (value - 32) / 1.8 : value * 1.8 + 32).toFixed(2));
}
