import type { Subject } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

export interface SubjectMeta {
  id: Subject;
  label: string;
  emoji: string;
  color: string;
}

export const SUBJECTS: SubjectMeta[] = [
  { id: 'matematicas', label: 'Matemáticas', emoji: '🔢', color: palette.sky },
  { id: 'lenguaje', label: 'Lenguaje', emoji: '📖', color: palette.bubblegum },
  { id: 'ingles', label: 'Inglés', emoji: '🇬🇧', color: palette.mint },
  { id: 'historia', label: 'Historia', emoji: '🏛️', color: palette.sunshine },
  { id: 'ciencias', label: 'Ciencias', emoji: '🔬', color: palette.lime },
  { id: 'otro', label: 'Otro', emoji: '✨', color: palette.grape },
];

export const SUBJECT_BY_ID = Object.fromEntries(SUBJECTS.map((s) => [s.id, s])) as Record<Subject, SubjectMeta>;

export function subjectMeta(id: Subject | string | null | undefined): SubjectMeta {
  return SUBJECT_BY_ID[(id as Subject) ?? 'otro'] ?? SUBJECT_BY_ID.otro;
}

/** Chilean básica 1° a 6° (the built-in content covers these). */
export const GRADES = [1, 2, 3, 4, 5, 6] as const;
export type Grade = (typeof GRADES)[number];

export function gradeLabel(g: number): string {
  return `${g}° básico`;
}

/** Extra grades parents can pick for their own material. */
export const PARENT_GRADES = ['1° básico', '2° básico', '3° básico', '4° básico', '5° básico', '6° básico', '7° básico', '8° básico', '1° medio', '2° medio'];
