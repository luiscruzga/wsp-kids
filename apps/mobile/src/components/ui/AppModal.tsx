import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { Easing, FadeIn, FadeInUp, FadeOut, FadeOutDown, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { overlayEnter, radius } from '@/theme/tokens';
import { IconButton } from './Button';
import { Text } from './Text';
import { ToastLayer } from './Toast';

export interface AppModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** auto = bottom sheet on phones, centered dialog on tablets/desktop. */
  variant?: 'auto' | 'sheet' | 'dialog';
  maxWidth?: number;
  dismissable?: boolean;
  scroll?: boolean;
}

export function AppModal({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  variant = 'auto',
  maxWidth = 520,
  dismissable = true,
  scroll = true,
}: AppModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheet = variant === 'sheet' || (variant === 'auto' && width < 640);

  const Body = scroll ? ScrollView : View;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => {
        if (dismissable) onClose();
      }} statusBarTranslucent navigationBarTranslucent>
      {visible && (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => dismissable && onClose()} accessibilityLabel="Cerrar" />
          </Animated.View>
          <View style={[styles.host, sheet ? { justifyContent: 'flex-end' } : { justifyContent: 'center', padding: 24 }]} pointerEvents="box-none">
            <Animated.View
              // soft glide in (no spring overshoot): sheets rise from the bottom, dialogs fade in a few pixels up
              entering={sheet ? SlideInDown.duration(overlayEnter.duration + 40).easing(Easing.out(Easing.cubic)) : FadeInUp.duration(overlayEnter.duration).easing(Easing.out(Easing.cubic))}
              exiting={sheet ? SlideOutDown.duration(180) : FadeOutDown.duration(140)}
              accessibilityViewIsModal
              style={[
                {
                  backgroundColor: c.surface,
                  borderColor: c.border,
                  borderWidth: 2,
                  width: '100%',
                  maxWidth: sheet ? undefined : maxWidth,
                  maxHeight: sheet ? height * 0.92 : height * 0.88,
                  alignSelf: 'center',
                },
                sheet
                  ? { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomWidth: 0, paddingBottom: Math.max(insets.bottom, 12) }
                  : { borderRadius: radius.xl, boxShadow: `6px 6px 0px ${c.shadow}` },
              ]}
            >
              {sheet && <View style={[styles.grabber, { backgroundColor: c.borderSoft }]} />}
              {(title || dismissable) && (
                <View style={styles.header}>
                  <View style={{ flex: 1, gap: 2 }}>
                    {title && <Text variant="h2">{title}</Text>}
                    {subtitle && <Text muted>{subtitle}</Text>}
                  </View>
                  {dismissable && <IconButton icon={X} label="Cerrar" onPress={onClose} size={38} variant="ghost" />}
                </View>
              )}
              <Body
                style={{ flexShrink: 1 }}
                contentContainerStyle={scroll ? { paddingHorizontal: 20, paddingBottom: 20, gap: 14 } : undefined}
                keyboardShouldPersistTaps="handled"
              >
                {scroll ? children : <View style={{ paddingHorizontal: 20, paddingBottom: 20, gap: 14, flexShrink: 1 }}>{children}</View>}
              </Body>
              {footer && <View style={[styles.footer, { borderTopColor: c.borderSoft }]}>{footer}</View>}
            </Animated.View>
          </View>
          <ToastLayer />
        </KeyboardAvoidingView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  host: { flex: 1 },
  grabber: { width: 44, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: 10 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  footer: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 14, borderTopWidth: 2, flexWrap: 'wrap' },
});
