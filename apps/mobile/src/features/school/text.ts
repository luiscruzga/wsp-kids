/** Kid-friendly wording for school duties (dates always through lib/format). */
import type { DutyKind, SchoolDuty } from '@/lib/api-types';
import { formatDate, toDate } from '@/lib/format';
import { palette } from '@/theme/tokens';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export const KIND_META: Record<DutyKind, { emoji: string; label: string; color: string }> = {
  test: { emoji: '📚', label: 'Prueba', color: palette.sky },
  assignment: { emoji: '✏️', label: 'Trabajo', color: palette.sunshine },
  bring: { emoji: '🎒', label: 'Llevar', color: palette.mint },
  sign: { emoji: '✍️', label: 'Firma', color: palette.bubblegum },
  other: { emoji: '📌', label: 'Pendiente', color: palette.grape },
};

/** "hoy", "mañana", "pasado mañana" or "jueves 12-03-2026". `today` is YYYY-MM-DD from the server when available. */
export function whenLabel(dueOn: string | null, today?: string): string {
  const d = toDate(dueOn);
  if (!d) return 'sin fecha';
  const t = toDate(today) ?? new Date();
  const base = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const diff = Math.round((d.getTime() - base) / 86_400_000);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff === 2) return 'pasado mañana';
  return `${WEEKDAYS[d.getDay()]} ${formatDate(d)}`;
}

/** "Prueba de Matemática" (title already says it) or "Trabajo de Ciencias". */
export function dutyTitle(d: Pick<SchoolDuty, 'title' | 'subject' | 'kind'>): string {
  return d.title || `${KIND_META[d.kind].label}${d.subject ? ` de ${d.subject}` : ''}`;
}

export function dutyQuestion(kind: DutyKind): { question: string; yes: string } {
  if (kind === 'test') return { question: '¿Ya estudiaste?', yes: '¡Sí, ya estudié!' };
  if (kind === 'assignment') return { question: '¿Ya lo terminaste?', yes: '¡Sí, ya lo terminé!' };
  if (kind === 'bring') return { question: '¿Ya lo dejaste listo en la mochila?', yes: '¡Sí, listo!' };
  if (kind === 'sign') return { question: '¿Ya se lo pasaste a tus papás?', yes: '¡Sí!' };
  return { question: '¿Ya lo hiciste?', yes: '¡Sí!' };
}
