/** "Nueva encuesta" sheet: question, 2–8 options, single/multiple, anonymous and optional close time. */
import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AppModal, Button, DateField, IconButton, Segmented, Switch, Text, TextField, TimeField } from '@/components/ui';
import type { PollDraft } from '@/hooks/queries';
import { formatDateTime, toIsoDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

const MAX_OPTIONS = 8;

export function PollComposer({ visible, onClose, onCreate, busy }: { visible: boolean; onClose: () => void; onCreate: (p: PollDraft) => Promise<boolean>; busy?: boolean }) {
  const { theme } = useTheme();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [mode, setMode] = useState<'single' | 'multiple'>('single');
  const [anonymous, setAnonymous] = useState(false);
  const [autoClose, setAutoClose] = useState(false);
  const [day, setDay] = useState<string | null>(toIsoDate(new Date()));
  const [time, setTime] = useState(() => {
    const d = new Date(Date.now() + 60 * 60_000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0')}`;
  });
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setQuestion('');
    setOptions(['', '']);
    setMode('single');
    setAnonymous(false);
    setAutoClose(false);
    setError(null);
  };

  const closesAt = (() => {
    if (!autoClose || !day) return null;
    const [y, m, d] = day.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    return new Date(y!, m! - 1, d!, hh, mm);
  })();

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const dupes = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;

  const submit = async () => {
    if (!question.trim()) return setError('Escribe la pregunta ✏️');
    if (filled.length < 2) return setError('Agrega al menos 2 opciones');
    if (dupes) return setError('Hay opciones repetidas');
    if (closesAt && closesAt.getTime() < Date.now() + 2 * 60_000) return setError('Elige una hora de cierre en el futuro ⏰');
    setError(null);
    const ok = await onCreate({ question: question.trim(), options: filled, multiple: mode === 'multiple', anonymous, ...(closesAt ? { closesAt: closesAt.toISOString() } : {}) });
    if (ok) {
      reset();
      onClose();
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Nueva encuesta 📊"
      subtitle="Pregunta algo y que todos voten"
      maxWidth={520}
      scroll
      footer={
        <>
          <Button label="Cancelar" variant="ghost" onPress={onClose} />
          <Button label="Crear encuesta" onPress={submit} loading={busy} />
        </>
      }
    >
      <View style={{ gap: 14 }}>
        <TextField label="Pregunta" value={question} onChangeText={setQuestion} placeholder="¿A qué jugamos hoy?" maxLength={140} autoFocus />
        <View style={{ gap: 8 }}>
          <Text variant="bodyBold">Opciones</Text>
          {options.map((o, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <TextField
                  value={o}
                  onChangeText={(v) => setOptions(options.map((x, j) => (j === i ? v : x)))}
                  placeholder={`Opción ${i + 1}`}
                  maxLength={80}
                  accessibilityLabel={`Opción ${i + 1}`}
                />
              </View>
              {options.length > 2 && <IconButton icon={Trash2} label={`Quitar opción ${i + 1}`} variant="ghost" onPress={() => setOptions(options.filter((_, j) => j !== i))} />}
            </View>
          ))}
          {options.length < MAX_OPTIONS && <Button label="Agregar opción" icon={Plus} variant="secondary" size="sm" onPress={() => setOptions([...options, ''])} />}
        </View>
        <Segmented
          options={[
            { value: 'single', label: 'Una respuesta' },
            { value: 'multiple', label: 'Varias respuestas' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <Switch value={anonymous} onChange={setAnonymous} label="Votación anónima 🙈" description="Los demás no ven quién votó qué" />
        <Switch value={autoClose} onChange={setAutoClose} label="Cerrar a una hora" description="Si no, la cierras tú cuando quieras" />
        {autoClose && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <DateField label="Día" value={day} onChange={setDay} min={new Date(new Date().setHours(0, 0, 0, 0))} max={new Date(Date.now() + 30 * 86_400_000)} />
            </View>
            <View style={{ flex: 1 }}>
              <TimeField label="Hora" value={time} onChange={setTime} />
            </View>
          </View>
        )}
        {autoClose && closesAt && (
          <Text variant="small" muted>
            Se cerrará el {formatDateTime(closesAt)}
          </Text>
        )}
        {!!error && (
          <Text variant="bodyBold" color={theme.colors.danger}>
            {error}
          </Text>
        )}
      </View>
    </AppModal>
  );
}
