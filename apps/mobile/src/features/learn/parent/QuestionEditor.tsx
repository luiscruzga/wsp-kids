import { Check, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Button, IconButton, Segmented, Text, TextField } from '@/components/ui';
import type { StudyQuestion } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export const TYPE_LABEL: Record<StudyQuestion['type'], string> = {
  mc: 'Alternativas',
  tf: 'Verdadero o falso',
  fill: 'Completar',
  order: 'Ordenar',
  match: 'Unir pares',
};

/** Validates a question edited by a parent; returns an error message or null. */
export function validateQuestion(q: StudyQuestion): string | null {
  if (!q.prompt.trim()) return 'Escribe la pregunta.';
  switch (q.type) {
    case 'mc': {
      const opts = (q.options ?? []).filter((o) => o.trim());
      if (opts.length < 2) return 'Agrega al menos 2 alternativas.';
      if (typeof q.answer !== 'number' || !q.options?.[q.answer]?.trim()) return 'Marca la alternativa correcta.';
      return null;
    }
    case 'tf':
      return typeof q.answer === 'boolean' ? null : 'Elige verdadero o falso.';
    case 'fill':
      return Array.isArray(q.answer) && q.answer.some((a) => a.trim()) ? null : 'Escribe al menos una respuesta aceptada.';
    case 'order':
      return (q.options ?? []).filter((o) => o.trim()).length >= 2 ? null : 'Agrega al menos 2 elementos para ordenar.';
    case 'match':
      return (q.pairs ?? []).filter((p) => p.a.trim() && p.b.trim()).length >= 2 ? null : 'Agrega al menos 2 pares.';
  }
}

export function QuestionEditor({ question, onClose, onSave }: { question: StudyQuestion | null; onClose: () => void; onSave: (q: StudyQuestion) => void }) {
  const { theme } = useTheme();
  const [q, setQ] = useState<StudyQuestion | null>(question);
  const [lines, setLines] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQ(question);
    setError(null);
    if (!question) return;
    if (question.type === 'fill') setLines(Array.isArray(question.answer) ? question.answer.join(', ') : '');
    else if (question.type === 'order') setLines((question.options ?? []).join('\n'));
    else if (question.type === 'match') setLines((question.pairs ?? []).map((p) => `${p.a} = ${p.b}`).join('\n'));
  }, [question]);

  if (!q) return <AppModal visible={false} onClose={onClose}>{null}</AppModal>;

  const build = (): StudyQuestion => {
    const base = { ...q, prompt: q.prompt.trim(), explanation: q.explanation?.trim() || null };
    if (q.type === 'mc') {
      const opts = (q.options ?? []).map((o) => o.trim());
      const right = typeof q.answer === 'number' ? opts[q.answer] : undefined;
      const clean = opts.filter(Boolean);
      return { ...base, options: clean, answer: right ? clean.indexOf(right) : -1 };
    }
    if (q.type === 'fill') return { ...base, answer: lines.split(',').map((s) => s.trim()).filter(Boolean) };
    if (q.type === 'order') return { ...base, options: lines.split('\n').map((s) => s.trim()).filter(Boolean) };
    if (q.type === 'match')
      return {
        ...base,
        pairs: lines
          .split('\n')
          .map((l) => l.split('='))
          .filter((p) => p.length >= 2)
          .map(([a, ...b]) => ({ a: a!.trim(), b: b.join('=').trim() }))
          .filter((p) => p.a && p.b),
      };
    return base;
  };

  const save = () => {
    const out = build();
    const err = validateQuestion(out);
    if (err) return setError(err);
    onSave(out);
  };

  const opts = q.options ?? [];
  return (
    <AppModal visible={!!question} onClose={onClose} title={`Editar · ${TYPE_LABEL[q.type]}`} maxWidth={560}>
      <TextField label="Pregunta" multiline value={q.prompt} onChangeText={(prompt) => setQ({ ...q, prompt })} maxLength={400} />
      {q.type === 'mc' && (
        <View style={{ gap: 8 }}>
          <Text variant="small">Alternativas (toca el círculo para marcar la correcta)</Text>
          {opts.map((o, i) => {
            const right = q.answer === i;
            return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable onPress={() => setQ({ ...q, answer: i })} accessibilityRole="radio" accessibilityState={{ checked: right }} accessibilityLabel={`Marcar alternativa ${i + 1} como correcta`} hitSlop={6}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: right ? palette.mint : theme.colors.surface, alignItems: 'center', justifyContent: 'center' }}>{right && <Check size={16} color={palette.ink} strokeWidth={3} />}</View>
                </Pressable>
                <View style={{ flex: 1 }}>
                  <TextField value={o} onChangeText={(t) => setQ({ ...q, options: opts.map((x, k) => (k === i ? t : x)) })} maxLength={160} placeholder={`Alternativa ${i + 1}`} />
                </View>
                {opts.length > 2 && (
                  <IconButton
                    icon={Trash2}
                    label="Quitar alternativa"
                    size={38}
                    variant="ghost"
                    onPress={() => {
                      const a = typeof q.answer === 'number' ? q.answer : 0;
                      setQ({ ...q, options: opts.filter((_, k) => k !== i), answer: a === i ? 0 : a > i ? a - 1 : a });
                    }}
                  />
                )}
              </View>
            );
          })}
          {opts.length < 4 && <Button label="Agregar alternativa" icon={Plus} variant="ghost" size="sm" onPress={() => setQ({ ...q, options: [...opts, ''] })} />}
        </View>
      )}
      {q.type === 'tf' && (
        <Segmented
          value={q.answer === false ? 'f' : 't'}
          onChange={(v) => setQ({ ...q, answer: v === 't' })}
          options={[
            { value: 't', label: 'Verdadero' },
            { value: 'f', label: 'Falso' },
          ]}
        />
      )}
      {q.type === 'fill' && <TextField label="Respuestas aceptadas (separadas por coma)" value={lines} onChangeText={setLines} hint="No importan mayúsculas ni tildes." maxLength={300} />}
      {q.type === 'order' && <TextField label="Elementos en el orden correcto (uno por línea)" multiline value={lines} onChangeText={setLines} hint="Pandi los desordena al jugar." inputStyle={{ minHeight: 120, textAlignVertical: 'top' }} maxLength={1200} />}
      {q.type === 'match' && <TextField label="Pares (uno por línea: palabra = significado)" multiline value={lines} onChangeText={setLines} inputStyle={{ minHeight: 120, textAlignVertical: 'top' }} maxLength={1600} />}
      <TextField label="Explicación (opcional)" multiline value={q.explanation ?? ''} onChangeText={(explanation) => setQ({ ...q, explanation })} maxLength={400} hint="Se muestra después de responder." />
      <Segmented
        value={String(q.difficulty) as '1' | '2' | '3'}
        onChange={(v) => setQ({ ...q, difficulty: Number(v) as 1 | 2 | 3 })}
        options={[
          { value: '1', label: 'Fácil' },
          { value: '2', label: 'Media' },
          { value: '3', label: 'Difícil' },
        ]}
      />
      {error && (
        <View style={{ padding: 10, borderRadius: radius.md, backgroundColor: theme.colors.notice, borderWidth: 2, borderColor: theme.colors.border }}>
          <Text variant="small">{error}</Text>
        </View>
      )}
      <Button label="Guardar cambios" icon={Check} onPress={save} />
    </AppModal>
  );
}
