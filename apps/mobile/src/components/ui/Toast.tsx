import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { overlayEnter, radius } from '@/theme/tokens';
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

interface ToastState {
  toasts: Toast[];
  remove: (id: number) => void;
  /** Open modal layers, oldest first. Toasts render in the newest one so they are never hidden behind a modal. */
  layers: number[];
  setLayers: Dispatch<SetStateAction<number[]>>;
}
const StateCtx = createContext<ToastState | null>(null);
let layerSeq = 0;
function nextSeq() {
  seq += 1;
  return seq;
}
function nextLayerSeq() {
  layerSeq += 1;
  return layerSeq;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [layers, setLayers] = useState<number[]>([]);

  const remove = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback<ToastApi['show']>(
    ({ duration = 3800, tone = 'info', ...t }) => {
      const id = nextSeq();
      setToasts((list) => [...list.slice(-2), { ...t, tone, id }]);
      setTimeout(() => remove(id), duration);
    },
    [remove],
  );
  const api = useMemo<ToastApi>(
    () => ({ show, success: (title, message) => show({ title, message, tone: 'success' }), error: (title, message) => show({ title, message, tone: 'error' }) }),
    [show],
  );
  const state = useMemo<ToastState>(() => ({ toasts, remove, layers, setLayers }), [toasts, remove, layers]);

  return (
    <Ctx.Provider value={api}>
      <StateCtx.Provider value={state}>
        {children}
        {layers.length === 0 && <ToastHost />}
      </StateCtx.Provider>
    </Ctx.Provider>
  );
}

/**
 * Put this inside anything that opens its own native layer (an RN `Modal`): while mounted, toasts show
 * here instead of in the app root, which would be covered by the modal. `AppModal` already includes it.
 */
export function ToastLayer() {
  const state = useContext(StateCtx);
  const [id] = useState(nextLayerSeq);
  const setLayers = state?.setLayers;
  useEffect(() => {
    if (!setLayers) return;
    setLayers((l) => [...l, id]);
    return () => setLayers((l) => l.filter((x) => x !== id));
  }, [setLayers, id]);
  return state && state.layers[state.layers.length - 1] === id ? <ToastHost /> : null;
}

function ToastHost() {
  const state = useContext(StateCtx)!;
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const toneStyle: Record<Tone, { bg: string; Icon: typeof Info }> = {
    success: { bg: theme.colors.success, Icon: CheckCircle2 },
    error: { bg: theme.colors.danger, Icon: XCircle },
    info: { bg: theme.colors.info, Icon: Info },
    warning: { bg: theme.colors.warning, Icon: AlertTriangle },
  };

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 10 }]}>
      {state.toasts.map((t) => {
        const { bg, Icon } = toneStyle[t.tone];
        return (
          <Animated.View key={t.id} entering={FadeInDown.duration(overlayEnter.duration).easing(Easing.out(Easing.cubic))} exiting={FadeOutUp.duration(180)} layout={LinearTransition.duration(200)}>
            <Pressable
              onPress={() => {
                t.onPress?.();
                state.remove(t.id);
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
