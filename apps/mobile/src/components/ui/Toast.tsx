import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react-native';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeOutUp, LinearTransition, SlideInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { Text } from './Text';

type Tone = 'success' | 'error' | 'info' | 'warning';
interface Toast {
  id: number;
  title: string;
  message?: string;
  tone: Tone;
  onPress?: () => void;
}

interface ToastApi {
  show: (t: Omit<Toast, 'id' | 'tone'> & { tone?: Tone; duration?: number }) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
}

const Ctx = createContext<ToastApi | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();

  const remove = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback<ToastApi['show']>(
    ({ duration = 3800, tone = 'info', ...t }) => {
      const id = ++seq;
      setToasts((list) => [...list.slice(-2), { ...t, tone, id }]);
      setTimeout(() => remove(id), duration);
    },
    [remove],
  );
  const api = useMemo<ToastApi>(
    () => ({ show, success: (title, message) => show({ title, message, tone: 'success' }), error: (title, message) => show({ title, message, tone: 'error' }) }),
    [show],
  );

  const toneStyle: Record<Tone, { bg: string; Icon: typeof Info }> = {
    success: { bg: theme.colors.success, Icon: CheckCircle2 },
    error: { bg: theme.colors.danger, Icon: XCircle },
    info: { bg: theme.colors.info, Icon: Info },
    warning: { bg: theme.colors.warning, Icon: AlertTriangle },
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 10 }]}>
        {toasts.map((t) => {
          const { bg, Icon } = toneStyle[t.tone];
          return (
            <Animated.View key={t.id} entering={SlideInUp.springify().damping(15)} exiting={FadeOutUp.duration(200)} layout={LinearTransition}>
              <Pressable
                onPress={() => {
                  t.onPress?.();
                  remove(t.id);
                }}
                accessibilityRole="alert"
                style={[
                  styles.toast,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, boxShadow: `4px 4px 0px ${theme.colors.shadow}` },
                ]}
              >
                <View style={[styles.icon, { backgroundColor: bg, borderColor: theme.colors.border }]}>
                  <Icon size={18} color="#1E1B2E" strokeWidth={2.6} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyBold">{t.title}</Text>
                  {t.message && (
                    <Text variant="small" muted numberOfLines={3}>
                      {t.message}
                    </Text>
                  )}
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 12, right: 12, alignItems: 'center', gap: 8, zIndex: 9999 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 2,
    borderRadius: radius.lg,
    width: '100%',
    maxWidth: 440,
  },
  icon: { width: 34, height: 34, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
