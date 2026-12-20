import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { forwardRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';
import { Text } from './Text';

export type FieldType = 'text' | 'email' | 'password' | 'new-password' | 'number' | 'decimal' | 'username' | 'search' | 'phone' | 'url' | 'name';

/** Native/web keyboard + autofill wiring per semantic field type. */
function typeProps(t: FieldType): Partial<TextInputProps> {
  switch (t) {
    case 'email':
      return { keyboardType: 'email-address', inputMode: 'email', autoCapitalize: 'none', autoCorrect: false, autoComplete: 'email', textContentType: 'emailAddress' };
    case 'password':
      return { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'current-password', textContentType: 'password' };
    case 'new-password':
      return { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'new-password', textContentType: 'newPassword' };
    case 'number':
      return { keyboardType: 'number-pad', inputMode: 'numeric' };
    case 'decimal':
      return { keyboardType: 'decimal-pad', inputMode: 'decimal' };
    case 'username':
      return { autoCapitalize: 'none', autoCorrect: false, autoComplete: 'username', textContentType: 'username' };
    case 'search':
      return { inputMode: 'search', returnKeyType: 'search', autoCorrect: false, enterKeyHint: 'search' };
    case 'phone':
      return { keyboardType: 'phone-pad', inputMode: 'tel', autoComplete: 'tel', textContentType: 'telephoneNumber' };
    case 'url':
      return { keyboardType: 'url', inputMode: 'url', autoCapitalize: 'none', autoCorrect: false, textContentType: 'URL' };
    case 'name':
      return { autoCapitalize: 'words', autoComplete: 'name', textContentType: 'name' };
    default:
      return { autoCapitalize: 'sentences' };
  }
}

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  hint?: string;
  error?: string | null;
  type?: FieldType;
  icon?: LucideIcon;
  right?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: TextInputProps['style'];
}

export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextFieldProps>(function TextField(
  { label, hint, error, type = 'text', icon: Icon, right, containerStyle, inputStyle, onFocus, onBlur, multiline, ...rest },
  ref,
) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  const isPassword = type === 'password' || type === 'new-password';
  const tp: TextInputProps = { ...typeProps(type), ...(isPassword && reveal ? { secureTextEntry: false } : null) };

  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      {label && (
        <Text variant="small" style={{ marginLeft: 2 }}>
          {label}
        </Text>
      )}
      <View
        style={[
          styles.box,
          {
            backgroundColor: c.surface,
            borderColor: error ? c.danger : focused ? c.primary : c.border,
            boxShadow: focused ? `0px 0px 0px 4px ${(error ? c.danger : c.primary) + '2E'}, 3px 3px 0px ${c.shadow}` : undefined,
            minHeight: multiline ? 96 : 52,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        {Icon && <Icon size={19} color={c.textMuted} strokeWidth={2.4} style={{ marginTop: multiline ? 14 : 0 }} />}
        <TextInput
          ref={ref}
          placeholderTextColor={c.textMuted}
          {...tp}
          {...rest}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            { color: c.text, fontFamily: fonts.bodySemi, paddingTop: multiline ? 14 : 0, textAlignVertical: multiline ? 'top' : 'center' },
            inputStyle,
          ]}
          accessibilityLabel={rest.accessibilityLabel ?? label}
        />
        {isPassword && (
          <Pressable
            onPress={() => setReveal((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={reveal ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            hitSlop={10}
          >
            {reveal ? <EyeOff size={20} color={c.textMuted} /> : <Eye size={20} color={c.textMuted} />}
          </Pressable>
        )}
        {right}
      </View>
      {(error || hint) && (
        <Text variant="small" color={error ? c.danger : c.textMuted} style={{ marginLeft: 2 }}>
          {error ?? hint}
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    minHeight: 48,
    paddingVertical: 0,
  },
});
