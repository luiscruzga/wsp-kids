/**
 * Replaces window.alert / window.confirm / Alert.alert with themed modals.
 *   const dialog = useDialog();
 *   if (await dialog.confirm({ title: '¿Eliminar?', tone: 'danger' })) { ... }
 */
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react-native';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { AppModal } from './AppModal';
import { Button } from './Button';
import { Text } from './Text';

type Tone = 'info' | 'danger' | 'success' | 'warning';

interface DialogOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: Tone;
}

interface DialogApi {
  confirm: (o: DialogOptions) => Promise<boolean>;
  alert: (o: DialogOptions) => Promise<void>;
}

const Ctx = createContext<DialogApi | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const [state, setState] = useState<(DialogOptions & { kind: 'confirm' | 'alert' }) | null>(null);
  const resolver = useRef<(v: boolean) => void>(() => {});

  const open = useCallback((kind: 'confirm' | 'alert', o: DialogOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setState({ ...o, kind });
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current(v);
    setState(null);
  };

  const api = useMemo<DialogApi>(
    () => ({
      confirm: (o) => open('confirm', o),
      alert: async (o) => {
        await open('alert', o);
      },
    }),
    [open],
  );

  const tone = state?.tone ?? 'info';
  const toneColor = { info: theme.colors.info, danger: theme.colors.danger, success: theme.colors.success, warning: theme.colors.warning }[tone];
  const Icon = { info: Info, danger: ShieldAlert, success: CheckCircle2, warning: AlertTriangle }[tone];

  return (
    <Ctx.Provider value={api}>
      {children}
      <AppModal visible={!!state} onClose={() => close(false)} variant="dialog" maxWidth={420} scroll={false}>
        {state && (
          <View style={{ alignItems: 'center', gap: 12, paddingTop: 4 }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: radius.lg,
                backgroundColor: toneColor,
                borderWidth: 2,
                borderColor: theme.colors.border,
                alignItems: 'center',
                justifyContent: 'center',
                transform: [{ rotate: '-6deg' }],
                boxShadow: `3px 3px 0px ${theme.colors.shadow}`,
              }}
            >
              <Icon size={30} color="#1E1B2E" strokeWidth={2.5} />
            </View>
            <Text variant="h2" center>
              {state.title}
            </Text>
            {state.message && (
              <Text muted center>
                {state.message}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' }}>
              {state.kind === 'confirm' && (
                <Button label={state.cancelLabel ?? 'Cancelar'} variant="secondary" onPress={() => close(false)} style={{ flex: 1 }} />
              )}
              <Button
                label={state.confirmLabel ?? (state.kind === 'alert' ? 'Entendido' : 'Confirmar')}
                variant={tone === 'danger' ? 'danger' : 'primary'}
                onPress={() => close(true)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
      </AppModal>
    </Ctx.Provider>
  );
}

export function useDialog(): DialogApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDialog must be used inside <DialogProvider>');
  return ctx;
}
