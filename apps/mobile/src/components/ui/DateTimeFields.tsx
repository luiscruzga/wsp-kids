/**
 * Custom date & time pickers (no native/browser pickers) styled with the design system.
 * Display format is always DD-MM-YYYY and HH:mm (24 h).
 */
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { formatDate, MONTHS, toDate, toIsoDate, WEEKDAYS_SHORT } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';
import { AppModal } from './AppModal';
import { Button, IconButton } from './Button';
import { Text } from './Text';

function FieldShell({ label, value, placeholder, icon: Icon, onPress, error }: { label?: string; value: string; placeholder: string; icon: typeof Clock; onPress: () => void; error?: string | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 6 }}>
      {label && (
        <Text variant="small" style={{ marginLeft: 2 }}>
          {label}
        </Text>
      )}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? ''} ${value || placeholder}`}
        style={({ pressed }) => [
          styles.shell,
          { backgroundColor: c.surface, borderColor: error ? c.danger : c.border, transform: [{ scale: pressed ? 0.99 : 1 }] },
        ]}
      >
        <Icon size={19} color={c.textMuted} strokeWidth={2.4} />
        <Text style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 16, color: value ? c.text : c.textMuted }}>{value || placeholder}</Text>
      </Pressable>
      {error && (
        <Text variant="small" color={c.danger}>
          {error}
        </Text>
      )}
    </View>
  );
}

export function Calendar({ value, onChange, min, max }: { value: Date | null; onChange: (d: Date) => void; min?: Date; max?: Date }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [cursor, setCursor] = useState(() => {
    const d = value ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [mode, setMode] = useState<'days' | 'years'>('days');

  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // Monday first
    const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return Array.from({ length: 42 }, (_, i) => {
      const day = i - offset + 1;
      return day >= 1 && day <= days ? new Date(cursor.getFullYear(), cursor.getMonth(), day) : null;
    });
  }, [cursor]);

  const today = toIsoDate(new Date());
  const selected = value ? toIsoDate(value) : null;
  const disabled = (d: Date) => (min && d < new Date(min.getFullYear(), min.getMonth(), min.getDate())) || (max && d > max);

  if (mode === 'years') {
    const current = cursor.getFullYear();
    const years = Array.from({ length: 30 }, (_, i) => new Date().getFullYear() + 1 - i);
    return (
      <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {years.map((y) => (
          <Pressable
            key={y}
            onPress={() => {
              setCursor(new Date(y, cursor.getMonth(), 1));
              setMode('days');
            }}
            style={[styles.year, { borderColor: c.border, backgroundColor: y === current ? c.primary : c.surface }]}
          >
            <Text variant="bodyBold" color={y === current ? c.onPrimary : c.text}>
              {y}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.calHeader}>
        <IconButton icon={ChevronLeft} label="Mes anterior" size={38} onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} />
        <Pressable onPress={() => setMode('years')} accessibilityRole="button" accessibilityLabel="Elegir año">
          <Text variant="h3">
            {MONTHS[cursor.getMonth()]} {cursor.getFullYear()}
          </Text>
        </Pressable>
        <IconButton icon={ChevronRight} label="Mes siguiente" size={38} onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} />
      </View>
      <View style={styles.grid}>
        {WEEKDAYS_SHORT.map((d) => (
          <View key={d} style={styles.cell}>
            <Text variant="tiny" muted>
              {d}
            </Text>
          </View>
        ))}
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={styles.cell} />;
          const iso = toIsoDate(d);
          const isSel = iso === selected;
          const isToday = iso === today;
          const off = disabled(d);
          return (
            <View key={i} style={styles.cell}>
              <Pressable
                disabled={!!off}
                onPress={() => onChange(d)}
                accessibilityRole="button"
                accessibilityLabel={formatDate(d)}
                accessibilityState={{ selected: isSel, disabled: !!off }}
                style={({ pressed }) => [
                  styles.day,
                  {
                    backgroundColor: isSel ? c.primary : pressed ? c.surfaceAlt : 'transparent',
                    borderColor: isSel || isToday ? c.border : 'transparent',
                    boxShadow: isSel ? `2px 2px 0px ${c.shadow}` : undefined,
                    opacity: off ? 0.3 : 1,
                  },
                ]}
              >
                <Text variant="bodyBold" color={isSel ? c.onPrimary : c.text}>
                  {d.getDate()}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function DateField({
  label,
  value,
  onChange,
  placeholder = 'DD-MM-YYYY',
  min,
  max,
  error,
}: {
  label?: string;
  /** ISO date "YYYY-MM-DD" or null */
  value: string | null;
  onChange: (iso: string | null) => void;
  placeholder?: string;
  min?: Date;
  max?: Date;
  error?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date | null>(toDate(value));
  return (
    <>
      <FieldShell
        label={label}
        value={value ? formatDate(value) : ''}
        placeholder={placeholder}
        icon={CalendarDays}
        error={error}
        onPress={() => {
          setDraft(toDate(value));
          setOpen(true);
        }}
      />
      <AppModal
        visible={open}
        onClose={() => setOpen(false)}
        title={label ?? 'Elige una fecha'}
        subtitle={draft ? formatDate(draft) : undefined}
        maxWidth={400}
        footer={
          <>
            <Button label="Limpiar" variant="ghost" onPress={() => { onChange(null); setOpen(false); }} />
            <Button label="Listo" disabled={!draft} onPress={() => { if (draft) onChange(toIsoDate(draft)); setOpen(false); }} />
          </>
        }
      >
        <Calendar value={draft} onChange={setDraft} min={min} max={max} />
      </AppModal>
    </>
  );
}

function Wheel({ values, value, onChange, label }: { values: number[]; value: number; onChange: (n: number) => void; label: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Text variant="tiny" muted center>
        {label}
      </Text>
      <ScrollView style={[styles.wheel, { borderColor: c.border, backgroundColor: c.surfaceAlt }]} contentContainerStyle={{ padding: 6, gap: 4 }}>
        {values.map((v) => {
          const sel = v === value;
          return (
            <Pressable
              key={v}
              onPress={() => onChange(v)}
              accessibilityRole="button"
              accessibilityState={{ selected: sel }}
              style={[styles.wheelItem, { backgroundColor: sel ? c.primary : 'transparent', borderColor: sel ? c.border : 'transparent' }]}
            >
              <Text style={{ fontFamily: fonts.display, fontSize: 20, color: sel ? c.onPrimary : c.text }}>{String(v).padStart(2, '0')}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function TimeField({
  label,
  value,
  onChange,
  minuteStep = 5,
  error,
}: {
  label?: string;
  /** "HH:mm" */
  value: string;
  onChange: (v: string) => void;
  minuteStep?: number;
  error?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [h, m] = (value || '00:00').split(':').map(Number);
  const [dh, setDh] = useState(h);
  const [dm, setDm] = useState(m);
  const presets = ['07:00', '08:00', '12:00', '18:00', '20:00', '21:00'];
  return (
    <>
      <FieldShell
        label={label}
        value={value}
        placeholder="HH:MM"
        icon={Clock}
        error={error}
        onPress={() => {
          setDh(h);
          setDm(m - (m % minuteStep));
          setOpen(true);
        }}
      />
      <AppModal
        visible={open}
        onClose={() => setOpen(false)}
        title={label ?? 'Elige una hora'}
        maxWidth={380}
        footer={
          <Button
            label={`Usar ${String(dh).padStart(2, '0')}:${String(dm).padStart(2, '0')}`}
            onPress={() => {
              onChange(`${String(dh).padStart(2, '0')}:${String(dm).padStart(2, '0')}`);
              setOpen(false);
            }}
          />
        }
      >
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Wheel label="HORA" values={Array.from({ length: 24 }, (_, i) => i)} value={dh} onChange={setDh} />
          <Wheel label="MINUTOS" values={Array.from({ length: 60 / minuteStep }, (_, i) => i * minuteStep)} value={dm} onChange={setDm} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {presets.map((p) => (
            <Button
              key={p}
              size="sm"
              variant="secondary"
              label={p}
              onPress={() => {
                const [ph, pm] = p.split(':').map(Number);
                setDh(ph);
                setDm(pm);
              }}
            />
          ))}
        </View>
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  shell: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: 14, height: 52 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: 2 },
  day: { width: '100%', height: '100%', maxWidth: 46, maxHeight: 46, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  year: { width: 76, height: 44, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  wheel: { height: 220, borderWidth: 2, borderRadius: radius.md },
  wheelItem: { height: 44, borderRadius: radius.sm, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
