import { LifeBuoy } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AppModal, Button, Chip, Text, TextField, useToast } from '@/components/ui';
import { errorMessage, post } from '@/lib/api';
import { getCurrentLocation } from '@/lib/location';
import { useTheme } from '@/theme/ThemeProvider';

/** Fuera del componente: el React Compiler no admite `?.` dentro de un try. */
async function sendSos(note: string | undefined) {
  const loc = await getCurrentLocation(true);
  await post('/v1/sos', { lat: loc?.lat, lng: loc?.lng, note });
}

const REASONS = ['Alguien me molesta', 'Me dijeron algo feo', 'Un desconocido me escribió', 'Me siento triste', 'Otra cosa'];

/** Kid "I need help" button: alerts all their parents (high priority push) with location. */
export function SosButton({ compact }: { compact?: boolean }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    const text = [reason, note.trim()].filter(Boolean).join(' — ') || undefined;
    try {
      await sendSos(text);
      setOpen(false);
      setReason(null);
      setNote('');
      toast.success('¡Listo! Avisamos a tus papás 💛', 'Ya saben que necesitas ayuda.');
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    }
    setSending(false);
  };

  return (
    <>
      <Button label={compact ? undefined : 'Necesito ayuda'} icon={LifeBuoy} variant="danger" size={compact ? 'sm' : 'md'} onPress={() => setOpen(true)} accessibilityLabel="Necesito ayuda" />
      <AppModal visible={open} onClose={() => setOpen(false)} title="¿Necesitas ayuda?" subtitle="Avisaremos a tus papás ahora mismo. Hiciste bien en pedir ayuda." maxWidth={440}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {REASONS.map((r) => (
            <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(reason === r ? null : r)} />
          ))}
        </View>
        <TextField label="¿Quieres contar algo más? (opcional)" multiline value={note} onChangeText={setNote} placeholder="Puedes escribir aquí…" maxLength={300} />
        <Text variant="small" muted>
          También les enviaremos dónde estás para que puedan ayudarte.
        </Text>
        <Button label="Avisar a mis papás" icon={LifeBuoy} variant="danger" size="lg" loading={sending} onPress={send} full />
        <View style={{ height: 2, backgroundColor: theme.colors.borderSoft }} />
        <Text variant="small" muted center>
          Si es una emergencia, pídele a un adulto que llame al 133 (Carabineros) o al 131 (Ambulancia).
        </Text>
      </AppModal>
    </>
  );
}
