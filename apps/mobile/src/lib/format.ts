/**
 * Formatting rules (see STYLES.md):
 * - Dates: DD-MM-YYYY. Times: HH:mm or HH:mm:ss (24h, never am/pm).
 * - Numbers: thousands separator "." (es-CL). Money: Chilean pesos "$12.345".
 * Implemented by hand so it behaves identically on Hermes, web and every locale.
 */

const pad = (n: number, len = 2) => String(Math.trunc(n)).padStart(len, '0');

export function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value: string | number | Date | null | undefined): string {
  const d = toDate(value);
  return d ? `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}` : '—';
}

export function formatTime(value: string | number | Date | null | undefined, withSeconds = false): string {
  const d = toDate(value);
  if (!d) return '—';
  const base = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withSeconds ? `${base}:${pad(d.getSeconds())}` : base;
}

export function formatDateTime(value: string | number | Date | null | undefined, withSeconds = false): string {
  const d = toDate(value);
  return d ? `${formatDate(d)} ${formatTime(d, withSeconds)}` : '—';
}

/** "YYYY-MM-DD" for the API (local date, not UTC). */
export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Friendly relative stamp for chat lists: "14:05", "ayer", "lun", "03-11-2026". */
export function formatChatStamp(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (diffDays <= 0) return formatTime(d);
  if (diffDays === 1) return 'ayer';
  if (diffDays < 7) return ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()];
  return formatDate(d);
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const negative = value < 0;
  const fixed = Math.abs(value).toFixed(decimals);
  const [int, dec] = fixed.split('.');
  const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}${withDots}${dec ? `,${dec}` : ''}`;
}

export function formatCLP(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value < 0 ? '-' : ''}$${formatNumber(Math.round(Math.abs(value)))}`;
}

/** Parse a user-typed number with "." thousands and "," decimals. */
export function parseNumber(text: string): number | null {
  const clean = text.replace(/[^\d,-]/g, '').replace(',', '.');
  if (!clean || clean === '-') return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${formatNumber(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Countdown clock: 75 → "1:15", 3725 → "1:02:05". */
export function formatCountdown(totalSeconds: number): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export const WEEKDAYS_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** "hace un momento", "hace 5 min", "hace 2 h", "ayer a las 14:05", "el 03-11-2026" (presence / last seen). */
export function formatRelativePast(value: string | Date | null | undefined, now = Date.now()): string {
  const d = toDate(value);
  if (!d) return '';
  const mins = Math.floor((now - d.getTime()) / 60_000);
  if (mins < 1) return 'hace un momento';
  if (mins < 60) return `hace ${mins} min`;
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (d.getTime() >= startOfToday) return `hace ${Math.floor(mins / 60)} h`;
  if (d.getTime() >= startOfToday - 86_400_000) return `ayer a las ${formatTime(d)}`;
  return `el ${formatDate(d)}`;
}

/** Chilean RUT check digit (módulo 11). */
function rutCheckDigit(body: string): string {
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const r = 11 - (sum % 11);
  return r === 11 ? '0' : r === 10 ? 'K' : String(r);
}

/** Formats a RUT while typing: "123456785" → "12.345.678-5" (keeps only digits and K). */
export function formatRut(input: string): string {
  const c = input.replace(/[^0-9kK]/g, '').toUpperCase().slice(0, 9);
  if (c.length < 2) return c;
  const body = c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${body}-${c.slice(-1)}`;
}

/** True when the RUT (any format) has a valid check digit. */
export function isValidRut(input: string): boolean {
  const c = input.replace(/[^0-9kK]/g, '').toUpperCase();
  if (!/^\d{6,9}[0-9K]$/.test(c)) return false;
  const body = c.slice(0, -1).replace(/^0+/, '');
  return body.length >= 6 && rutCheckDigit(body) === c.slice(-1);
}
