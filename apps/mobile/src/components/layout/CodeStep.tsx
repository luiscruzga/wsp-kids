import { MailCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, OtpInput, Text, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

/** Shared "enter the 6-digit code" step for sign-in, sign-up and password reset. */
export function CodeStep({
  destination,
  devCode,
  onSubmit,
  onResend,
  onBack,
  submitLabel = 'Confirmar',
  children,
}: {
  destination?: string;
  devCode?: string | null;
  onSubmit: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
  onBack: () => void;
  submitLabel?: string;
  children?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(30);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = async (value = code) => {
    if (value.length !== 6) return;
    setLoading(true);
    setError(null);
    try {
      await onSubmit(value);
    } catch (e) {
      setError(errorMessage(e));
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.springify()} style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderRadius: radius.md, backgroundColor: theme.colors.surfaceAlt, borderWidth: 2, borderColor: theme.colors.border }}>
        <MailCheck size={26} color={theme.colors.primary} strokeWidth={2.4} />
        <Text style={{ flex: 1 }}>
          Te enviamos un código de 6 dígitos{destination ? ` a ${destination}` : ''}. Escríbelo aquí abajo.
        </Text>
      </View>
      <OtpInput value={code} onChange={setCode} onComplete={(v) => submit(v)} error={!!error} />
      {error && error !== 'Código incorrecto.' && (
        <Text variant="small" color={theme.colors.danger} center>
          {error}
        </Text>
      )}
      {devCode && (
        <Text variant="small" muted center>
          Código de desarrollo: <Text variant="small">{devCode}</Text>
        </Text>
      )}
      {children}
      <Button label={submitLabel} loading={loading} disabled={code.length !== 6} onPress={() => submit()} full size="lg" />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Button label="Volver" variant="ghost" size="sm" onPress={onBack} />
        <Button
          label={cooldown > 0 ? `Reenviar en ${cooldown}s` : 'Reenviar código'}
          variant="ghost"
          size="sm"
          disabled={cooldown > 0}
          onPress={async () => {
            try {
              await onResend();
              setCooldown(30);
              toast.success('Código reenviado');
            } catch (e) {
              toast.error('No pudimos reenviar', errorMessage(e));
            }
          }}
        />
      </View>
    </Animated.View>
  );
}
