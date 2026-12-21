/**
 * Chilean RUT/RUN helpers. Stored form: "12345678-5" (no dots, uppercase K).
 * The school portal (Betel) uses the RUN body without the check digit as the student's username.
 */

/** Strips dots, spaces and dashes; uppercases K. "12.345.678-5" → "123456785". */
export const cleanRut = (s: string) => s.replace(/[^0-9kK]/g, '').toUpperCase();

export function checkDigit(body: string): string {
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const r = 11 - (sum % 11);
  return r === 11 ? '0' : r === 10 ? 'K' : String(r);
}

/** Returns "12345678-5" when the RUT is valid (check digit included), otherwise null. */
export function normalizeRut(input: string): string | null {
  const c = cleanRut(input);
  if (!/^\d{6,9}[0-9K]$/.test(c)) return null;
  const body = c.slice(0, -1).replace(/^0+/, '');
  const dv = c.slice(-1);
  if (body.length < 6 || checkDigit(body) !== dv) return null;
  return `${body}-${dv}`;
}

/** "12345678-5" → "12.345.678-5" for display. */
export function formatRut(rut: string): string {
  const [body, dv] = rut.split('-');
  return `${body!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`;
}

export const rutBody = (rut: string) => rut.split('-')[0]!;

/**
 * True when a RUN coming from Betel matches our stored RUT. Betel may send it with or without dots,
 * dash or check digit, so both the full RUT and the bare body are accepted.
 */
export function sameRun(stored: string, other: string | null | undefined): boolean {
  if (!other) return false;
  const o = cleanRut(other).replace(/^0+/, '');
  const full = cleanRut(stored);
  return o.length > 0 && (o === full || o === rutBody(stored));
}
