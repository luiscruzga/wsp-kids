/**
 * "Compartir rápido": one entry point (floating button, call screen, chat) that lets a kid grab
 * an image — camera, gallery, screen capture (web) or clipboard (web) — and send it to a room or
 * the current call in two taps. The image is handed to /app/quick-share via share-store.
 */
import { router } from 'expo-router';
import { Camera, ClipboardPaste, ImagePlus, MonitorUp } from 'lucide-react-native';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AppModal, Text, useToast } from '@/components/ui';
import { setPendingShare } from '@/features/share-store';
import { pickImageUri } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { canCaptureScreen, canPasteImage, captureScreen, pasteImage } from './capture';

export interface QuickShareOptions {
  /** Preselect this room in the quick-share screen (e.g. the open chat or the current call). */
  roomId?: string;
}

interface Ctx {
  open: (opts?: QuickShareOptions) => void;
  /** Skip the source sheet: hand an already obtained image URI straight to quick-share. */
  shareUri: (uri: string, opts?: QuickShareOptions) => void;
}

const QuickShareContext = createContext<Ctx>({ open: () => {}, shareUri: () => {} });

export const useQuickShare = () => useContext(QuickShareContext);

export function QuickShareProvider({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const [opts, setOpts] = useState<QuickShareOptions | null>(null);

  const shareUri = useCallback((uri: string, o?: QuickShareOptions) => {
    setPendingShare(uri);
    setOpts(null);
    router.push({ pathname: '/app/quick-share', params: { ...(o?.roomId ? { roomId: o.roomId } : {}), t: String(Date.now()) } });
  }, []);

  const run = async (fn: () => Promise<string | null>, failMsg?: string) => {
    const current = opts ?? {};
    setOpts(null);
    const uri = await fn();
    if (uri) shareUri(uri, current);
    else if (failMsg) toast.show({ title: failMsg });
  };

  const sources = [
    Platform.OS !== 'web' && { key: 'camera', label: 'Cámara', icon: Camera, tint: palette.sky, onPress: () => run(() => pickImageUri({ camera: true })) },
    { key: 'gallery', label: Platform.OS === 'web' ? 'Elegir imagen' : 'Galería', icon: ImagePlus, tint: palette.bubblegum, onPress: () => run(() => pickImageUri()) },
    canCaptureScreen && { key: 'screen', label: 'Capturar pantalla', icon: MonitorUp, tint: palette.mint, onPress: () => run(captureScreen, 'No se capturó la pantalla') },
    canPasteImage && { key: 'paste', label: 'Pegar captura', icon: ClipboardPaste, tint: palette.sunshine, onPress: () => run(pasteImage, 'No hay ninguna imagen copiada') },
  ].filter(Boolean) as { key: string; label: string; icon: typeof Camera; tint: string; onPress: () => void }[];

  const value = useMemo<Ctx>(() => ({ open: (o) => setOpts(o ?? {}), shareUri }), [shareUri]);

  return (
    <QuickShareContext.Provider value={value}>
      {children}
      <AppModal visible={!!opts} onClose={() => setOpts(null)} title="Compartir rápido" subtitle="Elige de dónde sacar la imagen" maxWidth={460}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {sources.map((s) => (
            <Pressable
              key={s.key}
              onPress={s.onPress}
              accessibilityRole="button"
              accessibilityLabel={s.label}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: '45%',
                minHeight: 104,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderColor: c.border,
                backgroundColor: s.tint,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                boxShadow: pressed ? undefined : `4px 4px 0px ${c.shadow}`,
                transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }],
              })}
            >
              <s.icon size={30} color={palette.ink} strokeWidth={2.4} />
              <Text variant="bodyBold" color={palette.ink}>
                {s.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {Platform.OS === 'web' && (
          <Text variant="small" muted center>
            Tip: saca una captura (Win+Shift+S o ⌘+Ctrl+Shift+4) y toca “Pegar captura”.
          </Text>
        )}
      </AppModal>
    </QuickShareContext.Provider>
  );
}
