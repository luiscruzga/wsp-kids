import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo, Wordmark } from '@/components/brand';
import { Text } from '@/components/ui';
import { AUTH_MODE } from '@/lib/env';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { ThemeToggle } from './AppShell';

const BUBBLES = [
  { text: '¿jugamos Adopt Me? 🐶', color: palette.sky, top: '16%', left: '10%', rot: '-6deg' },
  { text: 'tu papá aprobó a Mati ✅', color: palette.mint, top: '36%', left: '38%', rot: '4deg' },
  { text: 'llamada en 5 min 📞', color: palette.sunshine, top: '58%', left: '12%', rot: '-3deg' },
  { text: '¡gg! 🏆', color: palette.bubblegum, top: '74%', left: '52%', rot: '7deg' },
];

function ArtPanel() {
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, backgroundColor: palette.tangerine, borderRightWidth: 2, borderColor: palette.ink, padding: 40, justifyContent: 'space-between', overflow: 'hidden' }}>
      <Wordmark height={46} tone="cream" />
      <View style={{ flex: 1 }}>
        {BUBBLES.map((b, i) => (
          <Animated.View
            key={b.text}
            entering={FadeInRight.delay(200 + i * 180).springify().damping(13).stiffness(220).mass(1)}
            style={{
              position: 'absolute',
              top: b.top as any,
              left: b.left as any,
              transform: [{ rotate: b.rot }],
              backgroundColor: b.color,
              borderWidth: 2,
              borderColor: palette.ink,
              borderRadius: radius.lg,
              borderBottomLeftRadius: 4,
              paddingHorizontal: 16,
              paddingVertical: 10,
              boxShadow: `4px 4px 0px ${palette.ink}`,
            }}
          >
            <Text variant="bodyBold" color={palette.ink}>
              {b.text}
            </Text>
          </Animated.View>
        ))}
      </View>
      <View style={{ gap: 8, maxWidth: 420 }}>
        <Text variant="hero" color={palette.cream}>
          La pandilla, sin desconocidos.
        </Text>
        <Text variant="body" color="#FFE9DD">
          Chat, llamadas y juegos solo con amigos aprobados por sus papás.
        </Text>
      </View>
    </View>
  );
}

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 960;

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.colors.bg }}>
      {wide && <ArtPanel />}
      <View style={wide ? { flexGrow: 0, flexShrink: 0, width: Math.min(560, width * 0.45) } : { flex: 1 }}>
        <View style={{ position: 'absolute', right: 16, top: insets.top + 12, zIndex: 2 }}>
          <ThemeToggle size={40} />
        </View>
        <KeyboardAwareScrollView
          bottomOffset={28}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: insets.top + 56, paddingBottom: insets.bottom + 28, paddingHorizontal: 24 }}
        >
          <Animated.View entering={FadeInDown.springify().damping(16).stiffness(220).mass(1)} style={{ width: '100%', maxWidth: 420, alignSelf: 'center', gap: 20 }}>
            {!wide && (
              <View style={{ alignItems: 'center', gap: 8 }}>
                <Logo size={72} animated />
              </View>
            )}
            <View style={{ gap: 4 }}>
              <Text variant="h1">{title}</Text>
              {subtitle && <Text muted>{subtitle}</Text>}
            </View>
            {children}
            {footer}
            {AUTH_MODE === 'mock' && (
              <View style={{ padding: 10, borderRadius: radius.md, borderWidth: 2, borderStyle: 'dashed', borderColor: theme.colors.borderSoft }}>
                <Text variant="small" muted center>
                  Modo demo local (sin Clerk). Código de verificación universal: 123456 · Contraseña demo: pandi1234
                </Text>
              </View>
            )}
          </Animated.View>
        </KeyboardAwareScrollView>
      </View>
    </View>
  );
}
