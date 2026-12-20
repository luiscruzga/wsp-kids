import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';
import { Text } from './Text';

export interface OtpInputProps {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  length?: number;
  error?: boolean;
  autoFocus?: boolean;
}

/**
 * 6-digit OTP. A single transparent TextInput captures typing, paste and SMS/email
 * autofill (one-time-code); the boxes are only a visual layer over it.
 */
export function OtpInput({ value, onChange, onComplete, length = 6, error, autoFocus = true }: OtpInputProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const shake = useSharedValue(0);

  useEffect(() => {
    if (error) shake.value = withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 50 }), withTiming(-5, { duration: 50 }), withTiming(0, { duration: 50 }));
  }, [error, shake]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const handle = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, length);
    onChange(digits);
    if (digits.length === length) onComplete?.(digits);
  };

  return (
    <Animated.View style={shakeStyle}>
      <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="Código de verificación de 6 dígitos" style={styles.row}>
        {Array.from({ length }, (_, i) => {
          const char = value[i] ?? '';
          const active = focused && (i === value.length || (i === length - 1 && value.length === length));
          return (
            <View
              key={i}
              style={[
                styles.cell,
                {
                  backgroundColor: char ? c.surfaceAlt : c.surface,
                  borderColor: error ? c.danger : active ? c.primary : c.border,
                  boxShadow: active ? `0px 0px 0px 4px ${c.primary}2E, 3px 3px 0px ${c.shadow}` : char ? `2px 2px 0px ${c.shadow}` : undefined,
                  transform: [{ translateY: active ? -2 : 0 }],
                },
              ]}
            >
              <Text style={{ fontFamily: fonts.display, fontSize: 26, color: c.text }}>{char}</Text>
              {active && !char && <View style={[styles.caret, { backgroundColor: c.primary }]} />}
            </View>
          );
        })}
        <TextInput
          ref={ref}
          value={value}
          onChangeText={handle}
          maxLength={length}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          caretHidden
          style={styles.hidden}
          accessibilityLabel="Código de verificación"
        />
      </Pressable>
      {error && (
        <Text variant="small" color={c.danger} center style={{ marginTop: 8 }}>
          Código incorrecto, revisa e intenta otra vez
        </Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  cell: {
    width: 48,
    height: 58,
    borderWidth: 2,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caret: { position: 'absolute', width: 2, height: 26, borderRadius: 1 },
  hidden: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.011,
    color: 'transparent',
    fontSize: 1,
  },
});
